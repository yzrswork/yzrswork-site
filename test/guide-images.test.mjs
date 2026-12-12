import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';

const GUIDE_DIR = 'guides/hajimete-no-denshi-kousaku-starter-guide/';
const GUIDE_HTML = new URL(`../public/${GUIDE_DIR}index.html`, import.meta.url);
// WebP 版を持つ写真（同じ base 名の .webp が assets/ にある）。
const CONVERTED = [
  'tools-step1-set',
  'tools-step2-set',
  'tools-step3-psu',
  'parts-amazon-stock-set',
  'parts-domestic-stock-set',
  'parts-china-stock-set',
];

const html = readFileSync(GUIDE_HTML, 'utf8');
const pictures = [...html.matchAll(/<picture>([\s\S]*?)<\/picture>/g)].map((match) => match[1]);
const images = [...html.matchAll(/<img\b[^>]*>/g)].map((match) => match[0]);
const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

test('Guide 01 wraps each converted photo in a <picture> with a WebP source', () => {
  for (const base of CONVERTED) {
    const picture = pictures.find((body) => body.includes(`/${base}.jpg"`) || body.includes(`/${base}.png"`));
    assert.ok(picture, `${base}: no <picture> wraps its <img>`);
    const source = picture.match(/<source type="image\/webp" srcset="([^"]+)"/);
    assert.ok(source, `${base}: <picture> has no image/webp <source>`);
    assert.equal(source[1], `/${GUIDE_DIR}assets/${base}.webp`, `${base}: webp srcset`);
    assert.ok(picture.includes(`<img src="/${GUIDE_DIR}assets/${base}.`), `${base}: <img> is the PNG/JPG fallback`);
  }
  assert.equal(pictures.length, CONVERTED.length, 'exactly one <picture> per converted photo');
});

test('each WebP exists, is a real WebP, and is smaller than its original', () => {
  for (const base of CONVERTED) {
    const webp = new URL(`../public/${GUIDE_DIR}assets/${base}.webp`, import.meta.url);
    assert.ok(existsSync(webp), `${base}.webp is missing`);
    const bytes = readFileSync(webp);
    assert.equal(bytes.toString('ascii', 0, 4), 'RIFF', `${base}.webp: RIFF header`);
    assert.equal(bytes.toString('ascii', 8, 12), 'WEBP', `${base}.webp: WEBP signature`);
    const originalName = [`${base}.png`, `${base}.jpg`].find((name) => existsSync(new URL(`../public/${GUIDE_DIR}assets/${name}`, import.meta.url)));
    assert.ok(originalName, `${base}: original PNG/JPG is missing`);
    const original = new URL(`../public/${GUIDE_DIR}assets/${originalName}`, import.meta.url);
    assert.ok(statSync(webp).size < statSync(original).size, `${base}.webp is not smaller than ${originalName}`);
  }
});

test('every guide <img> keeps width, height and a non-empty alt', () => {
  assert.equal(images.length, CONVERTED.length, 'one <img> per figure');
  for (const tag of images) {
    const src = attr(tag, 'src');
    assert.ok(/^\d+$/.test(attr(tag, 'width') ?? ''), `${src}: width`);
    assert.ok(/^\d+$/.test(attr(tag, 'height') ?? ''), `${src}: height`);
    assert.ok((attr(tag, 'alt') ?? '').length > 0, `${src}: alt`);
  }
});
