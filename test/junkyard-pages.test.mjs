import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// JUNK YARD の公開ページは、Vault の web-zine/render.py --public で e-ZINE と同じデータから作る（2026-12-13 Owner 判断）。
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, 'public', path), 'utf8');
const SLUGS = ['mo-1', 'compo-1', 'pdb-1', 'im-1', 'volt-1', 'string-1', 'yzrs-neon', 'spev-1', 'tiny-cafe-neon'];
const BASE = 'https://yzrswork.com';

const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)].map((m) => JSON.parse(m[1]));

test('every JUNK YARD work has a public page built from the e-ZINE, indexable, with its own canonical', () => {
  for (const slug of SLUGS) {
    const path = `junkyard/works/${slug}/index.html`;
    assert.ok(existsSync(join(ROOT, 'public', path)), `missing ${path}`);
    const html = read(path);
    assert.match(html, /^<!-- GENERATED DERIVATIVE: yzrswork\/obsidian-vault/, `${slug}: generated header`);
    assert.ok(html.includes(`<link rel="canonical" href="${BASE}/junkyard/works/${slug}/">`), `${slug}: canonical`);
    assert.doesNotMatch(html, /<meta name="robots"[^>]*noindex/, `${slug}: indexable`);
    assert.ok(html.includes('<script src="/analytics.js"></script>'), `${slug}: analytics`);
    assert.ok(html.includes('class="yzrs-sitebar"'), `${slug}: common site header`);
    assert.ok(html.includes('id="build-notes"') || html.includes('id="about"'), `${slug}: e-ZINE body sections`);
    assert.match(html, /<meta property="og:image" content="https:\/\/assets\.yzrswork\.com\/junkyard\/2026\/works\//, `${slug}: share image`);
    assert.ok(!html.includes('/secret/'), `${slug}: never links the zine-only route`);
    const [work, crumbs] = jsonLd(html);
    assert.equal(work['@type'], 'CreativeWork');
    assert.equal(work.url, `${BASE}/junkyard/works/${slug}/`);
    assert.equal(crumbs['@type'], 'BreadcrumbList');
  }
});

test('JUNK YARD index lists all 9 works and every work page links back to it', () => {
  const index = read('junkyard/index.html');
  assert.ok(index.includes(`<link rel="canonical" href="${BASE}/junkyard/">`));
  for (const slug of SLUGS) {
    assert.ok(index.includes(`href="/junkyard/works/${slug}/"`), `index links ${slug}`);
    assert.ok(read(`junkyard/works/${slug}/index.html`).includes('href="/junkyard/" aria-label="INDEX / 作品一覧"'), `${slug} links the index`);
  }
  assert.equal(jsonLd(index)[0].hasPart.length, SLUGS.length);
});

test('MO-1 public page keeps the e-ZINE privacy rule (no person or shop context)', () => {
  assert.doesNotMatch(read('junkyard/works/mo-1/index.html'), /茂一|桑原|moichi|セリア|Seria|aitendo|PVC-2LXT-L5/i);
});

test('sitemap carries the JUNK YARD index and all work pages, never the zine-only route', () => {
  const sitemap = read('sitemap.xml');
  assert.ok(sitemap.includes(`<loc>${BASE}/junkyard/</loc>`));
  for (const slug of SLUGS) assert.ok(sitemap.includes(`<loc>${BASE}/junkyard/works/${slug}/</loc>`), `sitemap ${slug}`);
  assert.ok(!sitemap.includes('/secret/'));
});

test('the top page links the JUNK YARD index under 作ったもの', () => {
  const top = read('index.html');
  const works = top.slice(top.indexOf('id="works"'), top.indexOf('id="operator"'));
  assert.ok(works.includes('href="/junkyard/"'), 'link to /junkyard/ in the works section');
});
