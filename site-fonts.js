// サイトのフォント定義。url(f) はファイル名を実際の URL（公開版）や data URI（1枚HTML）に変える関数。
// 字を絞ったファイルは build-fonts.py が作る
exports.fontCss = url => {
  const face = (fam, file, w, extra) => `@font-face{font-family:'${fam}';font-style:normal;font-weight:${w};font-display:swap;src:url(${url(file)}) format('woff2');${extra || ''}}`;
  return [
    face('YL DIN', 'yl-din-400.woff2', '300 500'), face('YL DIN', 'yl-din-700.woff2', '600 900'),
    face('YL LOGO', 'raleway-300-logo.woff2', '300'),
    face('YL SYM', 'noto-sym-var.woff2', '300 700', 'unicode-range:U+3B2,U+3B3,U+3C3,U+2015,U+203B,U+2190,U+2192,U+2197,U+2212;'),
    face('YL JP', 'noto-jp-var.woff2', '300 700', 'unicode-range:U+3000-30FF,U+3400-9FFF,U+FF00-FFEF;'),
    // 読み込み前に出る Arial を D-DIN と同じ幅・高さに見せる（差し替わったときに行がずれない）
    `@font-face{font-family:'YL DIN Fallback';src:local('Arial'),local('Helvetica Neue'),local('Liberation Sans');size-adjust:92.7%;ascent-override:89.6%;descent-override:18.2%;line-gap-override:9.3%;}`,
  ].join('\n');
};
