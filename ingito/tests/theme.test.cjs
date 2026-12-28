const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright-core');

test('theme is reachable from the pack chooser and map, and survives offline reload', async t => {
  const server = spawn('python', ['-u', '-m', 'http.server', '0', '--bind', '127.0.0.1'], {
    cwd: path.resolve(__dirname, '../..'), stdio: ['ignore', 'pipe', 'ignore']
  });
  t.after(() => server.kill());
  const [line] = await once(server.stdout, 'data');
  const port = String(line).match(/port (\d+)/)[1];
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || 'msedge' });
  t.after(() => browser.close());
  for (const app of ['ingito', 'preview']) {
    await t.test(app, async t => {
      const context = await browser.newContext({ colorScheme: 'dark', locale: 'en', viewport: { width: 320, height: 720 } });
      t.after(() => context.close());
      const page = await context.newPage();
      await page.goto(`http://127.0.0.1:${port}/${app}/app/`);
      const toggle = page.getByRole('button', { name: 'Dark mode', exact: true });
      const download = page.locator('#gate-card [data-pack]').first();
      await download.waitFor();
      assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
      const gateColor = () => page.locator('#gate').evaluate(e => getComputedStyle(e).backgroundColor);
      const dark = await gateColor();
      await toggle.focus();
      await toggle.press('Space');
      assert.notEqual(await gateColor(), dark);
      await page.getByRole('button', { name: 'বাংলা', exact: true }).click();
      const bangla = page.getByRole('button', { name: 'অন্ধকার মোড', exact: true });
      assert.equal(await bangla.getAttribute('aria-pressed'), 'false');
      await download.click();
      await page.locator('#gate').waitFor({ state: 'hidden' });
      await page.waitForFunction(() => navigator.serviceWorker.controller && state.source.key === 'device');
      assert.ok(await bangla.isVisible());
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await context.setOffline(true);
      await page.reload();
      await page.locator('#gate').waitFor({ state: 'hidden' });
      assert.equal(await bangla.getAttribute('aria-pressed'), 'false');
      await bangla.click();
      assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    });
  }
});
