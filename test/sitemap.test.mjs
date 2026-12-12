import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BASE,
  EXCLUDE_FROM_SITEMAP,
  buildSitemapXml,
  checkSitemapAgainstPages,
  generateSitemap,
  isIndexable,
  pagePathOf,
  scanIndexablePages,
  sitemapPaths,
} from '../scripts/generate-sitemap.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = join(ROOT, 'public');

function page({ canonical, robots, title = 'test' } = {}) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<title>${title}</title>
${robots ? `<meta name="robots" content="${robots}" />` : ''}
${canonical ? `<link rel="canonical" href="${canonical}" />` : ''}
</head>
<body><p>test</p></body>
</html>
`;
}

async function fixture(files) {
  const root = await mkdtemp(join(tmpdir(), 'sitemap-test-'));
  for (const [relativePath, content] of Object.entries(files)) {
    const path = join(root, relativePath);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content, 'utf8');
  }
  return root;
}

test('pagePathOf maps index files to directory URLs and other html to file URLs', () => {
  assert.equal(pagePathOf('index.html'), '/');
  assert.equal(pagePathOf('about/index.html'), '/about/');
  assert.equal(pagePathOf('en/builds/volt-1/index.html'), '/en/builds/volt-1/');
  assert.equal(pagePathOf('404.html'), '/404.html');
});

test('isIndexable: self canonical without noindex is indexable', () => {
  assert.equal(isIndexable(page({ canonical: `${BASE}/about/` }), '/about/'), true);
});

test('isIndexable: noindex in either spacing style is not indexable', () => {
  assert.equal(isIndexable(page({ canonical: `${BASE}/a/`, robots: 'noindex,follow' }), '/a/'), false);
  assert.equal(isIndexable(page({ canonical: `${BASE}/a/`, robots: 'noindex, nofollow' }), '/a/'), false);
});

test('isIndexable: canonical pointing elsewhere, or missing, is not indexable', () => {
  assert.equal(isIndexable(page({ canonical: `${BASE}/b/` }), '/a/'), false);
  assert.equal(isIndexable(page({}), '/a/'), false);
});

test('scan includes an indexable page and excludes a noindex page', async () => {
  const root = await fixture({
    'index.html': page({ canonical: `${BASE}/` }),
    'about/index.html': page({ canonical: `${BASE}/about/` }),
    'drafts/index.html': page({ canonical: `${BASE}/drafts/`, robots: 'noindex,nofollow' }),
  });
  try {
    const pages = scanIndexablePages(root);
    assert.deepEqual([...pages.keys()].sort(), ['/', '/about/']);
    const xml = generateSitemap(root);
    assert.match(xml, /<loc>https:\/\/yzrswork\.com\/about\/<\/loc>/);
    assert.doesNotMatch(xml, /drafts/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('scan never includes secret, lp, data, 404 or evening even when they look indexable', async () => {
  const selfCanonical = (path) => page({ canonical: `${BASE}${path}` });
  const root = await fixture({
    'secret/abc/index.html': selfCanonical('/secret/abc/'),
    'lp/x/index.html': selfCanonical('/lp/x/'),
    'data/y.html': selfCanonical('/data/y.html'),
    '404.html': selfCanonical('/404.html'),
    'evening.html': selfCanonical('/evening.html'),
    'about/index.html': selfCanonical('/about/'),
  });
  try {
    assert.deepEqual([...scanIndexablePages(root).keys()], ['/about/']);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('EXCLUDE list keeps a page out of sitemap.xml but it still counts as handled by the reverse check', async () => {
  const root = await fixture({
    'about/index.html': page({ canonical: `${BASE}/about/` }),
    'junkyard/works/spev-1/index.html': page({ canonical: `${BASE}/junkyard/works/spev-1/` }),
  });
  try {
    const indexable = scanIndexablePages(root);
    assert.ok(indexable.has('/junkyard/works/spev-1/'));
    const exclude = new Set(['/junkyard/works/spev-1/']);
    assert.deepEqual(sitemapPaths(indexable.keys(), exclude), ['/about/']);
    const sitemapXml = buildSitemapXml(sitemapPaths(indexable.keys(), exclude));
    assert.deepEqual(checkSitemapAgainstPages({ indexable, sitemapXml, exclude }), []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('reverse check fails when an indexable page is neither listed nor excluded', () => {
  const indexable = new Map([['/', 'index.html'], ['/new-page/', 'new-page/index.html']]);
  const sitemapXml = buildSitemapXml(['/']);
  const errors = checkSitemapAgainstPages({ indexable, sitemapXml, exclude: new Set() });
  assert.deepEqual(errors, ['indexableだがsitemapにもEXCLUDEにもない: /new-page/']);
});

test('reverse check fails when a sitemap URL is not indexable', () => {
  const indexable = new Map([['/', 'index.html']]);
  const sitemapXml = buildSitemapXml(['/', '/lp/electronics-starter/']);
  const errors = checkSitemapAgainstPages({ indexable, sitemapXml, exclude: new Set() });
  assert.ok(errors.includes(`sitemapのURLがindexableではない: ${BASE}/lp/electronics-starter/`));
});

test('reverse check fails for a stale EXCLUDE entry and for an EXCLUDE URL that is also listed', () => {
  const indexable = new Map([['/', 'index.html']]);
  const sitemapXml = buildSitemapXml(['/', '/gone/']);
  const errors = checkSitemapAgainstPages({ indexable, sitemapXml, exclude: new Set(['/gone/', '/', '/old/']) });
  assert.ok(errors.includes(`EXCLUDEにあるURLがsitemapに入っている: ${BASE}/`));
  assert.ok(errors.some((error) => error.includes('/old/')));
});

test('real repository: every indexable page is in sitemap.xml or EXCLUDE, and every sitemap URL is indexable', async () => {
  const indexable = scanIndexablePages(PUBLIC);
  const sitemapXml = await readFile(join(PUBLIC, 'sitemap.xml'), 'utf8');
  assert.deepEqual(checkSitemapAgainstPages({ indexable, sitemapXml, exclude: EXCLUDE_FROM_SITEMAP }), []);
});

test('real repository: committed sitemap.xml is exactly what the generator produces', async () => {
  const sitemapXml = await readFile(join(PUBLIC, 'sitemap.xml'), 'utf8');
  assert.equal(generateSitemap(PUBLIC), sitemapXml);
  assert.doesNotMatch(sitemapXml, /<lastmod>/);
});

test('real repository: the sitemap never lists the pages that must stay out of it', async () => {
  const sitemapXml = await readFile(join(PUBLIC, 'sitemap.xml'), 'utf8');
  for (const forbidden of ['/secret/', '/lp/', '/data/', '404.html', '/evening.html', '/junkyard/lab/multi-target/', '/junkyard/lab/vault-inspection/']) {
    assert.doesNotMatch(sitemapXml, new RegExp(forbidden.replaceAll('/', '\\/').replaceAll('.', '\\.')), forbidden);
  }
  assert.match(sitemapXml, /<loc>https:\/\/yzrswork\.com\/times\/<\/loc>/);
});
