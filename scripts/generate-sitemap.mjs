import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const BASE = 'https://yzrswork.com';
const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PUBLIC = join(ROOT, 'public');

// indexable（noindex なし・canonical が自分自身）だが、sitemap に載せないページ。
// 追加・削除するときは、ページ側の robots / canonical と合わせること。
export const EXCLUDE_FROM_SITEMAP = new Set([
  // owner decision pending (2026-12-13): 本文520〜640字の薄い作品ページ。育てるか noindex にするかを owner が決めるまで sitemap に入れない。
  '/junkyard/works/spev-1/',
  '/junkyard/works/string-1/',
  '/junkyard/works/volt-1/',
  '/junkyard/works/yzrs-neon/',
  '/junkyard/lab/pdb-1/',
]);

// 検索に出してはいけない場所。robots の判定より前に必ず除外する。
const NEVER_INDEXED_PREFIXES = ['/secret/', '/lp/', '/data/'];
const NEVER_INDEXED_PATHS = new Set(['/404.html', '/evening.html']);

// public/ 内の相対パス（例: about/index.html）を公開URLのパス（例: /about/）にする。
export function pagePathOf(relativePath) {
  if (relativePath === 'index.html') return '/';
  if (relativePath.endsWith('/index.html')) return `/${relativePath.slice(0, -'index.html'.length)}`;
  return `/${relativePath}`;
}

export function listHtmlFiles(directory, prefix = '') {
  const output = [];
  for (const entry of readdirSync(join(directory, prefix))) {
    const relativePath = prefix ? `${prefix}/${entry}` : entry;
    if (statSync(join(directory, relativePath)).isDirectory()) {
      output.push(...listHtmlFiles(directory, relativePath));
    } else if (entry.endsWith('.html')) {
      output.push(relativePath);
    }
  }
  return output.sort();
}

function attribute(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, 'i'));
  return match ? match[1].trim() : undefined;
}

// robots の noindex と、canonical が自分自身（https://yzrswork.com + パス）であることで判定する。
export function isIndexable(html, pagePath) {
  const tags = [...html.matchAll(/<(?:meta|link)\b[^>]*>/gi)].map((match) => match[0]);
  const robots = tags.filter((tag) => /^<meta\b/i.test(tag) && /\bname\s*=\s*["']robots["']/i.test(tag));
  if (robots.some((tag) => (attribute(tag, 'content') ?? '').split(',').map((part) => part.trim().toLowerCase()).includes('noindex'))) {
    return false;
  }
  const canonicals = tags.filter((tag) => /^<link\b/i.test(tag) && /\brel\s*=\s*["']canonical["']/i.test(tag));
  return canonicals.length === 1 && attribute(canonicals[0], 'href') === `${BASE}${pagePath}`;
}

// 公開ページのパス → 元ファイル（public/ からの相対パス）。
export function scanIndexablePages(publicDirectory = PUBLIC) {
  const pages = new Map();
  for (const relativePath of listHtmlFiles(publicDirectory)) {
    const pagePath = pagePathOf(relativePath);
    if (NEVER_INDEXED_PATHS.has(pagePath) || NEVER_INDEXED_PREFIXES.some((prefix) => pagePath.startsWith(prefix))) continue;
    const html = readFileSync(join(publicDirectory, relativePath), 'utf8');
    if (isIndexable(html, pagePath)) pages.set(pagePath, relativePath);
  }
  return pages;
}

export function sitemapPaths(indexablePaths, exclude = EXCLUDE_FROM_SITEMAP) {
  return [...indexablePaths].filter((pagePath) => !exclude.has(pagePath)).sort();
}

export function buildSitemapXml(paths) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${paths.map((pagePath) => `  <url><loc>${BASE}${pagePath}</loc></url>`).join('\n')}
</urlset>
`;
}

export function generateSitemap(publicDirectory = PUBLIC) {
  return buildSitemapXml(sitemapPaths(scanIndexablePages(publicDirectory).keys()));
}

// 双方向の検査。indexable なページは sitemap かEXCLUDEのどちらかに必ずあり、sitemap のURLは必ず indexable。
export function checkSitemapAgainstPages({ indexable, sitemapXml, exclude = EXCLUDE_FROM_SITEMAP }) {
  const errors = [];
  const locs = [...sitemapXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  const listed = new Set();
  for (const loc of locs) {
    if (!loc.startsWith(BASE)) {
      errors.push(`sitemapのURLが想定外のオリジン: ${loc}`);
      continue;
    }
    const pagePath = loc.slice(BASE.length);
    if (listed.has(pagePath)) errors.push(`sitemapのURLが重複: ${loc}`);
    listed.add(pagePath);
    if (!indexable.has(pagePath)) errors.push(`sitemapのURLがindexableではない: ${loc}`);
    if (exclude.has(pagePath)) errors.push(`EXCLUDEにあるURLがsitemapに入っている: ${loc}`);
  }
  for (const pagePath of indexable.keys()) {
    if (!listed.has(pagePath) && !exclude.has(pagePath)) {
      errors.push(`indexableだがsitemapにもEXCLUDEにもない: ${pagePath}`);
    }
  }
  for (const pagePath of exclude) {
    if (!indexable.has(pagePath)) errors.push(`EXCLUDEの項目がindexableな公開ページではない（古い項目）: ${pagePath}`);
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const OUTPUT = join(PUBLIC, 'sitemap.xml');
  writeFileSync(OUTPUT, generateSitemap(PUBLIC), 'utf8');
  console.log(`[generate:sitemap] ${OUTPUT}`);
}
