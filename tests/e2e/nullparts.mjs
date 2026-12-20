// Guard against a stray "null" on a page: Element.append / replaceChildren / after / ... write a null or undefined
// part as the TEXT "null" / "undefined" (unlike h(), which skips them). This init script records every such call,
// so a test can visit pages and require none. Install with context.addInitScript(NULL_PARTS) before the pages open.
export const NULL_PARTS = () => {
  window.__nullParts = [];
  for (const proto of [Element.prototype, DocumentFragment.prototype, CharacterData.prototype]) {
    for (const m of ['append', 'prepend', 'replaceChildren', 'after', 'before', 'replaceWith']) {
      const orig = proto[m]; if (typeof orig !== 'function' || orig.__guarded) continue;
      const wrapped = function (...a) {
        if (a.some(x => x === null || x === undefined)) window.__nullParts.push(`${m}() on ${location.pathname}: ${(new Error().stack.split('\n')[2] || '').trim()}`);
        return orig.apply(this, a);
      };
      wrapped.__guarded = true; proto[m] = wrapped;
    }
  }
};
// the null parts seen on the current page, and any "null" / "undefined" / "NaN" words in its text
export async function nullProblems(page) {
  const parts = await page.evaluate(() => window.__nullParts || []);
  const text = await page.locator('body').innerText().catch(() => '');
  const word = text.match(/.{0,25}\b(null|undefined|NaN|\[object Object\])\b.{0,25}/);
  return [...new Set(parts), ...(word ? [`text: ${JSON.stringify(word[0])}`] : [])];
}
