/* BFSERV — 出張自転車修理 料金データ（出張費・消費税込み）
   Source: bfserv.co.jp/area_prices/minato/ ・ /shinagawa/（2026-12 時点・全対応エリア共通料金）
   構成は元サイトに合わせる：メニュー（00〜08）> 作業時間 > 項目（前輪／後輪の料金・サイズ）> 対応自転車／交換部品 */
window.BF_PRICES = {
  updated: '2026-12',
  areas: [
    { id: 'shinagawa', jp: '品川区', en: 'Shinagawa', main: true },
    { id: 'minato', jp: '港区', en: 'Minato', main: true },
    { id: 'shibuya', jp: '渋谷区', en: 'Shibuya', main: true },
    { id: 'meguro', jp: '目黒区', en: 'Meguro', main: true },
    { id: 'ota', jp: '大田区', en: 'Ota', main: true },
    { id: 'setagaya', jp: '世田谷区', en: 'Setagaya', main: false },
    { id: 'koto', jp: '江東区', en: 'Koto', main: false },
    { id: 'chiyoda', jp: '千代田区', en: 'Chiyoda', main: false },
    { id: 'chuo', jp: '中央区', en: 'Chuo', main: false }
  ],
  menus: [
    {
      id: 'g00', code: '00', title: 'パンク修理', target: '各種自転車 向け', time: '20〜30分',
      items: [
        { code: '00-1', name: '自転車 向け', lines: [
          { label: 'パンク修理・チェック：タイヤ1本分', price: 3000, sub: 'パンク1ヶ所分／2ヶ所目以降 +300円・虫ゴム交換（前後分）含む' },
          { label: 'パンク修理・チェック：タイヤ2本分', price: 4900, sub: 'パンク1ヶ所分／2ヶ所目以降 +300円・虫ゴム交換（前後分）含む' } ] },
        { code: '00-2', name: 'eバイク・ファットバイク 向け', lines: [
          { label: 'パンク修理・チェック：前輪分', price: '6,900円〜', sub: 'パンク1ヶ所分／2ヶ所目以降 +500円' },
          { label: 'パンク修理・チェック：後輪分', price: '9,900円〜', sub: 'パンク1ヶ所分／2ヶ所目以降 +500円' } ] }
      ]
    },
    {
      id: 'g01', code: '01', title: 'チューブ交換', target: '各種自転車 向け', time: '20〜30分',
      items: [
        { code: '01-1', name: 'シティサイクル・小径車', lines: [
          { label: '前輪：チューブ交換', valve: '英式バルブ用', price: 6400 },
          { label: '後輪：チューブ交換', valve: '英式バルブ用', price: 6900 } ] },
        { code: '01-2', name: '電動アシスト', lines: [
          { label: '前輪：チューブ交換', valve: '英式バルブ用', price: 6800 },
          { label: '後輪：チューブ交換', valve: '英式バルブ用', price: 7900 } ] },
        { code: '01-3', name: 'シティサイクル・小径車・アシスト 用', tag: '法人様向け', lines: [
          { label: '前後輪：パンクレスチューブ交換', price: 25900, sub: '部品代含む交換作業費（パンクレスチューブ2本 約12,000円）' } ] }
      ],
      notes: ['米式バルブ、仏式バルブは割高になります。']
    },
    {
      id: 'g02', code: '02', title: 'タイヤ・チューブ交換 1', target: '普通自転車 向け', time: '20〜30分',
      items: [
        { code: '02-1', name: 'シティサイクル 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '24・26・27インチ × 1-3/8<br>24・26・27インチ × 1-1/2', valve: '英式バルブ用', price: 7400 },
          { label: '後輪：タイヤ・チューブ交換', size: '24・26・27インチ × 1-3/8<br>24・26・27インチ × 1-1/2', valve: '英式バルブ用', price: 7900 } ],
          bikes: ['シティサイクル、ママチャリ等'], parts: ['パナレーサー製：ロイヤルロード', 'IRC製：シティポップ', 'etc'] },
        { code: '02-2', name: '小径車 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '14・16・18・20インチ × 1.75・1.95', valve: '英式バルブ用', price: 8800 },
          { label: '後輪：タイヤ・チューブ交換', size: '14・16・18・20インチ × 1.75・1.95', valve: '英式バルブ用', price: 9900 } ],
          bikes: ['小径車'], parts: ['パナレーサー製：ロイヤルロードプラス', 'パナレーサー製：カスタムタフ【のこり在庫分】', 'etc'] }
      ],
      notes: ['上記以外のサイズはお問い合わせください。', '日本メーカー以外の自転車の交換は別途費用がかかります。', '米式バルブ、仏式バルブは割高になります。']
    },
    {
      id: 'g03', code: '03', title: 'タイヤ・チューブ交換 2', target: '電動アシスト 向け', time: '20〜30分',
      items: [
        { code: '03-1', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '24・26・27インチ × 1-3/8', valve: '英式バルブ用', price: 8800 },
          { label: '後輪：タイヤ・チューブ交換', size: '24・26・27インチ × 1-3/8', valve: '英式バルブ用', price: 9900 } ],
          bikes: ['パナソニック：ビビ、ティモ', 'ブリヂストン：アシスタ', 'ヤマハ：パス', 'etc'], parts: ['パナレーサー製：E-ライド', 'IRC製：サイクルシード', 'etc'] },
        { code: '03-2', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '24・26・27インチ × 1-1/2', valve: '英式バルブ用', price: 9800 },
          { label: '後輪：タイヤ・チューブ交換', size: '22・24・26・27インチ × 1-1/2', valve: '英式バルブ用', price: 10900 } ],
          bikes: ['パナソニック：ビビ、ティモ', 'ブリヂストン：アシスタ', 'ヤマハ：パス', 'etc'], parts: ['ブリヂストン製：Eマイティロード4.5', 'パナレーサー製：E-ライドプラス', 'IRC製：足楽', 'etc'] },
        { code: '03-3', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '20インチ × 1.75・1.95', valve: '英式バルブ用', price: 9800 },
          { label: '後輪：タイヤ・チューブ交換', size: '20インチ × 1.75・1.95', valve: '英式バルブ用', price: 10900 } ],
          bikes: ['パナソニック：プロム、SW、グリッター、ベロスターミニ、EZ', 'ブリヂストン：アシスタユニ、ラクット', 'ヤマハ：パスシティC', 'etc'], parts: ['パナレーサー製：ロイヤルロードプラス', 'パナレーサー製：カスタムタフ【のこり在庫分】', 'etc'] },
        { code: '03-4', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '20インチ × 1-3/8', valve: '英式バルブ用', price: 10800 },
          { label: '後輪：タイヤ・チューブ交換', size: '20インチ × 1-3/8', valve: '英式バルブ用', price: 11900 } ],
          bikes: ['ブリヂストン：リアルストリーム ミニ', 'ヤマハ：パスシティX', 'etc'], parts: ['パナレーサー製：ハードランナーII', 'etc'] },
        { code: '03-5', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '24インチ × 1.75', valve: '英式バルブ用', price: 9800 },
          { label: '後輪：タイヤ・チューブ交換', size: '24インチ × 1.75', valve: '英式バルブ用', price: 10900 } ],
          bikes: ['ブリヂストン：ビッケ グリ、モブ【前輪向け】', 'ヤマハ：パスシティV、パスシオン-U', 'etc'], parts: ['IRC製：足楽', 'etc'] },
        { code: '03-6', name: 'アシスト 向け', tag: '在庫分のみ', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '26インチ × 1.75・2.00', valve: '英式バルブ用', price: 10800 },
          { label: '後輪：タイヤ・チューブ交換', size: '26インチ × 1.75・2.00', valve: '英式バルブ用', price: 11900 } ],
          bikes: ['パナソニック：ギュット【26インチ】、ティモ、BP02', 'ブリヂストン：ハイディー、ステップクルーズ', 'ヤマハ：パスシティULU・RIN', 'etc'], parts: ['IRC製：ブリロ', 'etc'] },
        { code: '03-7', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '20インチ × 1-3/4<br>22インチ × 1-1/2', valve: '英式バルブ用', price: 11800 },
          { label: '後輪：タイヤ・チューブ交換', size: '20インチ × 1-3/4<br>22インチ × 1-1/2', valve: '英式バルブ用', price: 12900 } ],
          bikes: ['パナソニック：ギュット、ギュット・ステージ・22【22インチ】', 'etc'], parts: ['パナレーサー製：E-ride PLUS', 'パナソニック製：パンクガードマンPLUS', 'etc'] },
        { code: '03-8.1', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '20インチ × 2.125', valve: '英式バルブ用', price: 10800 },
          { label: '後輪：タイヤ・チューブ交換', size: '20インチ × 2.125', valve: '英式バルブ用', price: 11900 } ],
          bikes: ['パナソニック：ギュット【20インチ】', 'ブリヂストン：ビッケ', 'ヤマハ：パス', 'etc'], parts: ['IRC製：ロイヤルロードプラス', 'etc'] },
        { code: '03-8.2', name: 'アシスト 向け', lines: [
          { label: '前輪：タイヤ・チューブ交換', size: '20インチ × 2.00', valve: '英式バルブ用', price: 11800 },
          { label: '後輪：タイヤ・チューブ交換', size: '20インチ × 2.00', valve: '英式バルブ用', price: 12900 } ],
          bikes: ['パナソニック：ギュット【20インチ】', 'ブリヂストン：ビッケ', 'ヤマハ：パス', 'etc'], parts: ['パナソニック製：パンクガードマンα'] }
      ],
      notes: ['上記以外のサイズはお問い合わせください。', '日本メーカー以外の交換は別途費用がかかります。', '米式バルブ、仏式バルブは割高になります。']
    },
    {
      id: 'g04', code: '04', title: 'ブレーキ関連', target: '各種自転車 向け', time: '10〜30分',
      items: [
        { code: '04-1', name: 'ブレーキワイヤー交換', lines: [
          { label: '前輪', price: 5400, with: 2800 }, { label: '後輪', price: 5400, with: 2400 }, { label: '前後輪', price: 7800 } ] },
        { code: '04-2', name: 'ブレーキケーブル交換', lines: [
          { label: '前輪', price: 5900, with: 2900 }, { label: '後輪', price: 5900, with: 2900 }, { label: '前後輪', price: 8800 } ] },
        { code: '04-3', name: 'ブレーキパッド交換', lines: [
          { label: '前輪用', size: 'アルミ・ステンレスリム用', price: 5400, with: 2400 },
          { label: '前または後輪用', size: 'ロード・Vブレーキ用', price: 6400, with: 3400 } ] },
        { code: '04-4', name: '後輪用ブレーキ交換', lines: [
          { label: 'サーボブレーキ交換', price: 7900, with: 5900, sub: '後輪のチューブ交換・タイヤチューブ交換と同時：4,900円' },
          { label: 'ローラーブレーキ交換【冷却フィン付き】', price: 11900, with: 9900, sub: '後輪のチューブ交換・タイヤチューブ交換と同時：8,900円' },
          { label: 'NEXUS リヤハブローラーブレーキ交換', price: 13900, with: 11900, sub: '後輪のチューブ交換・タイヤチューブ交換と同時：10,900円' } ] }
      ]
    },
    {
      id: 'g05', code: '05', title: '変速関連', target: '各種自転車 向け', time: '20〜30分',
      items: [
        { code: '05-1', name: '外装変速ワイヤー交換', lines: [
          { label: 'フロント変速ケーブル交換', price: 5900, with: 2900 }, { label: 'リヤ外装変速ワイヤー交換', price: 5900, with: 2900 } ] },
        { code: '05-2', name: '内装変速ワイヤー交換', lines: [
          { label: '内装3段用変速ワイヤー交換', price: 7400, with: 4400 }, { label: '11／8／7／5スピード用ワイヤー交換', price: 6900, with: 3900 } ] }
      ]
    },
    {
      id: 'g06', code: '06', title: 'チェーン関連', target: '各種自転車 向け', time: '10〜20分',
      items: [
        { code: '06-1', name: 'シティサイクル・小径車 向け', lines: [
          { label: 'シングルギヤ用チェーン交換', size: 'ギヤ無し・内装3速用自転車向け', price: 7600, with: 4600 },
          { label: '変速ギア用チェーン交換', size: '6・7・8速ギア向け（9速以上はお問い合わせください）', price: 7900, with: 4900 } ] },
        { code: '06-2', name: 'アシスト 向け', lines: [
          { label: 'シングルギヤ用チェーン交換', size: 'ギヤ無し・内装3速用自転車向け', price: 8600, with: 5600 },
          { label: '変速ギア用チェーン交換', size: '6・7・8速ギア向け（9速以上はお問い合わせください）', price: 8900, with: 5900 } ] },
        { code: '06-3', name: '各種自転車 向け', lines: [ { label: 'チェーン調整', price: '6,900円〜', with: '3,900円〜' } ] }
      ]
    },
    {
      id: 'g07', code: '07', title: 'カギ関連', target: '各種自転車 向け', time: '10〜30分',
      items: [
        { code: '07-1', name: '自転車用カギ壊し', lines: [
          { label: '前輪・後輪用カギ壊し・ワイヤー錠切断', price: '5,900円〜' }, { label: 'スチールリンク錠・チェーン錠切断', price: '9,200円〜' } ] },
        { code: '07-2', name: '既存鍵壊し＋新規カギ取付', lines: [
          { label: 'シリンダー前輪錠壊し＋新規取付', size: 'シリンダー前輪錠', price: 6900 },
          { label: '後輪用リング錠壊し＋新規取付', size: 'カギ式または暗証番号式', price: 7500 },
          { label: '後輪用Vブレーキ用カギ壊し＋新規取付', size: 'カギ式またはボタン式【Vブレーキ用】', price: 7900 },
          { label: '電動アシスト用 鍵壊し＋新規取付', size: 'パナソニック・ブリヂストン・ヤマハのみ対応', price: '別途お見積り' } ] }
      ]
    },
    {
      id: 'g08', code: '08', title: 'その他各種作業', target: '各種自転車 向け', time: null, timeNote: '内容・台数により異なります',
      items: [
        { code: '08-0', name: 'その他各種作業', lines: [
          { label: '自転車メンテナンス', size: '自転車の種類・台数による', price: '2,200円〜' },
          { label: '自転車各種チェック', size: '自転車の種類・台数による', price: '1,100円〜' },
          { label: '自転車組立て', size: '通信販売、オークション等で購入した自転車 etc', price: '5,500円〜9,900円' },
          { label: 'TSマーク（緑・赤）', size: '自転車の台数・種類による', price: '別途お見積り' },
          { label: '事故自転車修理', size: '自転車の種類・損害状況による', price: '別途お見積り' },
          { label: '自転車廃棄', size: '自転車の種類・台数による', price: '別途ご相談' },
          { label: 'コンポーネント関連の交換・取付け', size: '自転車の種類・損害状況による', price: '別途お見積り' },
          { label: 'スタンド交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'ホイール交換・修理', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'チャイルドシート取付け・外し', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'カゴ交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'サドル交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'ライト交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'ベル交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'フェンダー交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: 'キャリア交換・取付け', size: '自転車の仕様による', price: '別途お見積り' },
          { label: '上記以外の自転車関連の修理・部品交換', size: 'リスト以外の修理のご依頼もお問い合わせください', price: 'お問い合わせ' } ] }
      ]
    }
  ]
};

/* 車いす出張修理 料金（出張費・税込み） Source: bfserv.co.jp/area_prices/wheelchair/ */
window.BF_WC_PRICES = {
  updated: '2026-07',
  groups: [
    { id: 'wA', code: 'A', title: 'パンク修理', cols: ['内容', '料金'], rows: [
      ['タイヤ片側 1本', 5900], ['タイヤ両方 2本', 7900], ['パンク2ヶ所目以降（1ヶ所につき）', '+300円'],
      ['スーパーバルブ交換（左右分・英式用）', 600], ['米式変換バルブ交換（左右分・英式→米式）', 900] ] },
    { id: 'wB', code: 'B', title: 'チューブ交換', cols: ['内容', '料金'], rows: [
      ['片側 1本（英式バルブ）', 6800], ['2本／1台分（英式バルブ）', 11800], ['片側 1本（米式バルブ）', 7400], ['2本／1台分（米式バルブ）', 12800], ['ノーパンクチューブ交換 2本分', 22800] ] },
    { id: 'wC', code: 'C', title: 'タイヤ・チューブ交換（1台分）', cols: ['内容', '料金'], rows: [
      ['12〜24インチ × 1-3/8、14・16インチ × 1.75（英式）', 14800], ['同（米式）', 15800],
      ['IRC エクセレーサー 25-501／520／540／559（英式）', 19800], ['同（米式）', 20800],
      ['タイヤ・ノーパンクチューブ交換（対応サイズは上記と同じ）', 26800],
      ['ノーパンクタイヤ交換（メーカー指定サイズ・ハイポリマー／ソリッドタイヤ等）', '別途お見積り'] ] },
    { id: 'wD', code: 'D', title: '各種部品交換', time: 'メーカー・仕様の確認が必要', cols: ['内容', '料金'], rows: [
      ['ブレーキ関連（ワイヤー・ハンドブレーキ・バンド／サーボブレーキ・レバー）', '別途お見積り'], ['ワイヤー・ダンパー類（ティルト式・リクライニング式・各種ダンパー）', '別途お見積り'],
      ['足まわり（フットサポート・フットプレート・キャスター）', '別途お見積り'], ['車輪・握り部（ホイール・ハンドリム・アームレスト・ハンドグリップ）', '別途お見積り'] ] },
    { id: 'wE', code: 'E', title: 'メンテナンス', cols: ['内容', '料金'], rows: [ ['車いすメンテナンス', '2,200円〜8,800円'] ] }
  ]
};

/* renderer */
(() => {
  const yen = v => typeof v === 'number' ? `<span class="yen">${v.toLocaleString()}<small>円</small></span>` : (/^[\d,]+円$/.test(String(v)) ? `<span class="yen">${String(v).replace('円', '')}<small>円</small></span>` : (/^[\d,]+円〜$/.test(String(v)) ? `<span class="yen">${String(v).replace('円〜', '')}<small>円〜</small></span>` : `<span class="yen yen--text">${v}</span>`));
  const num = v => typeof v === 'number' ? v : (/^([\d,]+)円/.test(String(v)) ? +String(v).match(/^([\d,]+)/)[1].replace(/,/g, '') : Infinity);
  const ICON_T = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 9v4l2.5 2M9.5 2.5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  const ICON_B = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18.5" cy="16" r="3.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5.5 16 9 9h7l2.5 7M9 9l3 7h-1M15 6h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const ICON_P = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.5v5M12 15.5v5M3.5 12h5M15.5 12h5" stroke="currentColor" stroke-width="1.8"/></svg>';

  /* long compound labels (…ローラーブレーキ交換) may wrap before the action word instead of leaving one character alone */
  const wb = t => String(t).replace(/([\u30A0-\u30FF\u4E00-\u9FFF】）])(交換|調整|切断|壊し|新規取付|取付け|取付|修理)/g, '$1<wbr>$2');
  /* bicycle: menu cards in the same structure as the original price pages */
  function renderMenus(data, mount) {
    const minPrice = m => Math.min(...m.items.flatMap(it => it.lines.map(l => num(l.price))));
    const summary = `
      <div class="pm-summary" aria-label="メニュー一覧（作業時間・料金のめやす）">
        ${data.menus.map(m => { const mp = minPrice(m); return `<a class="pm-sum" href="#${m.id}"><span class="code">${m.code}</span><b>${m.title}</b><span class="pm-sum__t">${ICON_T}${m.time ? '作業 ' + m.time : '内容により異なる'}</span><span class="pm-sum__p">${isFinite(mp) ? mp.toLocaleString() + '円〜' : '別途お見積り'}</span></a>`; }).join('')}
      </div>`;
    mount.innerHTML = summary + data.menus.map(m => `
      <section class="price-group pm" id="${m.id}" data-title="${m.title}">
        <header class="pm__head">
          <span class="pm__code">修理料金メニュー：<b>${m.code}</b></span>
          <h3>${m.title}<small>${m.target}</small></h3>
          <ul class="pm__badges">
            <li class="pm__badge pm__badge--time${m.time ? '' : ' pm__badge--note'}">${ICON_T}<span>作業時間</span><b>${m.time || m.timeNote}</b></li>
            <li class="pm__badge">出張費・消費税込み</li>
            <li class="pm__badge">自転車が複数台ある場合はご相談ください</li>
          </ul>
        </header>
        <div class="pm__items${m.items.length === 1 ? ' pm__items--one' : ''}">
          ${m.items.map(it => `
          <article class="pcard">
            <h4 class="pcard__head"><span class="pcard__code">${it.code}</span>${it.name.replace(/ (用|向け)$/, "\u00a0$1")}${it.tag ? `<em class="pcard__tag">${it.tag}</em>` : ''}</h4>
            <ul class="pcard__lines">
              ${it.lines.map(l => `
              <li class="pline${String(l.price).length >= 9 ? ' pline--stack' : ''}">
                <div class="pline__l"><b>${wb(l.label)}</b>${l.size ? `<span class="pline__size">${/インチ|×/.test(l.size) ? 'サイズ：' : ''}${l.size}</span>` : ''}${l.sub ? `<span class="pline__sub">${l.sub}</span>` : ''}</div>
                <div class="pline__r">${l.valve ? `<span class="pline__valve">${l.valve}</span>` : ''}${yen(l.price)}</div>
                ${l.with != null ? `<span class="pline__with">他の修理と同時：<b>${typeof l.with === 'number' ? l.with.toLocaleString() + '円' : l.with}</b></span>` : ''}
              </li>`).join('')}
            </ul>
            ${it.bikes || it.parts ? (() => { const cid = it.code.replace(/\W/g, ''); const tabs = [it.bikes && ['b', '対応自転車', ICON_B, it.bikes], it.parts && ['p', '交換部品', ICON_P, it.parts]].filter(Boolean); return `
            <div class="ptabs">
              <div class="ptabs__bar">${tabs.map(([k, label, ic]) => `<button class="ptab" type="button" data-key="${k}" aria-expanded="false" aria-controls="pp-${cid}-${k}">${ic}<span>${label}</span><i aria-hidden="true"></i></button>`).join('')}</div>
              ${tabs.map(([k, label, ic, list]) => `<div class="ptabs__panel" id="pp-${cid}-${k}" data-key="${k}" hidden><p>${list.map(x => `<span>${x}</span>`).join('')}</p></div>`).join('')}
            </div>`; })() : ''}
          </article>`).join('')}
        </div>
        ${m.notes ? `<ul class="price-notes">${m.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
      </section>`).join('');
  }

  /* wheelchair etc.: simple tables */
  function renderTables(data, mount) {
    mount.innerHTML = data.groups.map(g => `
      <section class="price-group" id="${g.id}" data-title="${g.title}">
        <div class="price-group__head"><span class="code">${g.code}</span><h3>${g.title}</h3>${g.time ? `<span class="time">${g.time}</span>` : ''}</div>
        <div class="price-table-wrap"><table class="price-table">
          <thead><tr>${g.cols.map(c => `<th>${c}</th>`).join('')}</tr></thead>
          <tbody>${g.rows.map(r => `<tr>${r.map((c, i) => `<td>${i === 0 ? c : yen(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
        ${g.notes ? `<ul class="price-notes">${g.notes.map(n => `<li>${n}</li>`).join('')}</ul>` : ''}
      </section>`).join('');
  }

  const m1 = document.querySelector('[data-prices="bicycle"]'); if (m1) renderMenus(window.BF_PRICES, m1);
  const m2 = document.querySelector('[data-prices="wheelchair"]'); if (m2) renderTables(window.BF_WC_PRICES, m2);
  if (window.BF_labelTables) window.BF_labelTables();
  if (window.BF_phrase) window.BF_phrase(m1 || m2);
  const nav = document.querySelector('[data-price-nav]');
  if (nav && m1) nav.innerHTML = window.BF_PRICES.menus.map(m => `<a class="chip" href="#${m.id}">${m.code} ${m.title}</a>`).join('');

  /* compatible bikes / replacement parts: each white bar opens its list (one at a time per item; click again to close).
     Wide screens start with the first bar open, phones start closed to keep the page short. */
  if (m1) {
    const phone = window.matchMedia('(max-width: 560px)');
    const cardsWithInfo = () => [...m1.querySelectorAll('.pcard')].filter(c => c.querySelector('.ptab'));
    const select = (card, key) => { card.querySelectorAll('.ptab').forEach(t => { const on = !!key && t.dataset.key === key; t.setAttribute('aria-expanded', String(on)); const pn = document.getElementById(t.getAttribute('aria-controls')); if (pn) pn.hidden = !on; }); };
    const opened = card => { const t = card.querySelector('.ptab[aria-expanded="true"]'); return t ? t.dataset.key : null; };
    const first = card => card.querySelector('.ptab').dataset.key;
    const reset = card => select(card, phone.matches ? null : first(card));
    const all = document.querySelector('[data-price-openall]');
    const sync = () => { if (!all) return; const open = cardsWithInfo().every(opened); all.setAttribute('aria-pressed', String(open)); all.querySelector('span').textContent = open ? '対応自転車・交換部品をすべて閉じる' : '対応自転車・交換部品をすべて開く'; };
    m1.addEventListener('click', e => { const bt = e.target.closest('.ptab'); if (!bt) return; const c = bt.closest('.pcard'); delete c.dataset.autoOpen; select(c, bt.getAttribute('aria-expanded') === 'true' ? null : bt.dataset.key); sync(); });
    if (all) all.addEventListener('click', () => { const open = all.getAttribute('aria-pressed') !== 'true'; cardsWithInfo().forEach(c => select(c, open ? (opened(c) || first(c)) : null)); sync(); });
    cardsWithInfo().forEach(reset); sync();
    const onMode = () => { cardsWithInfo().forEach(reset); sync(); }; phone.addEventListener ? phone.addEventListener('change', onMode) : phone.addListener(onMode);
    window.BF_priceInfo = { select, reset, sync };
  }

  if (m1 && nav) {
    /* arriving with #g05: the list is drawn by this script and the header + chip row are sticky, so place it ourselves */
    const t = /^#g\d\d$/.test(location.hash) ? m1.querySelector(location.hash) : null;
    if (t && window.BF_scrollToEl) {
      let moved = false; ['wheel', 'touchstart', 'keydown', 'pointerdown'].forEach(ev => window.addEventListener(ev, () => { moved = true; }, { passive: true, once: true }));
      const place = () => { if (!moved) window.BF_scrollToEl(t, true); };
      place(); window.addEventListener('load', () => { place(); setTimeout(place, 250); }); if (document.fonts) document.fonts.ready.then(place);
    }
    /* mark the menu being read and keep its chip in view */
    const chips = [...nav.children], menus = [...m1.querySelectorAll('.pm')]; let cur = null, wait = false;
    const spy = () => { wait = false; if (!m1.getClientRects().length) return; const line = nav.getBoundingClientRect().bottom + 60; let on = null; menus.forEach(x => { if (x.getClientRects().length && x.getBoundingClientRect().top <= line) on = x.id; });
      if (on === cur) return; cur = on; chips.forEach(c => { const y = c.getAttribute('href') === '#' + on; c.classList.toggle('is-active', y); if (y) { c.setAttribute('aria-current', 'true'); nav.scrollTo({ left: c.offsetLeft - (nav.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' }); } else c.removeAttribute('aria-current'); }); };
    window.addEventListener('scroll', () => { if (!wait) { wait = true; requestAnimationFrame(spy); } }, { passive: true }); spy();
  }

  /* search: hides price lines / cards / menus that do not match (labels, sizes, bikes and parts are all searchable) */
  const q = document.querySelector('[data-price-search]');
  if (q && m1) {
    const empty = document.querySelector('.price-empty'); const sum = m1.querySelector('.pm-summary');
    q.addEventListener('input', () => {
      const s = q.value.trim().toLowerCase(); let any = false;
      if (sum) sum.style.display = s ? 'none' : '';
      m1.querySelectorAll('.pm').forEach(g => {
        const gHit = !s || g.dataset.title.toLowerCase().includes(s); let hit = 0;
        g.querySelectorAll('.pcard').forEach(card => {
          /* a hit inside the bikes / parts lists opens that list; it goes back to its normal state when the search is cleared */
          const hitPanel = s ? [...card.querySelectorAll('.ptabs__panel')].find(pn => pn.textContent.toLowerCase().includes(s)) : null; const infoHit = !!hitPanel;
          if (window.BF_priceInfo && card.querySelector('.ptab')) { if (infoHit) { card.dataset.autoOpen = '1'; window.BF_priceInfo.select(card, hitPanel.dataset.key); } else if (card.dataset.autoOpen) { delete card.dataset.autoOpen; window.BF_priceInfo.reset(card); } }
          const cardHit = gHit || card.querySelector('.pcard__head').textContent.toLowerCase().includes(s) || infoHit;
          let lines = 0;
          card.querySelectorAll('.pline').forEach(l => { const ok = cardHit || l.textContent.toLowerCase().includes(s); l.classList.toggle('is-hidden', !ok); if (ok) lines++; });
          card.classList.toggle('is-hidden', lines === 0); if (lines) hit++;
        });
        g.classList.toggle('is-hidden', hit === 0); if (hit) any = true;
      });
      if (empty) empty.style.display = any ? 'none' : 'block';
      if (window.BF_priceInfo) window.BF_priceInfo.sync();
    });
  }
})();
