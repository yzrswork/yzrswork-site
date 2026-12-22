import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const PUBLIC = new URL('../public/', import.meta.url);
const top = readFileSync(new URL('index.html', PUBLIC), 'utf8');
const about = readFileSync(new URL('about/index.html', PUBLIC), 'utf8');

// 直し方ナビ（fixit）は道具一覧の上の「困りごとから直す」に専用の入口があるため、一覧には入れない（12枚 + 入口で13件）。
const TOOL_SLUGS = ['kit', 'bench', 'haisen', 'handa', 'pinout', 'build', 'usbc', 'hdd', 'mem', 'glue', 'nurerukun', 'neji'];

test('top page toolbox lists the 12 tools besides fixit in order, each with an existing thumbnail', () => {
  const cards = [...top.matchAll(/<li class="home-tool"[^>]*>\s*<a href="https:\/\/apps\.yzrswork\.com\/([a-z]+)\/\?yzrs_ref=home-tool-\1">([\s\S]*?)<\/a><\/li>/g)];
  assert.deepEqual(cards.map((match) => match[1]), TOOL_SLUGS);
  assert.equal(top.split('class="home-tool"').length - 1, TOOL_SLUGS.length);
  for (const [, slug, body] of cards) {
    assert.equal(body.match(/<img src="([^"]+)"/)?.[1], `/images/home/tool-${slug}.webp`, `${slug} thumbnail path`);
    assert.ok(existsSync(new URL(`images/home/tool-${slug}.webp`, PUBLIC)), `${slug} thumbnail file`);
  }
  const numbers = [...top.matchAll(/<b>(\d{2})<\/b>/g)].map((match) => match[1]);
  assert.deepEqual(numbers, TOOL_SLUGS.map((_, index) => String(index + 1).padStart(2, '0')));
});

test('#fix section sits between the hero and the toolbox and links five troubles plus the navigator', () => {
  const section = top.match(/<section [^>]*id="fix"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section, '#fix section exists');
  assert.ok(top.indexOf('class="home-hero"') < top.indexOf('id="fix"'));
  assert.ok(top.indexOf('id="fix"') < top.indexOf('id="tools"'));
  assert.ok(section.includes('困りごとから直す'));
  const links = [...section.matchAll(/<a [^>]*href="(https:\/\/apps\.yzrswork\.com\/fixit\/[^"]*)"/g)].map((match) => match[1]);
  assert.deepEqual(links, [
    'https://apps.yzrswork.com/fixit/yahoo-mail/?yzrs_ref=home-fix-yahoo-mail',
    'https://apps.yzrswork.com/fixit/win-share/?yzrs_ref=home-fix-win-share',
    'https://apps.yzrswork.com/fixit/pc-boot/?yzrs_ref=home-fix-pc-boot',
    'https://apps.yzrswork.com/fixit/obsidian-sync/?yzrs_ref=home-fix-obsidian-sync',
    'https://apps.yzrswork.com/fixit/aux-no-sound/?yzrs_ref=home-fix-aux-no-sound',
    'https://apps.yzrswork.com/fixit/?yzrs_ref=home-fix-all',
  ]);
});

test('#guides section lists the AUX guide as a home-fix-row link to /guides/aux-no-sound/', () => {
  const section = top.match(/<section [^>]*id="guides"[\s\S]*?<\/section>/)?.[0];
  assert.ok(section, '#guides section exists');
  assert.match(section, /<li class="home-fix-row"><a href="\/guides\/aux-no-sound\/">/);
});

test('hero meta counts the 13 tools', () => {
  assert.match(top, /<p class="home-meta">13 TOOLS ・ 登録不要/);
  assert.doesNotMatch(top, /9 TOOLS/);
});

test('/about/ loads the same Google Fonts stylesheet as the top page', () => {
  const fontsHref = top.match(/<link href="(https:\/\/fonts\.googleapis\.com\/css2\?[^"]+)" rel="stylesheet"/)?.[1];
  assert.ok(fontsHref, 'top page has a Google Fonts stylesheet');
  assert.ok(about.includes(`<link href="${fontsHref}" rel="stylesheet"`), 'about has the same stylesheet link');
  assert.ok(about.includes('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />'));
});

// 導線の漏れを防ぐ。検索に出すページ(sitemap)は、トップか、トップから1回で行けるページから必ずたどれること。
test('every sitemap page is linked from the top page', () => {
  const paths = [...readFileSync(new URL('sitemap.xml', PUBLIC), 'utf8').matchAll(/<loc>https:\/\/yzrswork\.com([^<]*)<\/loc>/g)].map((m) => m[1]).filter((p) => p !== '/');
  assert.ok(paths.length > 10);
  assert.deepEqual(paths.filter((p) => !top.includes(`href="${p}"`)), []);
});

test('top page shows all 9 works with existing photos', () => {
  const works = [...top.matchAll(/<a href="\/junkyard\/works\/([a-z0-9-]+)\/"><img src="\/images\/home\/work-\1\.webp"/g)].map((m) => m[1]);
  assert.equal(new Set(works).size, 9);
  for (const slug of works) assert.ok(existsSync(new URL(`images/home/work-${slug}.webp`, PUBLIC)), slug);
});

// 検索に出すページのどこからも、わざと出していないページへリンクしない。相対URLも絶対URLも同じ形にして比べる。
test('no indexable page links to hidden pages', () => {
  const paths = [...readFileSync(new URL('sitemap.xml', PUBLIC), 'utf8').matchAll(/<loc>https:\/\/yzrswork\.com([^<]*)<\/loc>/g)].map((m) => m[1]);
  const found = [];
  for (const path of paths) {
    const html = readFileSync(new URL(`.${path}index.html`, PUBLIC), 'utf8');
    for (const [, href] of html.matchAll(/<a\s[^>]*?href="([^"]+)"/g)) {
      const url = new URL(href, `https://yzrswork.com${path}`);
      if (/^(www\.)?yzrswork\.com$/.test(url.hostname) && /^\/(secret|lp|junkyard\/lab)(\/|$)/.test(url.pathname)) found.push(`${path} -> ${href}`);
    }
  }
  assert.deepEqual(found, []);
});

test('every in-page link to the top page lands on an existing id', () => {
  assert.ok(top.includes('id="toolbox"'), '共通の見出しにある /#toolbox の行き先');
  for (const [, id] of top.matchAll(/href="#([^"]+)"/g)) assert.ok(top.includes(`id="${id}"`) || /^tools-(electronics|pc|diy)$/.test(id), id); // 分野の絞り込みはスクリプトが受ける
});
