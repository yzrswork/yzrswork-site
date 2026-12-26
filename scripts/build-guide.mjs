import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, parse as parsePath, resolve as resolvePath } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const GUIDES_DIR = join(ROOT, 'content', 'guides');
const PUBLIC_GUIDES_DIR = join(ROOT, 'public', 'guides');
const DEFAULT_OG_IMAGE = 'https://yzrswork.com/og.png?v=20261126';
const REQUIRED_PAGE_KEYS = ['breadcrumbs', 'kicker', 'heroTitle', 'dek', 'facts', 'toolboxRef', 'toolLink'];

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderPlain(text) {
  return escapeHtml(text)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function isAmazonHref(href) {
  if (!/^https?:\/\//.test(href)) return false;
  const host = new URL(href).hostname.toLowerCase();
  return host === 'amzn.to' || host === 'amazon.co.jp' || host.endsWith('.amazon.co.jp') || host === 'amazon.com' || host.endsWith('.amazon.com');
}

function linkAttributes(href) {
  if (!/^https?:\/\//.test(href)) return '';
  if (isAmazonHref(href)) return ' target="_blank" rel="sponsored nofollow noopener"';
  const host = new URL(href).hostname.toLowerCase();
  if (host === 'apps.yzrswork.com') return ' target="_blank" rel="noopener"';
  return ' target="_blank" rel="noopener noreferrer"';
}

// Amazon へのリンクの直前に置く「広告」表示。全ガイドの本文・枠に共通で付く（ガイドごとに手で書かない）。
function adLabelHtml(href) {
  return isAmazonHref(href) ? '<span class="ad-label" data-ad-label>広告</span>' : '';
}

function renderInline(text) {
  const pattern = /(\*\*[^*]+\*\*|\[[^\]]+\]\((?:https?:\/\/|\/|#)[^)]+\)|`[^`]+`|https?:\/\/[^\s）)\]]+)/g;
  let html = '';
  let cursor = 0;
  for (const match of text.matchAll(pattern)) {
    html += renderPlain(text.slice(cursor, match.index));
    const token = match[0];
    if (token.startsWith('**') || token.startsWith('`')) {
      html += renderPlain(token);
    } else if (token.startsWith('[')) {
      const parsed = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      html += parsed
        ? `${adLabelHtml(parsed[2])}<a href="${escapeHtml(parsed[2])}"${linkAttributes(parsed[2])}>${renderPlain(parsed[1])}</a>`
        : renderPlain(token);
    } else {
      html += `${adLabelHtml(token)}<a href="${escapeHtml(token)}"${linkAttributes(token)}>${escapeHtml(token)}</a>`;
    }
    cursor = match.index + token.length;
  }
  return html + renderPlain(text.slice(cursor));
}

function splitSource(source) {
  const match = source.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  const frontmatter = {};
  if (!match) return { frontmatter, body: source };
  for (const line of match[1].split(/\r?\n/)) {
    const field = line.match(/^([a-z_]+):\s*(.*)$/);
    if (!field) continue;
    frontmatter[field[1]] = field[2].trim().replace(/^"|"$/g, '');
  }
  return { frontmatter, body: source.slice(match[0].length) };
}

function parseManifest(source) {
  const images = [];
  let current = null;
  for (const line of source.split(/\r?\n/)) {
    const id = line.match(/^\s{2}- id:\s*(.+)$/);
    if (id) {
      if (current) images.push(current);
      current = { id: id[1].trim(), source_url: '', alt: '', caption: '', role: '', rights_review: true };
      continue;
    }
    const field = line.match(/^\s{4}([a-z_]+):\s*(.*)$/);
    if (!current || !field) continue;
    let value = field[2].trim();
    if (value.startsWith('"') && value.endsWith('"')) value = JSON.parse(value);
    current[field[1]] = value === 'false' ? false : value === 'true' ? true : value;
  }
  if (current) images.push(current);
  return images;
}

function normalizeBody(body) {
  const output = [];
  let skippingQuoteBlock = false;
  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    const isQuote = /^>\s?/.test(trimmed);
    if (skippingQuoteBlock) {
      if (isQuote || !trimmed) continue;
      skippingQuoteBlock = false;
    }
    const editorial = /^>?\s*\*\*?要確認\*\*?(?:\s*[:：].*)?$/.test(trimmed) ||
      /^>?\s*Codex実装時の注意(?:点)?\s*[:：]/.test(trimmed) ||
      /^-\s+\*\*?要確認\*\*?(?:\s*[:：].*)?$/.test(trimmed);
    if (editorial) {
      if (isQuote) skippingQuoteBlock = true;
      continue;
    }
    output.push(rawLine
      .replace(/\s*[（(]\s*(?:\*\*)?要確認(?:\*\*)?\s*[:：][^）)]*[）)]/g, '')
      .replace(/\s*\*\*要確認\*\*\s*[:：].*$/g, '')
      .replace(/[ \t]+$/g, ''));
  }
  return output.join('\n');
}

export function parseBlocks(rawBody, headingIds) {
  const lines = normalizeBody(rawBody).split(/\r?\n/);
  const blocks = [];
  let index = 0;
  let headingIndex = 0;
  let foldOpen = false;
  const special = (line) => /^#{1,4}\s/.test(line) || /^:::/.test(line) || /^\{\{ visual:\s*[^}]+\}\}$/.test(line) || /^\{\{ image:\s*[^}]+\}\}$/.test(line.trim()) || /^-\s+/.test(line) || /^>\s?/.test(line) || /^---\s*$/.test(line);
  while (index < lines.length) {
    const line = lines[index].trim();
    if (!line) { index += 1; continue; }
    const heading = line.match(/^(#{1,4})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const text = heading[2].trim();
      if (level !== 1) {
        headingIndex += 1;
        blocks.push({ kind: 'heading', level, text, id: headingIds[text] || `section-${headingIndex}` });
      }
      index += 1;
      continue;
    }
    const image = line.match(/^\{\{ image:\s*([^}]+)\}\}$/);
    if (image) { blocks.push({ kind: 'image', imageId: image[1].trim() }); index += 1; continue; }
    // 図や早見表は page.mjs の visuals に置き、本文からは名前で呼ぶ。
    const visual = line.match(/^\{\{ visual:\s*([^}]+)\}\}$/);
    if (visual) { blocks.push({ kind: 'visual', visualId: visual[1].trim() }); index += 1; continue; }
    if (/^\{\{\s*(visual|image)\b/.test(line)) throw new Error(`本文${index + 1}行目: {{ visual: 名前 }} の書き方が違います: ${line}`);
    // 「:::fold 見出し」から「:::」までを折りたたむ。上は短く、詳しい話は開いた人だけに見せる。入れ子にはしない。
    const fold = line.match(/^:::fold\s+(.+)$/);
    if (line.startsWith(':::') && !fold && line !== ':::') throw new Error(`本文${index + 1}行目: ::: の書き方が違います（:::fold 見出し）: ${line}`);
    if (fold || line === ':::') {
      if (Boolean(fold) === foldOpen) throw new Error(`:::fold の開始と終了が対応していません: ${line}`);
      foldOpen = Boolean(fold);
      blocks.push(fold ? { kind: 'foldStart', text: fold[1].trim() } : { kind: 'foldEnd' });
      index += 1;
      continue;
    }
    if (/^---\s*$/.test(line)) { blocks.push({ kind: 'rule' }); index += 1; continue; }
    if (/^-\s+/.test(line)) {
      const items = [];
      while (index < lines.length && /^-\s+/.test(lines[index].trim())) {
        items.push(lines[index].trim().replace(/^-\s+/, ''));
        index += 1;
      }
      blocks.push({ kind: 'list', items });
      continue;
    }
    if (/^>\s?/.test(line)) {
      const quote = [];
      while (index < lines.length && /^>\s?/.test(lines[index].trim())) {
        quote.push(lines[index].trim().replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push({ kind: 'quote', text: quote.join(' ') });
      continue;
    }
    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !special(lines[index].trim())) {
      paragraph.push(lines[index].trim());
      index += 1;
    }
    blocks.push({ kind: 'paragraph', text: paragraph.join(' ') });
  }
  if (foldOpen) throw new Error(':::fold が閉じられていません');
  return blocks;
}

const PRODUCT_KEY_PATTERN = /^[a-z0-9][a-z0-9._-]{0,80}$/;

// 記事冒頭の「最初にそろえる道具」枠。各商品の URL は本文 Markdown に既にあるものだけを使う（buildGuide で確認する）。
function renderSummaryBox(box, body) {
  const items = box.items.map((item) => {
    if (!PRODUCT_KEY_PATTERN.test(item.key)) throw new Error(`summaryBox の key が不正: ${item.key}`);
    if (!isAmazonHref(item.href)) throw new Error(`summaryBox の商品リンクが Amazon ではありません: ${item.href}`);
    if (!body.includes(item.href)) throw new Error(`summaryBox の URL が本文に見つかりません: ${item.href}`);
    return `<li class="pick-item"><p class="pick-name">${escapeHtml(item.name)}</p><p class="pick-why">${escapeHtml(item.why)}</p><p class="pick-action">${adLabelHtml(item.href)}<a class="pick-button" href="${escapeHtml(item.href)}" data-product-key="${item.key}"${linkAttributes(item.href)}>Amazonで詳細を見る</a></p></li>`;
  });
  const shelfHref = box.shelf.href;
  if (!/^https:\/\/apps\.yzrswork\.com\//.test(shelfHref)) throw new Error(`summaryBox の shelf は apps の URL である必要があります: ${shelfHref}`);
  return `<aside class="pick-box" aria-labelledby="pick-title"><h2 class="pick-title" id="pick-title">${escapeHtml(box.title)}</h2><p class="pick-lead">${escapeHtml(box.lead)}</p><ul class="pick-list">${items.join('')}</ul><p class="pick-shelf"><a href="${escapeHtml(shelfHref)}"${linkAttributes(shelfHref)}>${escapeHtml(box.shelf.text)}</a></p></aside>`;
}

export function renderArticle(blocks, images, imageConfig, slug, visuals = {}) {
  const imageMap = new Map(images.map((image) => [image.id, image]));
  return blocks.map((block) => {
    if (block.kind === 'raw') return block.html;
    if (block.kind === 'foldStart') return `<details class="more"><summary>${renderInline(block.text)}</summary><div>`;
    if (block.kind === 'foldEnd') return '</div></details>';
    if (block.kind === 'visual') {
      const html = Object.hasOwn(visuals, block.visualId) ? visuals[block.visualId] : null;
      if (typeof html !== 'string') throw new Error(`page.mjs の visuals にありません: ${block.visualId}`);
      // visuals はリンクの共通処理を通らないので、広告表示の付かない商品リンクをここに書かせない
      if ([...html.matchAll(/href\s*=\s*["']?([^"'\s>]+)/gi)].some((m) => !/^(#|\/(?!\/)|https:\/\/apps\.yzrswork\.com\/)/.test(m[1]))) throw new Error(`visuals に外部リンクや商品リンクは置けません。本文に書いてください: ${block.visualId}`);
      return html;
    }
    if (block.kind === 'heading') {
      const level = Math.min(Math.max(block.level, 2), 4);
      return `<h${level} id="${escapeHtml(block.id)}">${renderInline(block.text)}</h${level}>`;
    }
    // 太字だけの段落は、品名の見出しとして見せる
    if (block.kind === 'paragraph' && /^\*\*[^*]+\*\*$/.test(block.text)) return `<p class="item">${renderInline(block.text)}</p>`;
    if (block.kind === 'paragraph') return `<p>${renderInline(block.text)}</p>`;
    if (block.kind === 'list') return `<ul>${block.items.map((item) => `<li>${renderInline(item)}</li>`).join('')}</ul>`;
    if (block.kind === 'quote') return `<blockquote>${renderInline(block.text)}</blockquote>`;
    if (block.kind === 'rule') return '<hr />';
    const image = imageMap.get(block.imageId);
    const file = image && imageConfig ? imageConfig.files[image.id] : undefined;
    if (!image || image.rights_review !== false || !file) throw new Error(`公開不可または不明な画像: ${block.imageId}`);
    const size = imageConfig.sizes[file];
    if (!size) throw new Error(`画像サイズ未定義: ${file}`);
    const img = `<img src="/guides/${slug}/assets/${file}" width="${size[0]}" height="${size[1]}" alt="${escapeHtml(image.alt)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" />`;
    // 同じ base 名の .webp があるときだけ <picture> で包む。WebP 非対応のブラウザは従来どおり img（PNG/JPG）を読む。
    const webpFile = `${parsePath(file).name}.webp`;
    const picture = existsSync(join(PUBLIC_GUIDES_DIR, slug, 'assets', webpFile))
      ? `<picture><source type="image/webp" srcset="/guides/${slug}/assets/${webpFile}" />${img}</picture>`
      : img;
    return `<figure class="article-figure" data-image-role="${escapeHtml(image.role)}">${picture}<figcaption>${escapeHtml(image.caption)}</figcaption></figure>`;
  }).join('\n');
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// 運用: date_modified は本文・手順を実際に更新した日にする。テンプレートや表示の修正だけで全ガイドの更新日を上げない。
function checkGuideDates(slug, frontmatter) {
  const published = frontmatter.date_published;
  const modified = frontmatter.date_modified;
  if (!published || !modified) throw new Error(`${slug}.md に date_published / date_modified がありません`);
  const isRealDate = (value) => {
    if (!DATE_PATTERN.test(value)) return false;
    const time = Date.parse(`${value}T00:00:00Z`);
    return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
  };
  if (!isRealDate(published) || !isRealDate(modified)) throw new Error(`${slug}.md の日付は実在する YYYY-MM-DD 形式である必要があります`);
  if (published > modified) throw new Error(`${slug}.md の date_published が date_modified より後になっています`);
}

function renderByline({ date_published: published, date_modified: modified }) {
  const updated = modified !== published ? ` ／ 更新：<time datetime="${modified}">${modified}</time>` : '';
  return `<p class="byline">著者：<a href="/about/">や印工務店</a> ／ 公開：<time datetime="${published}">${published}</time>${updated}</p>`;
}

function renderPage({ slug, frontmatter, page, ogImage, toc, article, stepsHtml, factsHtml, originHtml, needHtml, affiliateHtml }) {
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="utf-8" />
<link rel="icon" href="/favicon.ico" sizes="any" />
<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32.png" />
<link rel="apple-touch-icon" href="/apple-touch-icon.png" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(frontmatter.seo_title || frontmatter.title)}｜や印工務店</title>
<meta name="description" content="${escapeHtml(frontmatter.description)}" />
<meta name="robots" content="index,follow,max-image-preview:large" />
<meta name="google-adsense-account" content="ca-pub-8467165715973366" />
<meta property="og:type" content="article" />
<meta property="og:locale" content="ja_JP" />
<meta property="og:title" content="${escapeHtml(frontmatter.title)}" />
<meta property="og:description" content="${escapeHtml(frontmatter.description)}" />
<meta property="og:url" content="https://yzrswork.com/guides/${slug}/" />
<meta property="og:image" content="${ogImage}" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="canonical" href="https://yzrswork.com/guides/${slug}/" />
<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Article', headline: frontmatter.title, description: frontmatter.description, image: ogImage, author: { '@type': 'Person', name: 'や印工務店', url: 'https://yzrswork.com/about/' }, publisher: { '@type': 'Organization', '@id': 'https://yzrswork.com/#organization', name: 'や印工務店', url: 'https://yzrswork.com/' }, datePublished: frontmatter.date_published, dateModified: frontmatter.date_modified, mainEntityOfPage: `https://yzrswork.com/guides/${slug}/`, inLanguage: 'ja' })}</script>
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8467165715973366" crossorigin="anonymous"></script>
<script src="/analytics.js"></script>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=DM+Mono:wght@400;500&family=Noto+Sans+JP:wght@400;500;700&display=swap" rel="stylesheet" />
<style>
:root{--paper:var(--yzrs-paper,#f8f9fb);--paper-deep:var(--yzrs-paper-deep,#eef1f4);--raised:var(--yzrs-paper-raised,#fff);--card:var(--yzrs-paper-raised,#fff);--ink:var(--yzrs-ink,#1b2530);--clay:var(--yzrs-accent,#b5451b);--clay-text:var(--yzrs-accent-text,#9a3a16);--tint:var(--yzrs-action-tint,#e9eff4);--sub:var(--yzrs-action,#3f5f7a);--sub-deep:var(--yzrs-action-deep,#2b4256);--muted:var(--yzrs-muted,#5d6b78);--line:var(--yzrs-separator,#e3e7ec);--line-strong:var(--yzrs-line-strong,#cfd6de);--sans:var(--yzrs-sans,"Noto Sans JP","Yu Gothic",sans-serif);--mono:var(--yzrs-mono,"DM Mono",monospace);--gut:clamp(16px,5vw,56px)}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.85 var(--sans);letter-spacing:.02em;-webkit-font-smoothing:antialiased}
a{color:var(--clay-text);text-underline-offset:3px}
.skip-link{position:fixed;top:8px;left:8px;z-index:10;padding:8px 12px;border-radius:8px;background:var(--sub);color:#fff;transform:translateY(-150%)}
.skip-link:focus{transform:none}
.page{max-width:1240px;margin:0 auto;background:var(--paper)}
.article-hero{padding:clamp(32px,6vw,64px) var(--gut) 24px}
.breadcrumbs{font:12px var(--mono);letter-spacing:.04em;color:var(--muted)}
.kicker{display:block;margin:24px 0 12px;color:var(--clay-text);font:500 11.5px/1.6 var(--mono);letter-spacing:.12em;text-transform:uppercase}
.article-hero h1{max-width:920px;margin:0;color:var(--ink);font-size:clamp(32px,6vw,56px);line-height:1.3;font-weight:700;letter-spacing:.01em}
.dek{max-width:680px;margin:24px 0 0;font-size:17px;line-height:1.85;color:var(--muted)}
.facts{display:flex;flex-wrap:wrap;gap:8px;margin:24px 0 0;padding:0;list-style:none;font-size:13px}
.facts span{display:inline-block;padding:4px 12px;border:1px solid var(--line-strong);border-radius:999px;background:var(--card);color:var(--muted)}
.facts .level{border-color:var(--sub);background:var(--tint);color:var(--sub-deep)}
.byline{margin:16px 0 0;font:12px/1.7 var(--mono);letter-spacing:.04em;color:var(--muted)}
.steps{max-width:calc(1078px + 2 * var(--gut));margin-inline:auto;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:12px;margin:0;padding:0 var(--gut) 32px;list-style:none}
.steps a{display:block;height:100%;padding:20px;border-radius:12px;background:var(--card);border:1px solid var(--line-strong);color:var(--ink);text-decoration:none}
.steps a:hover{border-color:var(--sub)}
.steps b{display:inline-grid;place-items:center;width:32px;height:32px;margin-bottom:8px;border-radius:50%;background:var(--sub);color:#fff;font:500 13px var(--mono)}
.steps strong{display:block;font-size:17px;line-height:1.5}
.steps span{display:block;margin-top:4px;font-size:14px;line-height:1.7;color:var(--muted)}
.layout{display:grid;grid-template-columns:250px minmax(0,780px);justify-content:center;gap:clamp(20px,4vw,48px);padding:0 var(--gut) 64px;align-items:start}
.layout>*{min-width:0}
.article-body{min-width:0}
.article-body a{overflow-wrap:anywhere;word-break:break-word}
.article-body a:not(.tool-link){color:var(--clay-text)}
.breadcrumbs a,.need a{color:var(--clay-text)}
.breadcrumbs a{display:inline-block;padding:4px 0}
.toc{position:sticky;top:20px;padding:12px 16px;border-radius:12px;background:var(--card);border:1px solid var(--line)}
.toc>p{margin:4px 0 8px;color:var(--clay-text);font:500 11.5px var(--mono);letter-spacing:.12em;text-transform:uppercase}
.toc nav{display:grid}
.toc nav a[aria-current="true"]{color:var(--sub-deep);font-weight:700;box-shadow:inset 3px 0 0 var(--sub);padding-left:10px;background:var(--tint)}
.toc nav a{display:flex;align-items:center;min-height:44px;padding:4px 0;border-top:1px solid var(--line);color:var(--ink);font-size:14px;line-height:1.5;text-decoration:none}
.toc .tool-link{display:flex;align-items:center;justify-content:center;min-height:48px;margin-top:16px;padding:0 16px;border-radius:8px;background:var(--sub);color:#fff;font-weight:700;text-decoration:none}
.toc .tool-link:hover{background:var(--sub-deep)}
.content{padding:clamp(20px,4vw,44px);border-radius:12px;background:var(--card);border:1px solid var(--line)}
.origin{margin-bottom:32px;padding:4px 0 4px 16px;border-left:2px solid var(--sub)}
.need{margin:0 0 40px;padding:20px;border:1px solid var(--line-strong);border-radius:12px;background:var(--paper)}
.need h2{margin:0 0 8px;font-size:16px}
.need ul{margin:0 0 12px;padding-left:1.2em}
.need a{font-weight:700}
.need .need-note{margin:12px 0 0;font-size:12.5px;line-height:1.7;color:var(--muted)}
.need .need-note a{font-weight:400}
.origin p{margin:0;font-size:15px}
.origin p+p{margin-top:8px}
.article-body h2{margin:64px 0 16px;padding:0 0 12px;border-bottom:1px solid var(--line-strong);color:var(--ink);font-size:clamp(23px,4vw,30px);line-height:1.5;font-weight:700;scroll-margin-top:16px}
.article-body>h2:first-child{margin-top:0}
.article-body h3{margin:48px 0 16px;padding-bottom:8px;border-bottom:1px solid var(--line);color:var(--ink);font-size:clamp(21px,3.4vw,25px);line-height:1.5;font-weight:700;scroll-margin-top:16px}
.article-body h4{margin:32px 0 8px;font-size:18px;font-weight:700;color:var(--ink)}
.article-body p{margin:0 0 24px;line-height:1.9}
.article-body ul{margin:0 0 24px;padding-left:1.4em}
.article-body li+li{margin-top:8px}
.article-body blockquote{margin:32px 0;padding:16px 20px;border-radius:8px;border-left:2px solid var(--clay);background:var(--paper-deep);font-weight:700}
.article-body hr{margin:48px 0;border:0;border-top:1px solid var(--line)}
.article-body code{padding:1px 6px;border-radius:4px;background:var(--paper-deep);font:13px var(--mono)}
.article-body .item{margin:36px 0 8px;font-size:18px;line-height:1.5}
.more{margin:0 0 20px;border:1px solid var(--line);border-radius:12px;background:var(--paper)}
.more>summary{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:10px 16px;font-size:15px;font-weight:700;line-height:1.5;cursor:pointer;list-style:none}
.more>summary::-webkit-details-marker{display:none}
.more>summary::after{content:"+";color:var(--muted);font:400 18px/1 var(--mono)}
.more[open]>summary::after{content:"−"}
.more>summary:focus-visible{outline:3px solid var(--clay);outline-offset:2px}
.more>div{padding:4px 16px 4px;font-size:15px}
.more>div p,.more>div ul{margin-bottom:16px}
.cards{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:0 0 24px}
.cards.three{grid-template-columns:repeat(3,minmax(0,1fr))}
.cards>div{padding:14px 16px;border:1px solid var(--line-strong);border-radius:12px;background:var(--card)}
.cards>div.first{border-color:var(--sub);background:var(--tint)}
.cards small{display:block;color:var(--muted);font-size:13px;line-height:1.6}
.cards b{display:block;font-size:17px;line-height:1.5}
.cards .cards-list{margin:6px 0 0;padding:0;list-style:none;font-size:14.5px;line-height:1.6}
.cards .cards-list li+li{margin-top:4px}
.cards-link{margin:-8px 0 28px;font-size:14px;font-weight:700}
@media(max-width:620px){.cards.three{grid-template-columns:minmax(0,1fr)}.cards>div{padding:12px 14px}}
.article-figure{margin:32px 0 48px;padding:0}
.article-figure img{display:block;width:100%;height:auto;border:1px solid var(--line-strong);border-radius:0;background:#fff}
.article-figure figcaption{padding:8px 0;border-bottom:1px solid var(--line);color:var(--muted);font:12px/1.7 var(--mono);letter-spacing:.04em}
.affiliate{margin-top:56px;padding:20px 24px;border:1px solid var(--line);border-radius:12px;background:var(--paper-deep)}
.affiliate h2{margin:0 0 8px;padding:0;border:0;background:none;color:var(--clay-text);font:500 11.5px var(--mono);letter-spacing:.12em;text-transform:uppercase}
.affiliate p{margin:8px 0;font-size:13px}
.ad-label{display:inline-block;margin-right:6px;padding:0 6px;border:1px solid var(--line-strong);border-radius:4px;background:var(--card);color:var(--muted);font:500 11px/20px var(--mono);letter-spacing:.04em;white-space:nowrap;vertical-align:middle}
.article-body .pick-box{margin:0 0 40px;padding:20px;border:1px solid var(--line-strong);border-radius:12px;background:var(--paper)}
.article-body .pick-box .pick-title{margin:0 0 8px;padding:0;border:0;color:var(--ink);font-size:18px;line-height:1.5;font-weight:700}
.article-body .pick-box .pick-lead{margin:0 0 16px;font-size:14px;line-height:1.7;color:var(--muted)}
.article-body .pick-box .pick-list{display:grid;gap:12px;margin:0;padding:0;list-style:none}
.article-body .pick-box .pick-list li+li{margin-top:0}
.article-body .pick-box .pick-item{padding:16px;border:1px solid var(--line);border-radius:8px;background:var(--raised)}
.article-body .pick-box .pick-name{margin:0;color:var(--ink);font-size:16px;font-weight:700;line-height:1.5}
.article-body .pick-box .pick-why{margin:4px 0 12px;font-size:14px;line-height:1.7;color:var(--muted)}
.article-body .pick-box .pick-action{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0}
.article-body .pick-box .pick-action .ad-label{margin-right:0}
.article-body .pick-box a.pick-button{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;background:var(--sub);color:#fff;font-size:14px;font-weight:700;text-decoration:none}
.article-body .pick-box a.pick-button:hover{background:var(--sub-deep)}
.article-body .pick-box .pick-shelf{margin:16px 0 0;font-size:14px}
.article-body .pick-box .pick-shelf a{font-weight:700}
.site-footer{display:grid;grid-template-columns:1fr auto;gap:24px;padding:32px var(--gut);border-top:1px solid var(--line);background:var(--raised)}
.footer-links{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:0 8px;font-size:13px}
.footer-links a{display:inline-flex;align-items:center;min-height:44px;padding:0 6px;color:var(--clay-text)}
.site-footer p{margin:4px 0}
.site-footer small{font:11px var(--mono);color:var(--muted)}
@media(max-width:900px){.layout{grid-template-columns:minmax(0,1fr)}
.toc{position:static;padding:0;border:0;background:none}
.toc>p,.toc nav{display:none}
.toc .tool-link{margin-top:0;background:var(--card);border:1px solid var(--sub);color:var(--sub-deep)}
.toc .tool-link:hover{background:var(--tint)}
.site-footer{grid-template-columns:1fr}
.footer-links{justify-content:flex-start}
}
@media(max-width:540px){.page{margin:0}
.article-hero{padding-top:20px}
.kicker{margin:12px 0 6px}
.dek{margin-top:12px;font-size:15px;line-height:1.75}
.facts{margin-top:14px;gap:6px}
.facts span{padding:2px 10px;font-size:12px}
.byline{margin-top:10px}
.steps{gap:8px;padding-bottom:20px}
.steps a{display:grid;grid-template-columns:auto minmax(0,1fr);column-gap:12px;padding:10px 14px}
.steps b{grid-row:span 2;align-self:center;margin:0}
.steps strong{font-size:15.5px}
.steps span{margin:0;font-size:13px;line-height:1.55}
.content{padding:18px 16px}
.article-body h2{margin-top:48px}
.article-body h3{margin-top:40px}
.article-body p{margin-bottom:16px;line-height:1.8}
.article-body ul{margin-bottom:16px}
.article-body .pick-box{padding:14px}
.article-body .pick-box .pick-item{padding:12px 14px}
.article-body .pick-box .pick-why{margin-bottom:8px}
.article-figure{margin:20px 0 28px}
}
.mtoc{display:none}
@media(max-width:900px){
html{--toc-space:calc(72px + env(safe-area-inset-bottom,0px));scroll-padding-bottom:var(--toc-space)}
body{padding-bottom:var(--toc-space)}
.mtoc{position:fixed;left:0;right:0;bottom:0;z-index:20;display:flex;gap:8px;align-items:flex-end;padding:8px max(12px,env(safe-area-inset-right,0px)) calc(8px + env(safe-area-inset-bottom,0px)) max(12px,env(safe-area-inset-left,0px));background:var(--raised);border-top:1px solid var(--line-strong)}
.mtoc details{flex:1;min-width:0}
.mtoc summary{display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:8px;background:var(--sub);color:#fff;font-weight:700;list-style:none}
.mtoc summary::-webkit-details-marker{display:none}
.mtoc details[open] summary{margin-top:8px}
.mtoc-list{display:grid;max-height:55vh;overflow-y:auto;order:-1}
.mtoc details[open]{display:flex;flex-direction:column-reverse}
.mtoc-list a{display:flex;align-items:center;min-height:44px;border-bottom:1px solid var(--line);color:var(--ink);font-size:14px;text-decoration:none}
.mtoc-top{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:8px;border:1px solid var(--line-strong);background:var(--card);font-size:14px;text-decoration:none;color:var(--ink)}
}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}
}
</style>
<link rel="stylesheet" href="/styles/yzrs-ui.css" />
<link rel="stylesheet" href="/styles/yzrs-header.css" />
</head>
<body class="yzrs-ui">
<a class="skip-link" href="#article-content">本文へ移動</a>
<div class="page">
<header class="yzrs-sitebar"><div class="yzrs-sitebar-inner"><a class="yzrs-sitebar-brand" href="/"><b>や印工務店</b><span>yzrswork</span></a><nav class="yzrs-sitebar-nav" aria-label="主要な案内"><a href="/#guides" aria-current="page">ガイド</a><a href="/#tools">道具箱</a><a href="/times/">Times</a><a href="/about/">工房案内</a></nav></div></header>
<main>
<section class="article-hero"><nav class="breadcrumbs" aria-label="パンくず">${page.breadcrumbs}</nav><p class="kicker">${escapeHtml(page.kicker)}</p><h1>${page.heroTitle}</h1><p class="dek">${page.dek}</p><div class="facts">${factsHtml}</div>${renderByline(frontmatter)}</section>
${stepsHtml}
<div class="layout"><aside class="toc" aria-label="この記事の目次"><p>CONTENTS</p><nav>${toc.map((item) => `<a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>`).join('')}</nav><a class="tool-link" href="${page.toolLink.href}">${escapeHtml(page.toolLink.text)}</a></aside><div class="content">${originHtml}${needHtml}<article class="article-body" id="article-content">${article}</article>${affiliateHtml}</div></div>
</main>
<footer class="site-footer"><div><strong>や印工務店</strong><p>作る。直す。測って確かめる。</p><small>© や印工務店 ／ 記事内容と購入条件は公開時点の情報です。</small></div><nav class="footer-links" aria-label="フッター"><a href="/">工房トップ</a><a href="https://apps.yzrswork.com/?yzrs_ref=${escapeHtml(page.toolboxRef)}">Webツール一覧</a><a href="/about/">工房案内</a><a href="/privacy/">プライバシー</a><a href="https://forms.gle/y3zyPFtuNh8qpj18A">問い合わせ</a><a href="/about/#advertising">広告・Amazon関連表記</a></nav></footer>
</div>
<nav class="mtoc" aria-label="ページ内の移動"><details><summary>目次</summary><div class="mtoc-list">${toc.map((item) => `<a href="#${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>`).join('')}</div></details><a class="mtoc-top" href="#">↑ 上へ</a></nav>
<script>
(() => {
  const nav = document.querySelector('.mtoc');
  const details = nav.querySelector('details');
  nav.addEventListener('click', event => {
    if (event.target.closest('a')) details.open = false;
  });
  nav.addEventListener('keydown', event => {
    if (event.key === 'Escape' && details.open) {
      details.open = false;
      nav.querySelector('summary').focus();
    }
  });
  document.addEventListener('focusin', event => {
    if (nav.contains(event.target) || !nav.offsetHeight) return;
    details.open = false;
    if (event.target.matches(':focus-visible') &&
        event.target.getBoundingClientRect().bottom > nav.getBoundingClientRect().top) {
      event.target.scrollIntoView({block: 'center', behavior: 'instant'});
    }
  });
})();
</script>
<script>(()=>{const links=[...document.querySelectorAll('.toc nav a')];const map=new Map(links.map((a)=>[a.getAttribute('href').slice(1),a]));if(!('IntersectionObserver' in window))return;const io=new IntersectionObserver((entries)=>{for(const e of entries){if(e.isIntersecting&&map.has(e.target.id)){links.forEach((a)=>a.removeAttribute('aria-current'));map.get(e.target.id).setAttribute('aria-current','true');}}},{rootMargin:'0px 0px -70% 0px'});map.forEach((_,id)=>{const el=document.getElementById(id);if(el)io.observe(el);});})();</script>
</body>
</html>
`;
}

async function loadPage(slug) {
  const pagePath = join(GUIDES_DIR, `${slug}.page.mjs`);
  if (!existsSync(pagePath)) throw new Error(`${slug}.md に対応する ${slug}.page.mjs がありません`);
  const { default: page } = await import(pathToFileURL(pagePath).href);
  if (!page || typeof page !== 'object') throw new Error(`${slug}.page.mjs は default export のオブジェクトである必要があります`);
  for (const key of REQUIRED_PAGE_KEYS) {
    if (page[key] === undefined) throw new Error(`${slug}.page.mjs に ${key} がありません`);
  }
  return page;
}

function loadImages(slug) {
  const manifestPath = join(GUIDES_DIR, `${slug}.images.yaml`);
  return existsSync(manifestPath) ? parseManifest(readFileSync(manifestPath, 'utf8')) : [];
}

async function buildGuide(slug) {
  const source = join(GUIDES_DIR, `${slug}.md`);
  const output = join(PUBLIC_GUIDES_DIR, slug, 'index.html');
  const page = await loadPage(slug);
  const imageConfig = page.images;
  const images = loadImages(slug);
  if (imageConfig?.requiredCount !== undefined && (images.length !== imageConfig.requiredCount || images.some((image) => image.rights_review !== false))) {
    throw new Error(`画像manifestは権利確認済み${imageConfig.requiredCount}点である必要があります`);
  }

  const { frontmatter, body } = splitSource(readFileSync(source, 'utf8'));
  checkGuideDates(slug, frontmatter);
  const blocks = parseBlocks(body, page.headingIds ?? {});
  if (page.summaryBox) {
    const index = blocks.findIndex((block) => block.kind === 'heading' && block.id === page.summaryBox.beforeHeadingId);
    if (index < 0) throw new Error(`${slug}.page.mjs の summaryBox.beforeHeadingId が見つかりません`);
    blocks.splice(index, 0, { kind: 'raw', html: renderSummaryBox(page.summaryBox, body) });
  }
  const toc = blocks.filter((block) => block.kind === 'heading' && (block.level === 2 || (page.tocIncludesSteps === true && block.text.startsWith('STEP'))));
  const article = renderArticle(blocks, images, imageConfig, slug, page.visuals);

  const stepItems = blocks.filter((block) => block.kind === 'heading' && /^STEP\d/.test(block.text));
  const stepsHtml = page.steps && stepItems.length
    ? `<ol class="steps" aria-label="3ステップ">${stepItems.map((item, i) => `<li><a href="#${escapeHtml(item.id)}"><b>${i + 1}</b><strong>${escapeHtml(item.text.replace(/^STEP\d+\.\s*/, ''))}</strong><span>${escapeHtml(page.steps.summaries?.[item.id] || '')}</span></a></li>`).join('')}</ol>`
    : '';

  let needHtml = '';
  if (page.need) {
    const needStart = body.indexOf(page.need.anchor);
    const needSection = needStart >= 0 ? body.slice(needStart).split(/\n#{2,4}\s/)[0] : '';
    const needItems = [...needSection.matchAll(/^\*\*([^*]+)\*\*\s*$/gm)].map((match) => match[1]);
    if (needItems.length) {
      needHtml = `<section class="need" aria-labelledby="need-title"><h2 id="need-title">${escapeHtml(page.need.title)}</h2><ul>${needItems.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}</ul><a href="${escapeHtml(page.need.href)}">${escapeHtml(page.need.linkText)}</a><p class="need-note">${page.need.note}</p></section>`;
    }
  }

  const factsHtml = page.facts(frontmatter).map((fact) => `<span${fact.level ? ' class="level"' : ''}>${escapeHtml(fact.text)}</span>`).join('');
  const originHtml = page.origin?.length
    ? `<div class="origin">${page.origin.map((paragraph) => `<p>${paragraph}</p>`).join('')}</div>`
    : '';
  const affiliateHtml = page.affiliateDisclosure === false
    ? ''
    : '<aside class="affiliate" id="affiliate-disclosure"><h2>Amazonアソシエイトについて</h2><p>この記事にはAmazonアソシエイトのアフィリエイトリンクを含みます。リンク経由の購入により、や印工務店が紹介料を受け取る場合があります。Amazonのアソシエイトとして、や印工務店は適格販売により収入を得ています。</p><p>価格・在庫・型番・販売元は購入時にリンク先で確認してください。</p></aside>';
  const ogImage = imageConfig?.og ? `https://yzrswork.com/guides/${slug}/assets/${imageConfig.og}` : DEFAULT_OG_IMAGE;

  const html = renderPage({ slug, frontmatter, page, ogImage, toc, article, stepsHtml, factsHtml, originHtml, needHtml, affiliateHtml });
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, html, 'utf8');
  console.log(`[build:guide] ${output}`);
}

const slugs = readdirSync(GUIDES_DIR)
  .filter((name) => name.endsWith('.md'))
  .map((name) => name.slice(0, -'.md'.length))
  .sort();
// テストから読み込んだときは、ファイルを書き出さない
if (process.argv[1] && fileURLToPath(import.meta.url) === resolvePath(process.argv[1])) {
  for (const slug of slugs) await buildGuide(slug);
}
