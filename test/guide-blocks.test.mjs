import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseBlocks, renderArticle } from '../scripts/build-guide.mjs';

const render = (text, visuals) => renderArticle(parseBlocks(text, {}), [], null, 'x', visuals).replace(/\n\s*/g, '');

test('fold and visual render, and malformed ones stop the build', () => {
  assert.match(render(':::fold 見出し\n\n本文\n\n:::'), /<details class="more"><summary>見出し<\/summary><div><p>本文<\/p><\/div><\/details>/);
  assert.match(render(':::fold <img src=x>\n\n本文\n\n:::'), /<summary>&lt;img/);
  for (const bad of [':::fold', ':::foldx 見出し', ':::', ':::fold a\n\n本文', ':::fold a\n\n:::fold b\n\n:::']) assert.throws(() => render(bad), undefined, bad);
  assert.equal(render('{{ visual: a }}', { a: '<p>図</p>' }), '<p>図</p>');
  for (const name of ['none', 'constructor', 'toString']) assert.throws(() => render(`{{ visual: ${name} }}`, {}), /visuals/, name);
  for (const bad of ['{{ visual: missing', '{{ visual }}', '{{ image: x }']) assert.throws(() => render(bad, {}), /行目/, bad);
  for (const href of ['https://amzn.to/abc', '//amzn.to/abc', 'HTTPS&#58;//amzn.to/abc']) assert.throws(() => render('{{ visual: a }}', { a: `<a href="${href}">x</a>` }), /商品リンク/, href);
});

test('starter guide keeps safety notes outside folds and before the product link', () => {
  const html = readFileSync(new URL('../public/guides/hajimete-no-denshi-kousaku-starter-guide/index.html', import.meta.url), 'utf8');
  const open = html.replace(/<details class="more">[\s\S]*?<\/details>/g, '');
  for (const [note, product] of [['電流レンジのまま、電源の両端に当てない', 'AstroAI テスター'], ['出力をOFFにして、極性、電圧、電流制限', 'Jesverty'], ['逆向きにつながない', 'YFFSFDC 電解'], ['こて先や溶けたハンダに', 'ENGINEER エンジニア マイクロニッパー']]) {
    assert.ok(open.includes(note), note);
    assert.ok(open.indexOf(note) < open.indexOf(product), `${note} は ${product} より前`);
  }
});
