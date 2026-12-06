// Prints one SQL line per shared contact-info case: "select <i>, contains_contact_info(<text>) = <baseline>;"
// Used by tests/migrations.sh (R2) to check that, after the 010 rollback, every case gives migration 001's answer.
import fs from 'node:fs';
const spec = JSON.parse(fs.readFileSync(new URL('../fixtures/contact_info_cases.json', import.meta.url), 'utf8'));
spec.cases.forEach((c, i) => {
  if (c.text.includes('$c$')) throw new Error('case text contains the quote marker');
  console.log(`select ${i}, public.contains_contact_info($c$${c.text}$c$) = ${c.baseline};`);
});
