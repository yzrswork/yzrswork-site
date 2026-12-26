import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL('../public/' + path, import.meta.url), 'utf8');
test('Japanese headers open the two indexes, including from guide articles', () => {
  const links = [...read('sitemap.xml').matchAll(/<loc>https:\/\/yzrswork\.com(.*?)<\/loc>/g)];
  for (const [, path] of links) {
    if (path.startsWith('/en/')) continue;
    const html = read(path.slice(1) + 'index.html');
    const nav = html.match(/<nav class="yzrs-sitebar-nav".*?<\/nav>/)?.[0];
    assert.ok(nav, path);
    const hrefs = [...nav.matchAll(/href="([^"]+)"/g)].slice(0, 2).map(m => new URL(m[1], 'https://yzrswork.com' + path).href);
    assert.deepEqual(hrefs, ['https://yzrswork.com/#guides', 'https://yzrswork.com/#tools'], path);
  }
});

// Run the actual Times UI script in a minimal DOM without network or browser storage.
function times() {
  const html = read('times/index.html');
  const source = html.split('<script>').at(-1).split('</script>')[0];
  const element = () => ({
    children: [], attrs: {}, classList: { toggle() {}, add() {} },
    setAttribute(key, value) { this.attrs[key] = value; },
    set textContent(value) { this.label = value; this.children = []; },
    get textContent() { return this.label; },
    addEventListener(type, fn) { this[type] = fn; },
    appendChild(node) { this.children.push(node); },
    querySelectorAll() { return []; },
    focus() {},
  });
  const nodes = new Map();
  function get(id) {
    if (!nodes.has(id)) nodes.set(id, element());
    return nodes.get(id);
  }
  const document = { createElement: element, getElementById: get, readyState: 'loading', addEventListener() {} };
  const localStorage = { getItem(k) { return this[k]; }, setItem(k,v) { this[k] = v; } };
  const window = { addEventListener() {} };
  const instrumented = source.replace('var CLIP_KEY', 'window.add = appendSaveButton; window.render = renderClippings; var CLIP_KEY');
  runInNewContext(instrumented, { window, document, localStorage });
  const article = url => {
    const host = element();
    window.add(host, { id: 'shared', title: url, url });
    return host.children;
  };
  return { article, localStorage, list: get('clippings-list'), render: window.render };
}

test('same ID with two URLs can be saved and removed independently, including legacy clippings', () => {
  const { article, list, localStorage, render } = times();
  localStorage.yzrsTimesClippings = JSON.stringify([{ id: 'shared', url: 'https://example.org/1', title: 'a' }]);
  render();
  const [first] = article('https://example.org/1');
  const [second] = article('https://example.org/2');
  assert.equal(first.textContent, '保存済み');
  assert.equal(second.textContent, '保存');
  second.click();
  second.click();
  assert.equal(list.children.length, 2);
  list.children[0].children[1].click();
  assert.equal(first.textContent, '保存済み');
  assert.equal(second.textContent, '保存');
  assert.equal(JSON.parse(localStorage.yzrsTimesClippings).length, 1);
});

test('failed writes report an error without claiming success', () => {
  const { article, localStorage } = times();
  const [button, error] = article('https://example.org/');
  localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
  button.click();
  assert.equal(button.textContent, '保存');
  assert.match(error.textContent, /保存できません/);
});
