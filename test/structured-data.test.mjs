import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');
// 公開しない・検索対象外の領域。indexable 判定の前に外す。
const EXCLUDED_TOP_DIRS = new Set(['times', 'secret', 'junkyard', 'data']);
// JSON-LD を必ず持つ非Timesの公開ページ。
const REQUIRED_JSON_LD_PAGES = [
  'about/index.html',
  'privacy/index.html',
  'en/builds/usb-boost-cable-repair/index.html',
  'en/builds/volt-1/index.html',
  'en/tools/makers-bench/index.html',
];

function listHtmlFiles(directory, prefix = '') {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...listHtmlFiles(join(directory, entry.name), relativePath));
    } else if (entry.isFile() && entry.name.endsWith('.html')) {
      files.push(relativePath);
    }
  }
  return files;
}

function isExcluded(relativePath) {
  return EXCLUDED_TOP_DIRS.has(relativePath.split('/')[0]);
}

function isNoindex(html) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].some((match) => {
    const tag = match[0];
    return /\bname=["']robots["']/i.test(tag) && /\bcontent=["'][^"']*noindex/i.test(tag);
  });
}

function jsonLdBlocks(html) {
  return [...html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((match) => match[1]);
}

function hasMetaTag(html, property, value) {
  return [...html.matchAll(/<meta\b[^>]*>/gi)].some((match) => {
    const tag = match[0];
    return new RegExp(`\\b${property}=["']${value}["']`, 'i').test(tag) && /\bcontent=["'][^"']+["']/i.test(tag);
  });
}

const indexablePages = listHtmlFiles(PUBLIC)
  .filter((relativePath) => !isExcluded(relativePath))
  .filter((relativePath) => !isNoindex(readFileSync(join(PUBLIC, relativePath), 'utf8')))
  .sort();

test('indexable page scan covers the required pages', () => {
  assert.ok(indexablePages.length > 0, 'indexable page scan is empty');
  for (const page of REQUIRED_JSON_LD_PAGES) {
    assert.ok(indexablePages.includes(page), `required page is not indexable or not found: public/${page}`);
  }
});

for (const page of indexablePages) {
  const html = readFileSync(join(PUBLIC, page), 'utf8');

  test(`${page}: every application/ld+json block parses`, () => {
    for (const [index, block] of jsonLdBlocks(html).entries()) {
      assert.doesNotThrow(() => JSON.parse(block), `JSON-LD block #${index + 1} is not valid JSON`);
    }
  });

  test(`${page}: has og:image and twitter:card`, () => {
    assert.ok(hasMetaTag(html, 'property', 'og:image'), 'og:image is missing');
    assert.ok(hasMetaTag(html, 'name', 'twitter:card'), 'twitter:card is missing');
  });
}

for (const page of REQUIRED_JSON_LD_PAGES) {
  test(`${page}: has at least one JSON-LD block`, () => {
    const html = readFileSync(join(PUBLIC, page), 'utf8');
    assert.ok(jsonLdBlocks(html).length >= 1, 'no application/ld+json block');
  });
}
