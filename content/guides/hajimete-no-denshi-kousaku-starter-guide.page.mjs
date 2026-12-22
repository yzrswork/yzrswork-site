// Guide 01 page settings. Read by scripts/build-guide.mjs.
export default {
  headingIds: {
    '結論': 'answer',
    'この記事について': 'about-this-guide',
    'この記事で分かること': 'overview',
    '対象読者': 'audience',
    '作業手順：3ステップで揃える': 'three-steps',
    'STEP1. 部品はどこで買う？': 'step-1',
    'STEP2. 工具は何から揃える？': 'step-2',
    'STEP3. 消耗品と部品ストックは？': 'step-3',
    '確認方法：買う前にここだけ確認': 'check-before-buying',
    '失敗例：買い方でつまずいた話': 'failure-notes',
    '注意点': 'cautions',
    'まとめ': 'summary',
    '次に読む記事': 'next',
  },
  images: {
    files: {
      'tools-step1-set': 'tools-step1-set.jpg',
      'tools-step2-set': 'tools-step2-set.jpg',
      'tools-step3-psu': 'tools-step3-psu.jpg',
      'parts-amazon-stock-set': 'parts-amazon-stock-set.png',
      'parts-domestic-stock-set': 'parts-domestic-stock-set.png',
      'parts-china-stock-set': 'parts-china-stock-set.png',
    },
    // 読み込み中に本文がずれないよう、img に実寸の width/height を入れる。
    sizes: {
      'tools-step1-set.jpg': [1168, 784],
      'tools-step2-set.jpg': [1168, 784],
      'tools-step3-psu.jpg': [1168, 784],
      'parts-amazon-stock-set.png': [1376, 768],
      'parts-domestic-stock-set.png': [1376, 768],
      'parts-china-stock-set.png': [1376, 768],
    },
    requiredCount: 6,
    og: 'tools-step1-set.jpg',
  },
  toolboxRef: 'guide01-toolbox',
  breadcrumbs: '<a href="/">や印工務店</a> ／ <a href="/#guides">Guide 01</a> ／ スターターガイド',
  kicker: 'GUIDE 01 ／ ELECTRONICS — BEGINNER',
  heroTitle: 'はじめての電子工作<br />スターターガイド',
  dek: '部品はどこで買う？ 工具は何から？ 消耗品はどこまで必要？<br />最初の買い物を、実際に揃える順番でひとつにまとめました。',
  facts: (frontmatter) => [
    { text: '● はじめて', level: true },
    { text: `約${frontmatter.estimated_minutes}分` },
    { text: '3記事を再編集' },
    { text: '失敗例あり' },
  ],
  tocIncludesSteps: true,
  steps: {
    summaries: {
      'step-1': 'Amazon、AliExpress、秋月、千石、aitendoの使い分け',
      'step-2': '最初に買う3つと、そのあとに足す順番',
      'step-3': 'セット品で済むものと、ケチらないもの',
    },
  },
  // 本文の {{ visual: 名前 }} に入る早見表
  visuals: {
    shops: '<div class="cards"><div><small>急いでいる</small><b>Amazon</b><small>届くのも、返品も早い</small></div><div><small>安く、たくさん</small><b>AliExpress</b><small>2週間〜1ヶ月みておく</small></div><div><small>定番、品質重視</small><b>秋月電子、千石電商</b><small>国内の部品店</small></div><div><small>変わった部品</small><b>aitendo</b><small>通販で宝探し</small></div></div>',
    order: '<div class="cards three"><div class="first"><small>1. 最初に</small><b>これで始められる</b><ul class="cards-list"><li>ハンダごて＋こて台</li><li>ニッパー</li><li>ブレッドボード＋ジャンパー線</li></ul></div><div><small>2. 早めに</small><b>作業が楽になる</b><ul class="cards-list"><li>テスター＋プローブ</li><li>サポートスタンド</li><li>ワイヤーストリッパー</li></ul></div><div><small>3. 慣れてきたら</small><b>なくても困らない</b><ul class="cards-list"><li>直流安定化電源</li></ul></div></div><p class="cards-link"><a href="https://apps.yzrswork.com/kit/?yzrs_ref=guide01-kit-need&amp;solder=yes" target="_blank" rel="noopener">持っている物にチェックして、足りない物だけ出す →</a></p>',
    stock: '<div class="cards three"><div><small>Amazonのセット品</small><b>まず試す物</b><ul class="cards-list"><li>抵抗、コンデンサ</li><li>LED</li><li>熱収縮チューブ</li></ul></div><div><small>国内メーカー品</small><b>仕上がりに響く物</b><ul class="cards-list"><li>ハンダ</li><li>吸い取り線</li><li>フラックス</li></ul></div><div><small>まとめ買い</small><b>長く残る物</b><ul class="cards-list"><li>ユニバーサル基板</li><li>Arduino互換品</li></ul></div></div>',
  },
  // 「結論」の直後（「作業手順」の直前）に差し込む。href は本文の Markdown と同じ URL（build-guide.mjs が本文に含まれることを確認する）。
  summaryBox: {
    beforeHeadingId: 'three-steps',
    title: '最初にそろえる道具',
    lead: 'この記事で「必須」にした道具です。迷ったら、まずここから。',
    items: [
      {
        key: 'hakko-fx600a',
        name: 'HAKKO FX600A 温調はんだごて',
        why: '温度を調整できるペン型です。「とりあえず安いやつ」で始めると、すぐ温調が欲しくなります。経験済みです。',
        href: 'https://amzn.to/4eJVEsi',
      },
      {
        key: 'engineer-ns-04',
        name: 'ENGINEER NS-04 マイクロニッパー',
        why: 'リード線や部品の足を切る、いちばん出番の多い工具です。安い物との差が分かりやすいので、ここはケチらないほうがいいです。',
        href: 'https://amzn.to/4g4EKHd',
      },
      {
        key: 'breadboard-jumper-set',
        name: 'ブレッドボード＋ジャンパー線セット',
        why: 'ハンダ付けせずに回路を仮組みして、動くかどうか試すのに使います。',
        href: 'https://amzn.to/4gzgJrS',
      },
    ],
    shelf: { href: 'https://apps.yzrswork.com/deals/?yzrs_ref=guide01-deals', text: '工房の道具箱（Amazonの商品まとめ）を見る' },
  },
  toolLink: { href: 'https://apps.yzrswork.com/kit/?yzrs_ref=guide01-kit', text: '装備ナビでそろえる →' },
  affiliateDisclosure: true,
};
