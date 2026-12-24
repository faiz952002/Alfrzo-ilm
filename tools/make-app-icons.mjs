// Draws the app icons from the logo of the site (mosque in a green arch over an open book) and writes them to public/icons:
//   node tools/make-app-icons.mjs
// The logo picture of the header is only 154 pixels wide, so it is drawn here again as clean shapes. After a change raise
// the ?v= of the icons in public/index.html, public/manifest.webmanifest, public/offline.html and public/sw.js.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = fileURLToPath(new URL('../public/icons/', import.meta.url));

const DEFS = `<defs><radialGradient id="bg" cx=".5" cy=".42" r=".75"><stop offset="0" stop-color="#1c3f94"/><stop offset=".55" stop-color="#0d2158"/><stop offset="1" stop-color="#050b1c"/></radialGradient><linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe08a"/><stop offset="1" stop-color="#d9930f"/></linearGradient><linearGradient id="gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3fe07c"/><stop offset="1" stop-color="#0c8f45"/></linearGradient><linearGradient id="dm" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#5aa7ff"/><stop offset=".5" stop-color="#1f6bea"/><stop offset="1" stop-color="#0d3fae"/></linearGradient><linearGradient id="wl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff1cc"/><stop offset="1" stop-color="#f0c877"/></linearGradient><linearGradient id="pl" x1="0" y1="0" x2="1" y2=".4"><stop offset="0" stop-color="#ffdf9b"/><stop offset=".6" stop-color="#fff6df"/><stop offset="1" stop-color="#e2b469"/></linearGradient><linearGradient id="pr" x1="1" y1="0" x2="0" y2=".4"><stop offset="0" stop-color="#ffdf9b"/><stop offset=".6" stop-color="#fff6df"/><stop offset="1" stop-color="#e2b469"/></linearGradient><linearGradient id="cv" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7af5"/><stop offset="1" stop-color="#0b3a9e"/></linearGradient></defs>`;
// the arch and the small towers; small: without the towers (browser tab); mono: one colour (the alert badge)
const arch = (mono, small) => {
  const c = x => mono ? '#fff' : x;
  return `${small ? '' : `<g fill="none" stroke="${c('url(#gr)')}" stroke-width="15" stroke-linecap="round"><path d="M121 356V286M391 356V286"/><path d="M83 372V326q0-30 32-32M429 372V326q0-30-32-32"/></g>
<g fill="${c('url(#gr)')}"><path d="M121 214c-4 14-16 22-16 38 0 13 7 22 16 26 9-4 16-13 16-26 0-16-12-24-16-38z"/><path d="M391 214c-4 14-16 22-16 38 0 13 7 22 16 26 9-4 16-13 16-26 0-16-12-24-16-38z"/></g>`}
<path d="M147 366V270c0-56 34-82 66-104 24-17 38-34 43-62 5 28 19 45 43 62 32 22 66 48 66 104v96" fill="none" stroke="${c('url(#gr)')}" stroke-width="${small ? 26 : 19}" stroke-linejoin="round" stroke-linecap="round"/>
<path d="M256 58c-5 16-14 22-14 34a14 14 0 0 0 28 0c0-12-9-18-14-34z" fill="${c('#ffd45e')}"/>`;
};
const MOSQUE_MONO = `<path d="M256 168c4 14 14 20 32 28 34 16 52 42 52 78H172c0-36 18-62 52-78 18-8 28-14 32-28z"/><path fill-rule="evenodd" d="M172 288h168v70l-84 26-84-26zM256 300c-16 8-22 20-22 34v40l22 7 22-7v-40c0-14-6-26-22-34z"/>
<path d="M58 392c74-30 144-22 190 18v44c-46-34-116-42-190-16zM454 392c-74-30-144-22-190 18v44c46-34 116-42 190-16z"/>`;
const mosque = small => `<path d="M174 268h164v112H174z" fill="url(#wl)"/><path d="M174 268h164v14H174z" fill="#e9b65a"/>
<path d="M256 158c4 16 14 22 34 31 36 17 56 44 56 81H166c0-37 20-64 56-81 20-9 30-15 34-31z" fill="url(#dm)"/>
<path d="M196 246c6-20 18-34 36-42" fill="none" stroke="#a9d2ff" stroke-width="9" stroke-linecap="round" opacity=".85"/>
<path d="M256 292c-20 11-28 25-28 42v50h56v-50c0-17-8-31-28-42z" fill="#c9780a"/><path d="M256 306c-12 8-17 17-17 29v50h34v-50c0-12-5-21-17-29z" fill="#5a2f05"/>
${small ? '' : '<g fill="#c9780a"><path d="M200 306c-8 5-11 11-11 18v22h22v-22c0-7-3-13-11-18zM312 306c-8 5-11 11-11 18v22h22v-22c0-7-3-13-11-18z"/></g>'}
<path d="M44 402c80-22 158-14 212 30 54-44 132-52 212-30l-6 40c-72-16-138-8-186 26h-40c-48-34-114-42-186-26z" fill="url(#cv)"/>
<path d="M64 388c74-30 146-22 192 22v36c-50-36-118-42-198-22z" fill="url(#pl)"/><path d="M448 388c-74-30-146-22-192 22v36c50-36 118-42 198-22z" fill="url(#pr)"/>
<path d="M256 410v36" stroke="#a8742a" stroke-width="6" stroke-linecap="round"/>
${small ? '' : '<g fill="none" stroke="#d0a055" stroke-width="4" stroke-linecap="round" opacity=".8"><path d="M88 402c58-18 108-14 146 12M424 402c-58-18-108-14-146 12"/></g>'}`;

function svg(kind) {
  if (kind === 'badge') return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><g fill="#fff" transform="translate(-20 -20) scale(1.08)">${arch(true, true)}${MOSQUE_MONO}</g></svg>`;
  const small = kind === 'tab', round = small || kind === 'any', b = small ? 9 : 6;
  const scale = { any: 0.94, tab: 1, maskable: 0.74, apple: 0.94 }[kind];   // maskable: inside the circle phones may cut
  const frame = round ? `<rect x="${b}" y="${b}" width="${512 - 2 * b}" height="${512 - 2 * b}" rx="${116 - b}" fill="none" stroke="url(#gd)" stroke-width="${2 * b}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${DEFS}<rect width="512" height="512" rx="${round ? 116 : 0}" fill="url(#bg)"/>${frame}<g transform="translate(256 ${small ? 258 : 262}) scale(${scale}) translate(-256 -264)">${arch(false, small)}${mosque(small)}</g></svg>`;
}

fs.writeFileSync(OUT + 'icon.svg', svg('tab').replace(/>\s+</g, '><') + '\n');
const browser = await chromium.launch();
for (const [file, kind, size] of [['icon-192', 'any', 192], ['icon-512', 'any', 512], ['maskable-192', 'maskable', 192], ['maskable-512', 'maskable', 512], ['apple-touch-icon', 'apple', 180], ['badge-96', 'badge', 96]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg(kind)}`);
  await page.screenshot({ path: `${OUT}${file}.png`, omitBackground: true }); await page.close();
}
await browser.close();
