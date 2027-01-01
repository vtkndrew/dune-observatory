const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:4182/';
const format = (n) => n.toFixed(2).replace('.', ',');
async function run(engine) {
  const b = await engine.launch({
    executablePath: process.env[engine.name().toUpperCase() + '_PATH'] || undefined,
  });
  try {
    const page = await b.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    const response = await page.request.get(base + 'stats.json?verify=' + Date.now());
    assert.equal(response.status(), 200);
    const data = await response.json();
    if (process.env.EXPECT_STATS)
      assert.deepEqual(data, JSON.parse(fs.readFileSync(process.env.EXPECT_STATS)));
    const players = data.players.filter((p) => !p.archived);
    const ready = (selector) => page.locator(selector).first().waitFor();
    const open = async (param) => page.goto(base + '?tgWebAppStartParam=' + param + '_v' + data.version);
    for (const width of [320, 390, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      await open('rating');
      await ready('.standing');
      assert.equal(await page.locator('#sample').count(), 0);
      assert.deepEqual(
        (await page.locator('.standing strong').allTextContents()).slice(0, players.length),
        players.map((p) => format(p.elo)),
      );
      assert.deepEqual(
        (await page.locator('.standing b').allTextContents()).slice(0, players.length),
        players.map((p) => p.name),
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      if (process.env.QA_DIR)
        await page.screenshot({
          path: process.env.QA_DIR + '/' + engine.name() + '-live-' + width + '.png',
          fullPage: true,
        });
    }
    await page.click('nav a[href="#games"]');
    await ready('.historyRow');
    assert.deepEqual(
      await page.locator('.historyRow').evaluateAll((rows) => rows.map((r) => r.hash)),
      data.games.map((g) => '#game/' + g.id).reverse(),
    );
    await page.setViewportSize({ width: 390, height: 844 });
    for (const game of data.games) {
      await open('game_' + game.id);
      await ready('.result');
      assert.equal(await page.textContent('h1'), game.rows[0].name + (game.rows[0].guest ? ' · гость' : ''));
      assert.deepEqual(
        await page.locator('.result .elo').allTextContents(),
        game.rows.map((r) =>
          r.guest
            ? '1000,00'
            : format(r.eloBefore) +
              ' → ' +
              format(r.elo) +
              ' (' +
              (format(Math.abs(r.delta)) === '0,00' ? '' : r.delta < 0 ? '−' : '+') +
              format(Math.abs(r.delta)) +
              ')',
        ),
      );
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    assert.deepEqual(errors, []);
    console.log(engine.name(), data.games.length, 'games verified, version', data.version);
  } finally {
    await b.close();
  }
}
(async () => {
  for (const e of [chromium, webkit]) await run(e);
})().catch((e) => {
  console.error(e.message.slice(0, 150));
  process.exit(1);
});
