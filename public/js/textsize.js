// Text size chosen by the person (Settings). Saved on this device only. The CSS scales every font size through
// html[data-fs]; no attribute means the default sizes, exactly as before this setting existed.
import { addStrings } from './i18n.js';

export const TEXT_SIZES = ['normal', 'small', 'large', 'xlarge'];
const KEY = 'askdeen.fs';

addStrings({
  'set.fs': 'अक्षरों का आकार', 'set.fs.hint': 'पूरे ऐप के अक्षर इसी आकार में दिखेंगे।',
  'fs.small': 'छोटा', 'fs.normal': 'सामान्य', 'fs.large': 'बड़ा', 'fs.xlarge': 'बहुत बड़ा',
}, {
  'set.fs': 'Text size', 'set.fs.hint': 'The text of the whole app uses this size.',
  'fs.small': 'Small', 'fs.normal': 'Normal', 'fs.large': 'Large', 'fs.xlarge': 'Extra large',
});

export function getTextSize() {
  try { const v = localStorage.getItem(KEY); return TEXT_SIZES.includes(v) ? v : 'normal'; } catch { return 'normal'; }
}
export function applyTextSize(size = getTextSize()) {
  const el = document.documentElement;
  if (size === 'normal') el.removeAttribute('data-fs'); else el.dataset.fs = size;
}
export function setTextSize(size) {
  try { localStorage.setItem(KEY, size); } catch { /* storage blocked: applies for this visit only */ }
  applyTextSize(size);
}
