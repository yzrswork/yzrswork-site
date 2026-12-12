import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, existsSync } from 'node:fs';

const GUIDES = new URL('../public/guides/', import.meta.url);

// 検索結果で途中から切れないよう、ガイドの <title> はサイト名を除いて全角40字以内にする。
test('guide <title> stays within 40 characters before the site name', () => {
  const slugs = readdirSync(GUIDES, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  assert.ok(slugs.length > 0);
  for (const slug of slugs) {
    const file = new URL(`${slug}/index.html`, GUIDES);
    if (!existsSync(file)) continue;
    const title = readFileSync(file, 'utf8').match(/<title>([^<]*)<\/title>/)?.[1] ?? '';
    const head = title.replace(/｜や印工務店$/, '');
    assert.ok([...head].length <= 40, `${slug}: title is ${[...head].length} chars: ${head}`);
  }
});

test('about page links to the English pages', () => {
  const about = readFileSync(new URL('../public/about/index.html', import.meta.url), 'utf8');
  for (const path of ['/en/builds/volt-1/', '/en/builds/usb-boost-cable-repair/', '/en/tools/makers-bench/']) {
    assert.ok(about.includes(`href="${path}"`), `about links ${path}`);
  }
});
