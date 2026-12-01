// K3 probe (used only by tests/browserci.test.mjs): starts the real test stack (guard -> PostgREST) and Chromium,
// opens a page, then FAILS on purpose. The after() hook must still stop Chromium and PostgREST.
import { test, before, after } from 'node:test';
import { createRequire } from 'node:module';
import { startStack } from './harness.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');

let stack, browser;
before(async () => { stack = await startStack(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); await stack?.stop(); });

test('probe: the stack is up, then the test fails on purpose', async () => {
  const page = await (await browser.newContext()).newPage();
  await page.goto(stack.url + '/');
  throw new Error('intentional failure (K3 clean-up probe)');
});
