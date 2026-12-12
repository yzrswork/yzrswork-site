import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_GUIDES = join(ROOT, 'public', 'guides');
const GUIDE01 = 'hajimete-no-denshi-kousaku-starter-guide';
const GUIDE01_SOURCE = join(ROOT, 'content', 'guides', `${GUIDE01}.md`);
const GUIDE01_HTML = join(PUBLIC_GUIDES, GUIDE01, 'index.html');
const ANALYTICS = join(ROOT, 'public', 'analytics.js');

const AMAZON_HREF = /href="([^"]*(?:amazon\.co\.jp|amzn\.to)[^"]*)"/;
const AD_LABEL_TEXT = '広告';

function findHtmlFiles(directory) {
  const files = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) files.push(...findHtmlFiles(path));
    else if (name === 'index.html') files.push(path);
  }
  return files.sort();
}

// <a> タグの開始位置と全体を、href が Amazon のものだけ列挙する。
function amazonAnchors(html) {
  const anchors = [];
  for (const match of html.matchAll(/<a\s[^>]*>/g)) {
    const href = match[0].match(AMAZON_HREF);
    if (href) anchors.push({ index: match.index, tag: match[0], end: match.index + match[0].length, href: href[1] });
  }
  return anchors;
}

const AD_LABEL_SPAN = /<span\b[^>]*\bdata-ad-label\b[^>]*>([^<]*)<\/span>/;

function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<[^>]+>/g, '');
}

function summaryBox(html) {
  const start = html.indexOf('<aside class="pick-box"');
  if (start < 0) return '';
  const end = html.indexOf('</aside>', start);
  return end < 0 ? '' : html.slice(start, end + '</aside>'.length);
}

test('every Amazon anchor in every built guide has a 広告 label right before it (or as its first child)', () => {
  const files = findHtmlFiles(PUBLIC_GUIDES);
  assert.ok(files.length >= 2, 'built guides are expected under public/guides/');
  const problems = [];
  let count = 0;
  for (const file of files) {
    const html = readFileSync(file, 'utf8');
    for (const anchor of amazonAnchors(html)) {
      count += 1;
      const before = html.slice(0, anchor.index);
      const beforeLabel = before.match(/<span\b[^>]*\bdata-ad-label\b[^>]*>([^<]*)<\/span>\s*$/);
      const firstChild = html.slice(anchor.end).match(/^\s*<span\b[^>]*\bdata-ad-label\b[^>]*>([^<]*)<\/span>/);
      const label = beforeLabel ?? firstChild;
      const relative = file.slice(ROOT.length + 1);
      if (!label) problems.push(`${relative}: 広告ラベルがない ${anchor.href}`);
      else if (label[1] !== AD_LABEL_TEXT) problems.push(`${relative}: ラベル文言が「広告」ではない ${anchor.href}`);
      const rel = anchor.tag.match(/\brel="([^"]*)"/);
      if (!rel || !rel[1].split(/\s+/).includes('sponsored') || !rel[1].split(/\s+/).includes('nofollow')) {
        problems.push(`${relative}: rel に sponsored / nofollow がない ${anchor.href}`);
      }
    }
  }
  assert.ok(count > 0, 'no Amazon anchors were found; the test is not checking anything');
  assert.deepEqual(problems, []);
});

test('Guide 01 has the 最初にそろえる道具 box with 3 to 5 Amazon picks taken from the guide source', () => {
  const html = readFileSync(GUIDE01_HTML, 'utf8');
  const source = readFileSync(GUIDE01_SOURCE, 'utf8');
  const box = summaryBox(html);
  assert.ok(box, 'Guide 01 has no <aside class="pick-box">');
  assert.match(box, /最初にそろえる道具/);

  const items = box.match(/class="pick-item"/g) ?? [];
  assert.ok(items.length >= 3 && items.length <= 5, `pick count must be 3 to 5, got ${items.length}`);

  const buttons = [...box.matchAll(/<a\s[^>]*>Amazonで詳細を見る<\/a>/g)];
  assert.equal(buttons.length, items.length, 'each pick needs exactly one Amazonで詳細を見る link');
  for (const anchor of amazonAnchors(box)) {
    assert.ok(source.includes(anchor.href), `summary link is not the URL the guide already uses: ${anchor.href}`);
  }
  assert.equal(amazonAnchors(box).length, items.length);
  assert.equal((box.match(/data-ad-label/g) ?? []).length, items.length, 'each pick needs a 広告 label');

  assert.ok(
    box.includes('href="https://apps.yzrswork.com/deals/?yzrs_ref=guide01-deals"') &&
      box.includes('工房の道具箱（Amazonの商品まとめ）を見る'),
    'the tool shelf line under the box is missing',
  );
});

// 値段として書いた箇所（「615円ほど」「1,500円から2,000円くらい」など）だけを見る。
// 「100円ショップ」や記事タイトルの「300円スピーカー」は値段の提示ではないので対象外。
const PRICE_STATEMENT = /\d[\d,]*円(?:ほど|くらい|ぐらい|前後|程度|から|台|でした|です)/;

test('Guide 01 presents no price without a dated record (every price statement has 2026年 or a year and month)', () => {
  const html = readFileSync(GUIDE01_HTML, 'utf8');
  const text = visibleText(html);
  assert.ok(!text.includes('¥'), 'Guide 01 must not use ¥');
  const sentences = text.split(/[。\n]/);
  const priced = sentences.filter((sentence) => PRICE_STATEMENT.test(sentence));
  assert.ok(priced.length > 0, 'expected at least one dated price in Guide 01 (test would be vacuous otherwise)');
  const undated = priced.filter((sentence) => !/2026年|\d{4}年\s*\d{1,2}月/.test(sentence));
  assert.deepEqual(undated.map((sentence) => sentence.trim()), []);
});

test('public/analytics.js sends affiliate_click for amazon.co.jp, www.amazon.co.jp and amzn.to', () => {
  const source = readFileSync(ANALYTICS, 'utf8');
  for (const expected of ['affiliate_click', '"amazon.co.jp"', '"www.amazon.co.jp"', '"amzn.to"']) {
    assert.ok(source.includes(expected), `analytics.js is missing ${expected}`);
  }
  assert.ok(source.includes('var ID = "G-56D3SSB529";'), 'measurement ID must not change');

  const listeners = {};
  const dataLayer = [];
  const document = {
    baseURI: 'https://yzrswork.com/guides/x/',
    createElement: () => ({}),
    head: { appendChild: () => {} },
    addEventListener: (type, listener) => { listeners[type] = listener; },
  };
  const context = {
    Date,
    URL,
    dataLayer,
    document,
    location: { pathname: '/guides/x/' },
    window: {},
  };
  vm.runInNewContext(source, context, { filename: 'public/analytics.js' });
  const click = (href, attributes = {}) => listeners.click({
    target: {
      closest: () => ({
        href,
        getAttribute: (name) => attributes[name] ?? null,
      }),
    },
  });
  const affiliateEvents = () => dataLayer
    .map((entry) => Array.from(entry))
    .filter(([kind, name]) => kind === 'event' && name === 'affiliate_click')
    .map(([, , params]) => ({ ...params }));

  click('https://amzn.to/4eJVEsi', { 'data-product-key': 'hakko-fx600a' });
  click('https://www.amazon.co.jp/dp/B000000000', { 'data-product-key': 'bad key with spaces' });
  click('https://amazon.co.jp/s?k=breadboard');
  click('https://example.com/amzn.to/fake');
  click('https://apps.yzrswork.com/deals/?yzrs_ref=guide01-deals');

  const events = affiliateEvents();
  assert.equal(events.length, 3, 'exactly the three Amazon clicks should fire affiliate_click');
  assert.deepEqual(events[0], {
    app_name: 'site',
    item_key: 'hakko-fx600a',
    link_type: 'short',
    page_path: '/guides/x/',
  });
  assert.deepEqual(events[1], {
    app_name: 'site',
    item_key: 'unclassified',
    link_type: 'product',
    page_path: '/guides/x/',
  });
  assert.deepEqual(events[2], {
    app_name: 'site',
    item_key: 'unclassified',
    link_type: 'search',
    page_path: '/guides/x/',
  });
});

test('Guide 01 summary box lists only tools the Owner uses: FH300-81 is out, FX600A stays (2026-12-13)', () => {
  const box = summaryBox(readFileSync(GUIDE01_HTML, 'utf8'));
  assert.ok(box, 'Guide 01 has no <aside class="pick-box">');
  assert.ok(!box.includes('FH300'), 'FH300-81 is not a used tool');
  assert.ok(!box.includes('https://amzn.to/4aUJzzh'), 'FH300-81 link removed from the box');
  assert.ok(box.includes('HAKKO FX600A'), 'FX600A stays as the first pick');
  assert.ok(!/必須」にした4点/.test(box), 'lead no longer counts 4 items');
});
