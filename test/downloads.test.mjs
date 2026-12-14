import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOWNLOADS = join(ROOT, 'public', 'downloads');
const PAGE = readFileSync(join(DOWNLOADS, 'index.html'), 'utf8');

// 配布ページに書いた SHA256 と大きさが、置いた ZIP の実物と食い違わないこと。
// ZIP を差し替えたらページも直す（どちらか片方だけの更新は事故のもと）。
const zips = readdirSync(DOWNLOADS).filter((name) => name.endsWith('.zip')).sort();

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

// ZIP（STORED / DEFLATED どちらでも）の中央ディレクトリからファイル名を読む。
function zipEntryNames(path) {
  const buffer = readFileSync(path);
  const eocd = buffer.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, 'end of central directory not found');
  const count = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const names = [];
  for (let index = 0; index < count; index += 1) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50, 'central directory header expected');
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    names.push(buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8'));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

test('downloads has at least one ZIP', () => {
  assert.ok(zips.length >= 1);
});

for (const name of zips) {
  const path = join(DOWNLOADS, name);

  test(`${name}: the page links to it`, () => {
    assert.ok(PAGE.includes(`href="/downloads/${name}"`), `no link to /downloads/${name}`);
  });

  test(`${name}: the SHA256 on the page matches the file`, () => {
    assert.ok(PAGE.includes(sha256(path)), `page does not show SHA256 ${sha256(path)}`);
  });

  test(`${name}: the file size in the structured data matches the file`, () => {
    assert.ok(PAGE.includes(`"fileSize": "${statSync(path).size}"`), 'fileSize in JSON-LD does not match');
  });

  test(`${name}: contains only the three distribution files in one folder`, () => {
    const names = zipEntryNames(path);
    const folder = name.replace(/\.zip$/, '');
    assert.deepEqual(
      names.map((entry) => entry.replace(`${folder}/`, '')).sort(),
      ['1drive_goodbye_checker.bat', 'README.txt', 'checker.ps1'].sort(),
    );
    for (const entry of names) assert.ok(entry.startsWith(`${folder}/`), `unexpected path: ${entry}`);
  });
}
