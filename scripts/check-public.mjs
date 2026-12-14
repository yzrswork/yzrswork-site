import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { EXCLUDE_FROM_SITEMAP, checkSitemapAgainstPages, scanIndexablePages } from './generate-sitemap.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PUBLIC = join(ROOT, 'public');
const BASE = 'https://yzrswork.com';
const APPS_HOST = 'apps.yzrswork.com';
const APPS_BASE = `https://${APPS_HOST}`;
const ROUTE_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const GUIDE = 'guides/hajimete-no-denshi-kousaku-starter-guide/index.html';
const GUIDE_SOURCE = 'content/guides/hajimete-no-denshi-kousaku-starter-guide.md';
// apps導線（道具箱・サイドバー）の定義はguideごとの .page.mjs に置かれる（scripts/build-guide.mjs は全guide共通）
const GUIDE_BUILD = 'content/guides/hajimete-no-denshi-kousaku-starter-guide.page.mjs';
const GUIDE_URL = `${BASE}/guides/hajimete-no-denshi-kousaku-starter-guide/`;
const AUX_GUIDE = 'guides/aux-no-sound/index.html';
const AUX_GUIDE_SOURCE = 'content/guides/aux-no-sound.md';
const AUX_GUIDE_BUILD = 'content/guides/aux-no-sound.page.mjs';
const AUX_GUIDE_URL = `${BASE}/guides/aux-no-sound/`;
const LP = 'lp/electronics-starter/index.html';
const LP_URL = `${BASE}/lp/electronics-starter/`;
const MAKERS_BENCH_EN = 'en/tools/makers-bench/index.html';
const MAKERS_BENCH_EN_URL = `${BASE}/en/tools/makers-bench/`;
const REPAIR_EN = 'en/builds/usb-boost-cable-repair/index.html';
const REPAIR_EN_URL = `${BASE}/en/builds/usb-boost-cable-repair/`;
const SALVAGE_EN = 'en/builds/volt-1/index.html';
const SALVAGE_EN_URL = `${BASE}/en/builds/volt-1/`;
const DOWNLOADS = 'downloads/index.html';
const FOUNDATION = 'styles/yzrs-ui.css';
const TIMES = 'times/index.html';
const TIMES_URL = `${BASE}/times/`;
const EVENING = 'evening.html';
const WORKS = [
  {
    name: 'MO-1',
    page: 'junkyard/works/mo-1/index.html',
    url: `${BASE}/junkyard/works/mo-1/`,
    assetUrl: 'https://assets.yzrswork.com/junkyard/2026/works/mo-1/official/c5fe94b74d73.jpeg',
    legacyAsset: 'junkyard/works/mo-1/mo-1.jpeg',
    legacyAssetSize: 190049,
    legacyAssetSha256: 'c5fe94b74d733f28fc181666364f5f1f97493f49e8df71d445c0a6c1e12dbac5',
    noteUrl: 'https://note.com/yzrswork/n/n1d2d7c27e061',
    imageSize: 'width="1086" height="1448"',
  },
  {
    name: 'COMPO-1',
    page: 'junkyard/works/compo-1/index.html',
    url: `${BASE}/junkyard/works/compo-1/`,
    assetUrl: 'https://assets.yzrswork.com/junkyard/2026/works/compo-1/official/baf5f55b7510.png',
    legacyAsset: 'junkyard/works/compo-1/compo-1.png',
    legacyAssetSize: 1724324,
    legacyAssetSha256: 'baf5f55b7510ee672a31d372ea20a4d3bb6e0c39190489e058373d259755ec2a',
    noteUrl: 'https://note.com/yzrswork/n/n7ed9240f28cd',
    imageSize: 'width="1448" height="1086"',
  },
  {
    name: 'PDB-1',
    page: 'junkyard/works/pdb-1/index.html',
    url: `${BASE}/junkyard/works/pdb-1/`,
    assetUrl: 'https://assets.yzrswork.com/junkyard/2026/works/pdb-1/official/ff7b503a878b.jpeg',
    legacyAsset: 'junkyard/works/pdb-1/pdb-1.jpeg',
    legacyAssetSize: 216676,
    legacyAssetSha256: 'ff7b503a878ba7f1825c471cb29bc029e362bb227a456a270fd4ef13979ade76',
    noteUrl: 'https://note.com/yzrswork/n/nf10af42494eb',
    imageSize: 'width="1254" height="1254"',
    requiredText: ['PDB-1', '配電盤', '180 × 238 mm', 'DC power distribution / exhibition source: 5V MAIN', 'WAGO SPL-2'],
  },
  {
    name: 'IM-1',
    page: 'junkyard/works/im-1/index.html',
    url: `${BASE}/junkyard/works/im-1/`,
    assetUrl: 'https://assets.yzrswork.com/junkyard/2026/works/im-1/official/550747b4448b.jpeg',
    legacyAsset: 'junkyard/works/im-1/im-1.jpg',
    legacyAssetSize: 228878,
    legacyAssetSha256: '550747b4448ba4cd65654f9654ce7311826d80c97eca5bc24d272b1f0214bbd6',
    noteUrl: 'https://note.com/yzrswork/n/n546adc606ab9',
    imageSize: 'width="1448" height="1086"',
    requiredText: ['IM-1', 'インフィニティミラー', '120 × 165 mm', '5V / DC 5.5×2.1mm center positive', 'Digispark (ATtiny85)', '前面ガラスを約10度傾けた', 'Arduino NanoからDigispark（ATtiny85）へ変更し'],
  },
];
const pages = ['index.html', 'about/index.html', 'privacy/index.html', DOWNLOADS, MAKERS_BENCH_EN, REPAIR_EN, SALVAGE_EN, GUIDE, AUX_GUIDE, LP, ...WORKS.map(({ page }) => page)];
const uiPages = [TIMES, EVENING];
const analyticsPages = new Set(pages);
const errors = [];

function read(relativePath) {
  const path = join(PUBLIC, relativePath);
  if (!existsSync(path)) {
    errors.push(`required fileがない: public/${relativePath}`);
    return '';
  }
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

function readRoot(relativePath) {
  const path = join(ROOT, relativePath);
  if (!existsSync(path)) {
    errors.push(`required source fileがない: ${relativePath}`);
    return '';
  }
  return readFileSync(path, 'utf8').replaceAll('\r\n', '\n');
}

function appUrl(pathname, routeKey) {
  return `${APPS_BASE}${pathname}?yzrs_ref=${routeKey}`;
}

function checkAppUrl(page, rawUrl) {
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    errors.push(`apps URLが不正: ${page}: ${rawUrl}`);
    return;
  }
  if (url.protocol !== 'https:' || url.hostname !== APPS_HOST) {
    errors.push(`apps URLのoriginが不正: ${page}: ${rawUrl}`);
    return;
  }
  for (const parameter of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    if (url.searchParams.has(parameter)) errors.push(`appsリンクにmarketing UTMがある: ${page}: ${rawUrl}`);
  }
  const routeKeys = url.searchParams.getAll('yzrs_ref');
  if (routeKeys.length !== 1 || !routeKeys[0] || routeKeys[0].length > 64 || !ROUTE_KEY_PATTERN.test(routeKeys[0])) {
    errors.push(`appsリンクのyzrs_refが不正: ${page}: ${rawUrl}`);
  }
}

function checkAppLinks(page, html) {
  for (const match of html.matchAll(/<a\b[^>]*\shref=["']((?:https?:)\/\/apps\.yzrswork\.com[^"']*)["']/gi)) {
    checkAppUrl(page, match[1]);
  }
}

function checkExpectedRoute(page, content, pathname, routeKey, markdown = false) {
  const expected = appUrl(pathname, routeKey);
  const marker = markdown ? `](${expected})` : `href="${expected}"`;
  if (!content.includes(marker)) errors.push(`apps routeがない: ${page}: ${expected}`);
}

function countOccurrences(content, needle) {
  return content.split(needle).length - 1;
}

function localPathExists(pathname) {
  let path = pathname.replace(/^\//, '');
  if (!path) path = 'index.html';
  if (path.endsWith('/')) path += 'index.html';
  return existsSync(join(PUBLIC, path));
}

function walkFiles(directory, output = []) {
  for (const entry of readdirSync(directory)) {
    const path = join(directory, entry);
    if (entry === '.git' || entry === 'node_modules' || entry === 'docs') continue;
    if (statSync(path).isDirectory()) walkFiles(path, output);
    else output.push(path);
  }
  return output;
}

function checkInlineScripts(page, html) {
  for (const match of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (/\ssrc\s*=/.test(match[1])) continue;
    if (/\stype=["']importmap["']/i.test(match[1])) continue;
    if (/type=["']application\/ld\+json["']/.test(match[1])) {
      try { JSON.parse(match[2]); } catch (error) { errors.push(`JSON-LDが不正: ${page}: ${error.message}`); }
      continue;
    }
    try { new vm.Script(match[2], { filename: page }); }
    catch (error) { errors.push(`inline JavaScriptが不正: ${page}: ${error.message}`); }
  }
}

function checkImages(page, html) {
  for (const match of html.matchAll(/<img\b([^>]*)>/gi)) {
    const tag = match[0];
    const src = tag.match(/\ssrc=["']([^"']+)["']/i)?.[1];
    if (!tag.includes('alt=')) errors.push(`画像altがない: ${page}`);
    if (!src || /^(https?:|data:)/i.test(src)) continue;
    if (!localPathExists(new URL(src, BASE).pathname)) errors.push(`画像がない: ${page}: ${src}`);
  }
}

// Guide の <picture> に入った WebP 候補。source の実体が本物の WebP か、同じ <picture> の <img> が実在するかを見る。
function checkWebpPictures() {
  const guideFiles = walkFiles(join(PUBLIC, 'guides')).filter((file) => relative(PUBLIC, file).replaceAll('\\', '/').endsWith('/index.html'));
  for (const file of guideFiles) {
    const page = relative(PUBLIC, file).replaceAll('\\', '/');
    const html = readFileSync(file, 'utf8');
    const webpSourcesAll = [...html.matchAll(/<source\b([^>]*)>/gi)].filter((match) => /\stype=["']image\/webp["']/i.test(match[1]));
    let webpSourcesInPictures = 0;
    for (const picture of html.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi)) {
      const body = picture[1];
      const webpSources = [...body.matchAll(/<source\b([^>]*)>/gi)].filter((match) => /\stype=["']image\/webp["']/i.test(match[1]));
      webpSourcesInPictures += webpSources.length;
      if (!webpSources.length) continue;
      const img = body.match(/<img\b[^>]*\ssrc=["']([^"']+)["']/i)?.[1];
      if (!img) { errors.push(`<picture>にimgがない: ${page}`); continue; }
      if (!existsSync(join(PUBLIC, img.replace(/^\//, '')))) errors.push(`<picture>のimgがない: ${page}: ${img}`);
    }
    if (webpSourcesAll.length !== webpSourcesInPictures) errors.push(`image/webp の source が <picture> の外にある: ${page}`);
    for (const match of webpSourcesAll) {
      const srcset = match[1].match(/\ssrcset=["']([^"']+)["']/i)?.[1];
      if (!srcset || !/^\/[^\s,]+$/.test(srcset)) { errors.push(`WebP sourceのsrcsetが不正: ${page}`); continue; }
      const path = join(PUBLIC, srcset.replace(/^\//, ''));
      if (!existsSync(path)) { errors.push(`WebP sourceのファイルがない: ${page}: ${srcset}`); continue; }
      const head = readFileSync(path).subarray(0, 12);
      if (head.toString('ascii', 0, 4) !== 'RIFF' || head.toString('ascii', 8, 12) !== 'WEBP') errors.push(`WebPではないファイル: ${page}: ${srcset}`);
    }
  }
}
checkWebpPictures();

function checkLinks(page, html) {
  for (const match of html.matchAll(/<a\b[^>]*\shref=["']([^"']+)["']/gi)) {
    const href = match[1];
    if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    let url;
    try { url = new URL(href, BASE); } catch { errors.push(`URLが不正: ${page}: ${href}`); continue; }
    if (url.origin !== BASE) continue;
    if (!localPathExists(url.pathname)) errors.push(`内部リンク先がない: ${page}: ${href}`);
  }
}

const expectedFiles = [
  'index.html', 'about/index.html', 'privacy/index.html', 'analytics.js', 'ads.txt', 'robots.txt', 'sitemap.xml', 'llms.txt', 'og.png', FOUNDATION,
  GUIDE, AUX_GUIDE, LP,
  TIMES, EVENING,
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/tools-step1-set.jpg',
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/tools-step2-set.jpg',
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/tools-step3-psu.jpg',
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/parts-amazon-stock-set.png',
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/parts-domestic-stock-set.png',
  'guides/hajimete-no-denshi-kousaku-starter-guide/assets/parts-china-stock-set.png',
  ...WORKS.flatMap(({ page, asset, legacyAsset }) => [page, ...(asset ? [asset] : []), ...(legacyAsset ? [legacyAsset] : [])]),
  'junkyard/lab/multi-target/index.html',
  'junkyard/lab/multi-target/style.css',
  'junkyard/lab/multi-target/app.js',
  'junkyard/lab/multi-target/targets.json',
  'junkyard/lab/multi-target/junkyard-six-targets.mind',
];
for (const file of expectedFiles) read(file);

const htmlByPage = new Map(pages.map((page) => [page, read(page)]));
for (const [page, html] of htmlByPage) {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
  if (new Set(ids).size !== ids.length) errors.push(`idが重複: ${page}`);
  if (!html.includes('<meta charset="utf-8"')) errors.push(`charsetがない: ${page}`);
  if (!html.includes('name="viewport"')) errors.push(`viewportがない: ${page}`);
  if (analyticsPages.has(page) && !html.includes('<script src="/analytics.js"></script>')) errors.push(`Analyticsがない: ${page}`);
  if (html.includes('maximum-scale=1') || html.includes('user-scalable=no')) errors.push(`zoom制限がある: ${page}`);
  checkInlineScripts(page, html);
  checkImages(page, html);
  checkLinks(page, html);
}

const foundationPages = ['index.html', 'about/index.html', 'privacy/index.html', DOWNLOADS, GUIDE, AUX_GUIDE, LP];
const foundationCss = read(FOUNDATION);
for (const page of foundationPages) {
  const html = htmlByPage.get(page);
  if (!html.includes('<link rel="stylesheet" href="/styles/yzrs-ui.css"')) errors.push(`YZRS foundation stylesheetがない: ${page}`);
  if (!html.includes('class="yzrs-ui"')) errors.push(`YZRS foundation opt-inがない: ${page}`);
}
for (const token of ['--yzrs-paper:', '--yzrs-ink:', '--yzrs-accent:', '--yzrs-sans:', 'min-height: 44px']) {
  if (!foundationCss.includes(token)) errors.push(`YZRS foundation token/contractがない: ${token}`);
}
const foundationGuide = htmlByPage.get(GUIDE);
if (!foundationGuide.includes('grid-template-columns:minmax(0,1fr)')) errors.push('Guide mobile layoutがminmax(0,1fr)ではない');
if (!foundationGuide.includes('.article-body a{overflow-wrap:anywhere;word-break:break-word}')) errors.push('Guide long URL wrap契約がない');

const rootAppRoutes = [
  ['/kit/', 'home-hero-kit'],
  ['/kit/', 'home-guide01-kit'],
  ['/bench/', 'home-tool-bench'],
  ['/haisen/', 'home-tool-haisen'],
  ['/handa/', 'home-tool-handa'],
  ['/build/', 'home-tool-build'],
  ['/usbc/', 'home-tool-usbc'],
  ['/hdd/', 'home-tool-hdd'],
  ['/mem/', 'home-tool-mem'],
  ['/glue/', 'home-tool-glue'],
  ['/nurerukun/', 'home-tool-nurerukun'],
  ['/kit/', 'home-tool-kit'],
  ['/pinout/', 'home-tool-pinout'],
  ['/neji/', 'home-tool-neji'],
  ['/fixit/', 'home-fix-all'],
  ['/fixit/yahoo-mail/', 'home-fix-yahoo-mail'],
  ['/fixit/win-share/', 'home-fix-win-share'],
  ['/fixit/pc-boot/', 'home-fix-pc-boot'],
  ['/fixit/obsidian-sync/', 'home-fix-obsidian-sync'],
  ['/fixit/aux-no-sound/', 'home-fix-aux-no-sound'],
  ['/', 'home-all-tools'],
  ['/', 'home-footer-tools'],
];
const rootApp = htmlByPage.get('index.html');
const about = htmlByPage.get('about/index.html');
const guideSource = readRoot(GUIDE_SOURCE);
const guideBuild = readRoot(GUIDE_BUILD);
const guideApp = htmlByPage.get(GUIDE);

checkAppLinks('index.html', rootApp);
checkAppLinks('about/index.html', about);
checkAppLinks(GUIDE, guideApp);
const makersBenchEn = htmlByPage.get(MAKERS_BENCH_EN);
checkAppLinks(MAKERS_BENCH_EN, makersBenchEn);
checkExpectedRoute(MAKERS_BENCH_EN, makersBenchEn, '/bench/en.html', 'makers-bench-en');
const makersBenchToolIds = [...makersBenchEn.matchAll(/<li data-pilot-tool="([^"]+)"/g)].map((match) => match[1]);
if (makersBenchToolIds.join(',') !== 'ohm,led,color,555,battery') {
  errors.push('English Maker\'s Bench authority page must document exactly the five Pilot A tools');
}
for (const deferredToolId of ['tool-vdiv', 'tool-eng']) {
  if (makersBenchEn.includes(`id="${deferredToolId}"`)) errors.push(`Deferred calculator is exposed in English Pilot: ${deferredToolId}`);
}
if (/affiliate\.js|amazon\.co\.jp|amazon\.com|skimlinks|sparkfun/i.test(makersBenchEn)) {
  errors.push('English Maker\'s Bench includes an affiliate integration or destination');
}
if (!makersBenchEn.includes('Theoretical estimate. Real battery runtime has not been physically validated by this calculator.')) {
  errors.push('English Battery Life physical-validation boundary is missing');
}
if (!makersBenchEn.includes('data-source-repo="yzrswork_apps"') || !makersBenchEn.includes('data-source-repo="yzrswork-site"')) {
  errors.push('English Maker\'s Bench source links are not analytics-labeled');
}
for (const [pathname, routeKey] of rootAppRoutes) checkExpectedRoute('index.html', rootApp, pathname, routeKey);
checkExpectedRoute('about/index.html', about, '/', 'about-toolbox');
for (const [pathname, routeKey] of [
  ['/', 'guide01-toolbox'],
  ['/kit/', 'guide01-kit'],
  ['/handa/', 'guide01-handa'],
  ['/bench/', 'guide01-bench'],
]) checkExpectedRoute(GUIDE, guideApp, pathname, routeKey);
for (const [pathname, routeKey] of [
  ['/kit/', 'guide01-kit'],
  ['/handa/', 'guide01-handa'],
  ['/bench/', 'guide01-bench'],
]) checkExpectedRoute(GUIDE_SOURCE, guideSource, pathname, routeKey, true);
if (!guideBuild.includes("toolboxRef: 'guide01-toolbox'")) errors.push(`apps routeがない: ${GUIDE_BUILD}: guide01-toolbox`);
if (!guideBuild.includes(`'${appUrl('/kit/', 'guide01-kit')}'`)) errors.push(`apps routeがない: ${GUIDE_BUILD}: ${appUrl('/kit/', 'guide01-kit')}`);

const auxGuideSource = readRoot(AUX_GUIDE_SOURCE);
const auxGuideBuild = readRoot(AUX_GUIDE_BUILD);
const auxGuideApp = htmlByPage.get(AUX_GUIDE);
checkAppLinks(AUX_GUIDE, auxGuideApp);
checkExpectedRoute(AUX_GUIDE, auxGuideApp, '/', 'auxguide-toolbox');
if (!auxGuideBuild.includes("toolboxRef: 'auxguide-toolbox'")) errors.push(`apps routeがない: ${AUX_GUIDE_BUILD}: auxguide-toolbox`);
for (const [page, content] of [[AUX_GUIDE_SOURCE, auxGuideSource], [AUX_GUIDE_BUILD, auxGuideBuild]]) {
  for (const match of content.matchAll(/https?:\/\/apps\.yzrswork\.com\/[^"'\s)]+/gi)) checkAppUrl(page, match[0]);
}
const auxFixitUrl = 'https://apps.yzrswork.com/fixit/?yzrs_ref=auxguide-fixit#aux-no-sound';
if (countOccurrences(auxGuideApp, `href="${auxFixitUrl}"`) < 2) errors.push('AUX GuideのFix-it導線が2件未満');
if (countOccurrences(auxGuideSource, `](${auxFixitUrl})`) < 2) errors.push('AUX source のFix-it Markdownリンクが2件未満');
for (const expected of [
  'href="https://note.com/yzrswork/n/n4ca2e1ba5b8e"',
  'href="https://note.com/yzrswork/n/ne871f1c34dd9"',
  'href="/guides/hajimete-no-denshi-kousaku-starter-guide/"',
]) if (!auxGuideApp.includes(expected)) errors.push(`AUX Guideにリンクがない: ${expected}`);
if (!guideApp.includes('href="/guides/aux-no-sound/"')) errors.push('Guide 01からAUX Guideへの導線がない');
for (const id of ['symptoms', 'causes', 'what-to-measure', 'tools', 'measurements', 'next']) {
  if (!auxGuideApp.includes(`id="${id}"`)) errors.push(`AUX Guideのheading idがない: ${id}`);
}
if (!/<title>[^<]*AUX[^<]*<\/title>/.test(auxGuideApp)) errors.push('AUX GuideのtitleにAUXがない');
for (const forbidden of ['amzn.to', 'amazon.co.jp', 'link.amazon', '円']) {
  if (auxGuideApp.includes(forbidden)) errors.push(`AUX Guideに禁止語がある: ${forbidden}`);
}
if (/\{\{[^}]+\}\}/.test(auxGuideApp)) errors.push('AUX Guideに未解決placeholderがある');
const auxArticleStart = auxGuideApp.indexOf('<article class="article-body"');
const auxArticleEnd = auxArticleStart >= 0 ? auxGuideApp.indexOf('</article>', auxArticleStart) : -1;
if (auxArticleStart < 0 || auxArticleEnd < 0) {
  errors.push('AUX Guideのarticle-bodyがない');
} else {
  const auxArticle = auxGuideApp.slice(auxArticleStart, auxArticleEnd);
  if (auxArticle.includes('<figure')) errors.push('AUX Guideの本文にfigureがある');
  if (auxArticle.includes('<img')) errors.push('AUX Guideの本文にimgがある');
}
if (!auxGuideApp.includes('grid-template-columns:minmax(0,1fr)')) errors.push('AUX Guide mobile layoutがminmax(0,1fr)ではない');
if (!auxGuideApp.includes('.article-body a{overflow-wrap:anywhere;word-break:break-word}')) errors.push('AUX Guide long URL wrap契約がない');

for (const [page, content] of [[GUIDE_SOURCE, guideSource], [GUIDE_BUILD, guideBuild]]) {
  for (const match of content.matchAll(/https?:\/\/apps\.yzrswork\.com\/[^"'\s)]+/gi)) checkAppUrl(page, match[0]);
}
const sourceKitUrl = appUrl('/kit/', 'guide01-kit');
const generatedKitMarker = `href="${sourceKitUrl}"`;
if (countOccurrences(guideSource, sourceKitUrl) !== 2) errors.push('Guide sourceのkit route数が2ではない');
if (countOccurrences(guideApp, generatedKitMarker) !== 3) errors.push('Generated Guideのkit route数が3ではない');

const uiHtmlByPage = new Map(uiPages.map((page) => [page, read(page)]));
for (const [page, html] of uiHtmlByPage) checkInlineScripts(page, html);

const canonicalExpectations = {
  'index.html': `${BASE}/`,
  'about/index.html': `${BASE}/about/`,
  'privacy/index.html': `${BASE}/privacy/`,
  [DOWNLOADS]: `${BASE}/downloads/`,
  [MAKERS_BENCH_EN]: MAKERS_BENCH_EN_URL,
  [REPAIR_EN]: REPAIR_EN_URL,
  [SALVAGE_EN]: SALVAGE_EN_URL,
  [GUIDE]: GUIDE_URL,
  [AUX_GUIDE]: AUX_GUIDE_URL,
  [LP]: LP_URL,
  ...Object.fromEntries(WORKS.map(({ page, url }) => [page, url])),
  [TIMES]: TIMES_URL,
  [EVENING]: TIMES_URL,
};
for (const [page, canonical] of Object.entries(canonicalExpectations)) {
  const html = uiHtmlByPage.get(page) ?? htmlByPage.get(page);
  if (!html.includes(`<link rel="canonical" href="${canonical}"`)) errors.push(`canonicalが不一致: ${page}`);
}

const root = htmlByPage.get('index.html');
if (!root.includes('<script type="application/ld+json">')) errors.push('TopのJSON-LDがない');
const ORG_ID = `${BASE}/#organization`;
function jsonLdNodes(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].flatMap((match) => {
    try { return [JSON.parse(match[1])]; } catch { return []; }
  });
}
const topJsonLd = jsonLdNodes(root);
const orgNode = topJsonLd.find((node) => node['@type'] === 'Organization' && node['@id'] === ORG_ID);
if (!orgNode) {
  errors.push('TopにOrganization JSON-LD（@id一致）がない');
} else {
  if (orgNode.name !== 'や印工務店') errors.push('Organization nameが不一致');
  if (orgNode.url !== `${BASE}/`) errors.push('Organization urlが不一致');
  if (!Array.isArray(orgNode.sameAs) || !orgNode.sameAs.includes('https://note.com/yzrswork')) errors.push('Organization sameAsにnoteがない');
  if (!orgNode.logo?.startsWith(`${BASE}/`) || !localPathExists(new URL(orgNode.logo).pathname)) errors.push(`Organization logoの参照先がない: ${orgNode.logo}`);
}
if (topJsonLd.find((node) => node['@type'] === 'WebSite')?.publisher?.['@id'] !== ORG_ID) errors.push('TopのWebSiteがOrganizationと結ばれていない');
if (!root.includes('<meta property="og:image" content="https://yzrswork.com/og.png?v=20261126"')) errors.push('TopのOGP画像がない');
for (const path of ['/about/', '/privacy/', '/guides/hajimete-no-denshi-kousaku-starter-guide/']) {
  if (!root.includes(`href="${path}"`)) errors.push(`Topからの導線がない: ${path}`);
}

const guide = htmlByPage.get(GUIDE);
if (!guide.includes('<meta name="robots" content="index,follow,max-image-preview:large"')) errors.push('Guideのrobotsが不一致');
if (!guide.includes('<script type="application/ld+json">')) errors.push('GuideのJSON-LDがない');
const auxGuide = htmlByPage.get(AUX_GUIDE);
if (!auxGuide.includes('<meta name="robots" content="index,follow,max-image-preview:large"')) errors.push('AUX Guideのrobotsが不一致');
if (!auxGuide.includes('<script type="application/ld+json">')) errors.push('AUX GuideのJSON-LDがない');

// ガイドの日付は frontmatter（ソース）と生成HTMLを突き合わせる。手編集や生成し忘れのずれを検出する。
function frontmatterValue(source, key) {
  return source.match(new RegExp(`^${key}:\\s*"?([^"\\r\\n]+?)"?\\s*$`, 'm'))?.[1];
}
function checkGuideDates(label, source, html) {
  const published = frontmatterValue(source, 'date_published');
  const modified = frontmatterValue(source, 'date_modified');
  if (!published || !modified) {
    errors.push(`${label}: frontmatterに日付がない`);
    return;
  }
  const article = jsonLdNodes(html).find((node) => node['@type'] === 'Article');
  if (!article) {
    errors.push(`${label}: Article JSON-LDがない`);
  } else {
    if (article.datePublished !== published) errors.push(`${label}: JSON-LDのdatePublishedがfrontmatterと不一致`);
    if (article.dateModified !== modified) errors.push(`${label}: JSON-LDのdateModifiedがfrontmatterと不一致`);
    if (article.publisher?.['@id'] !== ORG_ID) errors.push(`${label}: JSON-LDのpublisherがOrganizationと結ばれていない`);
  }
  const byline = html.match(/<p class="byline">([\s\S]*?)<\/p>/)?.[1];
  if (!byline) {
    errors.push(`${label}: bylineがない`);
    return;
  }
  if (!byline.includes(`<time datetime="${published}">`)) errors.push(`${label}: bylineの公開日がfrontmatterと不一致`);
  const hasUpdated = byline.includes('更新：');
  if (hasUpdated !== (modified !== published)) errors.push(`${label}: bylineの更新表示が日付の関係と一致しない`);
  if (hasUpdated && !byline.includes(`<time datetime="${modified}">`)) errors.push(`${label}: bylineの更新日がfrontmatterと不一致`);
}
checkGuideDates(GUIDE, guideSource, guideApp);
checkGuideDates(AUX_GUIDE, auxGuideSource, auxGuideApp);

// llms.txt: 1行目の見出し、要約行、絶対URL、リンク先の実在。計測用クエリ・期間限定棚・価格は載せない。
const llmsTxt = existsSync(join(PUBLIC, 'llms.txt')) ? read('llms.txt') : '';
if (llmsTxt.split('\n')[0] !== '# や印工務店') errors.push('llms.txtの1行目が「# や印工務店」ではない');
if (!llmsTxt.split('\n').some((line) => line.startsWith('> '))) errors.push('llms.txtに要約行（> で始まる行）がない');
if (llmsTxt.startsWith('﻿')) errors.push('llms.txtにBOMがある');
if (llmsTxt && !llmsTxt.endsWith('\n')) errors.push('llms.txtの末尾に改行がない');
if (/[ \t]$/m.test(llmsTxt)) errors.push('llms.txtに行末の空白がある');
for (const forbidden of ['yzrs_ref', 'utm_', '円', '/deals']) {
  if (llmsTxt.includes(forbidden)) errors.push(`llms.txtに禁止語がある: ${forbidden}`);
}
if (/\]\((?!https:\/\/)/.test(llmsTxt)) errors.push('llms.txtに絶対URLでないリンクがある');
const llmsLinks = [...llmsTxt.matchAll(/\]\((https:\/\/[^)\s]+)\)/g)].map((match) => match[1]);
for (const url of [GUIDE_URL, AUX_GUIDE_URL, `${APPS_BASE}/fixit/`]) {
  if (!llmsLinks.includes(url)) errors.push(`llms.txtにリンクがない: ${url}`);
}
for (const link of llmsLinks) {
  const url = new URL(link);
  if (url.search || url.hash) errors.push(`llms.txtのリンクにクエリまたはフラグメントがある: ${link}`);
  if (url.origin === BASE) {
    if (!localPathExists(url.pathname)) errors.push(`llms.txtのリンク先がない: ${link}`);
  } else if (url.origin !== APPS_BASE) {
    errors.push(`llms.txtのリンクが想定外のオリジン: ${link}`);
  }
}

const lp = htmlByPage.get(LP);
for (const [label, expected] of [
  ['LPのcanonical', `<link rel="canonical" href="${LP_URL}"`],
  ['LPのrobots', '<meta name="robots" content="noindex,follow"'],
  ['LPのAnalytics', '<script src="/analytics.js"></script>'],
  ['LPのGuide URL', 'href="/guides/hajimete-no-denshi-kousaku-starter-guide/"'],
  ['LPのview event', 'lp_view'],
  ['LPのclick event', 'lp_guide_click'],
]) if (!lp.includes(expected)) errors.push(`${label}がない`);
const lpCtas = [...lp.matchAll(/data-cta-position="([^"]+)"/g)].map((match) => match[1]);
if (lpCtas.join(',') !== 'hero,middle,final') errors.push(`LP CTAがhero,middle,finalではない: ${lpCtas.join(',')}`);
if ((lp.match(/href="\/guides\/hajimete-no-denshi-kousaku-starter-guide\//g) || []).length < 4) errors.push('LPのGuide導線が不足');
for (const forbidden of ['__manus__', 'Manus Analytics', 'OWNER_OPEN_ID', 'access_token', 'JWT', 'shadcn', 'from "react"', "from 'react'"]) {
  if (lp.includes(forbidden)) errors.push(`LPに禁止語がある: ${forbidden}`);
}
if (lp.includes('https://amzn.to/') || lp.includes('target="_blank"')) errors.push('LPに不要な外部遷移がある');

for (const spec of WORKS) {
  const work = htmlByPage.get(spec.page);
  for (const [label, expected] of [
    [`${spec.name}のnote URL`, `href="${spec.noteUrl}"`],
    // 公式写真は切り取らず、元の縦横比のまま出す（e-ZINE 由来の公開版、2026-12-13）。
    [`${spec.name}の公式写真の縦横`, spec.imageSize],
  ]) if (!work.includes(expected)) errors.push(`${label}がない`);
  if (spec.assetUrl) {
    if (!work.includes(`src="${spec.assetUrl}"`)) errors.push(`${spec.name}のR2画像参照がない`);
    if (spec.legacyAsset && work.includes(`src="/${spec.legacyAsset}"`)) errors.push(`${spec.name}が旧ローカル画像を参照している`);
    if (work.includes('IMAGE ASSET PENDING')) errors.push(`${spec.name}に画像保留表示が残っている`);
  } else if (spec.asset) {
    if (!work.includes(`src="/${spec.asset}"`)) errors.push(`${spec.name}の画像参照がない`);
    if (work.includes('IMAGE ASSET PENDING')) errors.push(`${spec.name}に画像保留表示が残っている`);
  } else {
    if (!work.includes('IMAGE ASSET PENDING')) errors.push(`${spec.name}の画像保留表示がない`);
    if (/<img\b/i.test(work)) errors.push(`${spec.name}に未提供画像のimg要素がある`);
  }
  if (/\{\{[^}]+\}\}/.test(work)) errors.push(`${spec.name}に未解決placeholderがある`);
  if (work.includes('height: 210mm')) errors.push(`${spec.name}にA5固定高さがある`);
  for (const expected of spec.requiredText ?? []) {
    if (!work.includes(expected)) errors.push(`${spec.name}に必要な内容がない: ${expected}`);
  }

  const localAsset = spec.asset ?? spec.legacyAsset;
  if (localAsset) {
    const workAssetPath = join(PUBLIC, localAsset);
    if (!existsSync(workAssetPath)) {
      errors.push(`${spec.name}画像ファイルがない: ${localAsset}`);
    } else {
      const workAsset = readFileSync(workAssetPath);
      const sha256 = createHash('sha256').update(workAsset).digest('hex');
      const expectedSize = spec.asset ? spec.assetSize : spec.legacyAssetSize;
      const expectedSha256 = spec.asset ? spec.assetSha256 : spec.legacyAssetSha256;
      if (workAsset.length !== expectedSize) errors.push(`${spec.name}画像サイズが不一致: ${workAsset.length}`);
      if (sha256 !== expectedSha256) errors.push(`${spec.name}画像SHA-256が不一致: ${sha256}`);
    }
  }
}

const robots = read('robots.txt');
if (!robots.includes('Sitemap: https://yzrswork.com/sitemap.xml')) errors.push('robots.txtのSitemap指定がない');
const sitemap = read('sitemap.xml');
for (const url of [BASE + '/', TIMES_URL, `${BASE}/about/`, `${BASE}/privacy/`, MAKERS_BENCH_EN_URL, REPAIR_EN_URL, SALVAGE_EN_URL, GUIDE_URL, AUX_GUIDE_URL]) {
  if (!sitemap.includes(`<loc>${url}</loc>`)) errors.push(`sitemapにURLがない: ${url}`);
}
if (sitemap.includes('/lp/electronics-starter/') || sitemap.includes('/evening.html')) errors.push('sitemapにnoindexまたはlegacy URLがある');
// 双方向: indexable なページは sitemap かEXCLUDEのどちらかにあり、sitemap のURLは必ず indexable。
for (const error of checkSitemapAgainstPages({ indexable: scanIndexablePages(PUBLIC), sitemapXml: sitemap, exclude: EXCLUDE_FROM_SITEMAP })) errors.push(`sitemap: ${error}`);

const analytics = read('analytics.js');
if (!/G-[A-Z0-9]+/.test(analytics)) errors.push('GA4 measurement IDがない');
if (!analytics.includes('var ID = "G-56D3SSB529";')) errors.push('GA4 measurement IDが変更されている');
if (/document\.cookie|localStorage|sessionStorage|email|phone|user_id/i.test(analytics)) errors.push('AnalyticsにPII収集の実装がある');
for (const expected of [
  'tool_link_click',
  'url.protocol !== "https:"',
  'url.hostname !== APP_HOST',
  'url.searchParams.getAll("yzrs_ref")',
  'route_key: routeKey',
  'tool_slug: toolSlug',
  'destination_path: url.pathname',
  'source_link_click',
  'source_repo: sourceRepo',
]) if (!analytics.includes(expected)) errors.push(`tool_link_click実装要素がない: ${expected}`);
if (/\bpreventDefault\s*\(|\bsetTimeout\s*\(/.test(analytics)) errors.push('Analyticsに遷移遅延またはpreventDefaultがある');

function checkToolLinkClickBehavior() {
  const listeners = {};
  const dataLayer = [];
  const document = {
    baseURI: 'https://yzrswork.com/',
    createElement: () => ({}),
    head: { appendChild: () => {} },
    addEventListener: (type, listener) => { listeners[type] = listener; },
  };
  const context = {
    Date,
    URL,
    console,
    dataLayer,
    document,
    window: { dataLayer: [] },
  };
  try {
    vm.runInNewContext(analytics, context, { filename: 'public/analytics.js' });
  } catch (error) {
    errors.push(`Analytics fixtureの実行に失敗: ${error.message}`);
    return;
  }
  if (typeof listeners.click !== 'function') {
    errors.push('tool_link_clickのclick listenerがない');
    return;
  }

  const makeLink = (href, attributes = {}) => ({
    href,
    getAttribute(name) { return attributes[name] ?? null; },
    closest(selector) { return selector === 'a[href]' ? this : null; },
  });
  const eventEntries = () => dataLayer
    .map((entry) => Array.from(entry))
    .filter(([kind, name]) => kind === 'event' && name === 'tool_link_click');
  const sourceEventEntries = () => dataLayer
    .map((entry) => Array.from(entry))
    .filter(([kind, name]) => kind === 'event' && name === 'source_link_click');
  const click = (href, attributes) => listeners.click({ target: makeLink(href, attributes) });

  click('https://apps.yzrswork.com/hdd/?yzrs_ref=home-tool-hdd');
  const events = eventEntries();
  if (events.length !== 1) {
    errors.push('tagged apps linkでtool_link_clickが1件発火しない');
  } else {
    const params = events[0][2];
    if (params?.route_key !== 'home-tool-hdd' || params?.tool_slug !== 'hdd' || params?.destination_path !== '/hdd/') {
      errors.push('tool_link_clickのpayloadが不正');
    }
    if (Object.keys(params ?? {}).sort().join(',') !== 'destination_path,route_key,tool_slug') {
      errors.push('tool_link_clickに想定外parameterがある');
    }
  }

  const before = eventEntries().length;
  for (const href of [
    'https://amazon.co.jp/example',
    'https://note.com/yzrswork',
    'https://apps.yzrswork.com/hdd/',
    'http://apps.yzrswork.com/hdd/?yzrs_ref=home-tool-hdd',
    'https://apps.yzrswork.com.evil.example/hdd/?yzrs_ref=home-tool-hdd',
  ]) click(href);
  if (eventEntries().length !== before) errors.push('除外対象リンクでtool_link_clickが発火した');

  click('https://github.com/yzrswork/yzrswork_apps/tree/main/bench', { 'data-source-repo': 'yzrswork_apps' });
  const sourceEvents = sourceEventEntries();
  if (sourceEvents.length !== 1) {
    errors.push('Maker\'s Bench GitHub source linkでsource_link_clickが1件発火しない');
  } else {
    const params = sourceEvents[0][2];
    if (params?.source_repo !== 'yzrswork_apps' || Object.keys(params ?? {}).join(',') !== 'source_repo') {
      errors.push('source_link_clickにURLや想定外parameterが含まれている');
    }
  }
  click('https://example.com/yzrswork/yzrswork_apps/tree/main/bench', { 'data-source-repo': 'yzrswork_apps' });
  click('https://github.com/other/repository', { 'data-source-repo': 'yzrswork_apps' });
  if (sourceEventEntries().length !== 1) errors.push('許可されていないリンクでsource_link_clickが発火した');
}

checkToolLinkClickBehavior();

const sourceAmazonUrls = [...new Set([...guideSource.matchAll(/https:\/\/amzn\.to\/[A-Za-z0-9]+/g)].map((match) => match[0]))];
for (const url of sourceAmazonUrls) {
  if (!guideApp.includes(`href="${url}"`)) errors.push(`Generated GuideからAmazon URLが失われた: ${url}`);
}

const siteFiles = walkFiles(ROOT).filter((file) => !['.png', '.jpg', '.jpeg'].includes(extname(file).toLowerCase()));
const secretPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /(?:gh[pousr]|github_pat)_[A-Za-z0-9_]{20,}/,
  /(?:sk|rk)-[A-Za-z0-9]{20,}/,
  /(?:CLOUDFLARE_API_TOKEN|GEMINI_API_KEY|GOOGLE_API_KEY|GITHUB_TOKEN|OWNER_OPEN_ID|OAUTH_CLIENT_SECRET)\s*[:=]\s*["']?[A-Za-z0-9_\-]{8,}/i,
];
for (const file of siteFiles) {
  const rel = relative(ROOT, file).replaceAll('\\', '/');
  if (rel.startsWith('docs/') || rel === 'scripts/check-public.mjs') continue;
  if (/^\.env(?:\.|$)/.test(rel.split('/').at(-1))) errors.push(`secret fileがある: ${rel}`);
  const content = readFileSync(file, 'utf8');
  for (const pattern of secretPatterns) if (pattern.test(content)) errors.push(`secret patternがある: ${rel}`);
}

const times = uiHtmlByPage.get(TIMES);
if (!times.includes("'/data/latest.json'")) errors.push('Timesのlatest.json参照がない');
if (!times.includes("fetch('/data/index-manifest.json')")) errors.push('Timesのindex-manifest.json参照がない');
if (times.includes('/evening.html')) errors.push('通常Timesにlegacy evening URL参照がある');
if (times.includes('yzrsTimesForceDay') || times.includes("location.replace('/evening.html')")) errors.push('Timesに旧夜間リダイレクトが残っている');
// Timesは索引させる（noindexなし・canonicalは /times/）。本文は静的な説明文と WebPage JSON-LD で何のページかを示す。
if (/<meta name="robots"[^>]*noindex/i.test(times)) errors.push('Timesにnoindexがある');
if (!times.includes('<p class="editor-comment">YZRS Timesは')) errors.push('Timesの静的な説明文がない');
if (!jsonLdNodes(times).some((node) => node['@type'] === 'WebPage' && node.inLanguage === 'ja' && node.publisher?.['@id'] === ORG_ID)) errors.push('TimesのWebPage JSON-LDがない');
if (!times.includes('<meta name="description" content="や印工務店のAI編集の朝刊・昼刊。')) errors.push('Timesのmeta descriptionが不一致');
if (!read('privacy/index.html').includes('<title>プライバシーポリシー — や印工務店</title>')) errors.push('PrivacyのtitleがYZRS Timesのまま');

const evening = uiHtmlByPage.get(EVENING);
if (!evening.includes('<meta http-equiv="refresh" content="0; url=https://yzrswork.com/times/">')) errors.push('EveningのTimesリダイレクトがない');
if (!evening.includes('href="/times/"')) errors.push('EveningのTimesフォールバック導線がない');
if (errors.length) {
  console.error(`[check] ${errors.length}件のエラー`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log('[check] OK: required files, SEO, links, images, Analytics, robots, sitemap, LP policy, security');
