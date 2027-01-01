// End-to-end tests only read the static demo. Telegram and delayed responses are simulated.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.argv[2] || 'http://127.0.0.1:4182/';
const file = (name) => {
  const d = JSON.parse(fs.readFileSync('tests/fixtures/' + name + '.json', 'utf8'));
  delete d.demo;
  return d;
};
const errors = [];
async function layout(page, label) {
  const size = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  assert.ok(size[0] <= size[1], label + ' overflow ' + size);
}
async function run(browser, engine) {
  const page = await browser.newPage();
  page.setDefaultTimeout(9500);
  page.on('pageerror', (e) => errors.push(String(e)));
  const at = (s) => page.locator(s);
  const click = async (selector) => at(selector).first().click();
  const wait = async (selector) => at(selector).first().waitFor();
  const text = async (selector) => (await at(selector).first().textContent()).trim();
  const shot = async (label) => {
    if (process.env.QA_DIR)
      await page.screenshot({
        path: process.env.QA_DIR + '/' + engine + '-' + label + '.png',
        fullPage: true,
      });
  };
  let mode = 'demo';
  let tries = 0,
    offline = false;
  await page.route(/stats\.json(\?|$)/, (r) => {
    if (offline) return r.fulfill({ status: 503, body: 'offline' });
    if (mode === 'waiting') return r.fulfill({ json: file(++tries === 1 ? 'demo' : 'next') });
    return r.fulfill({ json: file(mode) });
  });
  for (const width of [320, 390, 844, 1280]) {
    mode = 'demo';
    const height = width === 844 ? 390 : width === 1280 ? 975 : 844;
    await page.setViewportSize({ width, height });
    await page.goto(base);
    await wait('.graph polyline');
    assert.equal(await at('.standing').count(), 4);
    assert.equal(await text('.standing strong'), '1076,94');
    assert.equal(await at('.graph polyline').count(), 4);
    await layout(page, 'rating');
    await shot('rating-' + width);
    await click('[data-action="in"]');
    await wait('.pan:not([hidden])');
    const range = at('.pan');
    await range.focus();
    await page.keyboard.press('End');
    assert.equal(await range.inputValue(), '8');
    await click('[data-player="0"]');
    assert.equal(await at('[data-player="0"]').getAttribute('aria-pressed'), 'true');
    await at('.graph').focus();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await at('.point a').getAttribute('href'), '#game/20');
    await layout(page, 'zoom');
    await page.keyboard.press('Escape');
    assert.equal(await range.isVisible(), false);
    await at('.graph').click({ position: { x: 120, y: 80 } });
    await wait('.point a');
    await click('.point a');
    await wait('.result');
    await click('#back');
    await wait('.standing');
    await click('.standing');
    await wait('.metric');
    assert.equal(await text('h1'), 'Vega');
    assert.equal(await at('.historyRow').count(), 18);
    await layout(page, 'profile');
    await shot('profile-' + width);
    await click('nav a[href="#heroes"]');
    await wait('#heroPlayer');
    assert.equal(await at('.hero').count(), file('demo').heroes.length);
    await at('#heroPlayer').selectOption({ label: 'Vega' });
    assert.equal(await at('.hero').count(), file('demo').players[0].heroes.length);
    await at('#order').selectOption('wins');
    await click('.hero summary');
    await wait('.hero[open] .metric');
    await layout(page, 'heroes');
    await shot('heroes-' + width);
    await click('nav a[href="#games"]');
    await wait('#size');
    await at('#size').selectOption('3');
    assert.equal(await at('.historyRow').count(), 3);
    await at('#size').selectOption('');
    await at('#player').selectOption({ label: 'Mira' });
    assert.equal(await at('.historyRow').count(), 19);
    await at('#player').selectOption('');
    assert.equal(await at('.historyRow').count(), 20);
    await layout(page, 'games');
    await shot('games-' + width);
    await click('.historyRow');
    await wait('.result');
    assert.equal(await text('h1'), 'Mira');
    assert.ok((await text('.elo')).includes('982,46'));
    mode = 'guest';
    await page.reload();
    await wait('.result');
    await page.waitForFunction(() =>
      document.querySelector('.result:nth-of-type(4)')?.textContent.includes('гость'),
    );
    const guestRow = await at('.result').nth(2).innerText();
    assert.ok(guestRow.includes('гость') && guestRow.includes('1000,00') && !guestRow.includes('→'));
    assert.equal(await at('.result a').count(), 3);
    assert.ok((await text('.elo')).includes('983,72'));
    assert.equal(await at('.measure').count(), 8);
    assert.equal(await at('.measure').first().locator('b').last().textContent(), '0');
    await layout(page, 'guest');
    await shot('game-' + width);
    await click('#back');
    await wait('.historyRow');
    assert.equal(await at('#sample').count(), 0);
    console.log(engine, width, 'OK');
  }
  mode = 'demo';
  await page.goto(base);
  await wait('.standing');
  for (const g of file('demo').games) {
    await page.evaluate((id) => {
      location.hash = 'game/' + id;
    }, g.id);
    await page.waitForFunction(
      (id) => document.querySelector('.eyebrow')?.textContent.startsWith('Партия №' + id + ' ·'),
      g.id,
    );
    const actual = await at('.result .elo').allTextContents();
    const elo = (n) => n.toFixed(2).replace('.', ',');
    assert.deepEqual(
      actual,
      g.rows.map(
        (r) =>
          elo(r.eloBefore) +
          ' → ' +
          elo(r.elo) +
          ' (' +
          (r.delta > 0 ? '+' : '−') +
          elo(Math.abs(r.delta)) +
          ')',
      ),
    );
  }
  const launch = async (value) => page.goto(base + '?tgWebAppStartParam=' + value);
  await page.setViewportSize({ width: 390, height: 844 });
  await launch('rating_v1');
  await wait('.standing');
  const checkCard = async (mode) => {
    await wait('.result');
    const game = file(mode).games.at(-1);
    assert.equal(await text('h1'), game.rows[0].name);
    const values = await at('.result .elo').allTextContents();
    const elo = (n) => n.toFixed(2).replace('.', ',');
    assert.deepEqual(
      values,
      game.rows.map(
        (r) =>
          elo(r.eloBefore) +
          ' → ' +
          elo(r.elo) +
          ' (' +
          (r.delta > 0 ? '+' : '−') +
          elo(Math.abs(r.delta)) +
          ')',
      ),
    );
    await layout(page, mode);
  };
  mode = 'waiting';
  await launch('game_21_v2');
  await wait('.notice h2');
  assert.match(await text('.notice'), /№21 записана/);
  await shot('waiting');
  await checkCard('next');
  await shot('next');
  assert.equal(tries, 2);
  mode = 'next';
  const requests = [];
  const remember = (r) => {
    if (r.url().includes('.json')) requests.push(new URL(r.url()).pathname.split('/').pop());
  };
  page.on('request', remember);
  await page.reload();
  await checkCard('next');
  await launch('rating_v2');
  await wait('.standing');
  assert.equal(await text('.standing strong'), '1073,91');
  page.off('request', remember);
  assert.deepEqual(requests, ['stats.json', 'stats.json']);
  mode = 'replay';
  await launch('game_21_v3');
  await checkCard('replay');
  await launch('rating_v3');
  await wait('.standing');
  assert.equal(await text('.standing strong'), '1057,10');
  mode = 'removed';
  await launch('game_21_v4');
  await wait('#browse');
  assert.match(await text('.notice'), /№21 недоступна/);
  assert.equal(await at('#retry').count(), 0);
  await shot('removed');
  await click('#browse');
  await wait('.historyRow');
  assert.equal(await at('.historyRow').count(), 20);
  assert.equal(await at('.historyRow').first().getAttribute('href'), '#game/20');
  await launch('rating_v4');
  await wait('.standing');
  assert.equal(await text('.standing strong'), '1058,97');
  await launch('rating_v5');
  await wait('.notice h2');
  assert.match(await text('.notice'), /Обновляем рейтинг/);
  await click('#browse');
  await wait('.warning');
  assert.equal(await at('.historyRow').count(), 20);
  mode = 'guest';
  await launch('game_20_v1');
  await wait('.result');
  assert.match(await at('.result').nth(2).innerText(), /гость/);
  mode = 'demo';
  await page.goto(base + '?tgWebAppStartParam=game_999_v1');
  await wait('#browse');
  assert.match(await text('.notice'), /недоступна/);
  await click('#browse');
  await wait('.historyRow');
  await page.goto(base + '#game/1');
  await wait('.measure');
  assert.equal(await text('.measure b'), '—');
  offline = true;
  await launch('game_20_v1');
  await wait('#retry');
  assert.match(await text('.notice'), /не загрузилась/);
  offline = false;
  await click('#retry');
  await wait('.result');
  await page.route('https://telegram.org/**', (r) => r.fulfill({ body: '' }));
  await page.setViewportSize({ width: 1280, height: 800 });
  mode = 'replay';
  await page.goto(base + '#tgWebAppData=' + encodeURIComponent('start_param=game_21_v3'));
  await checkCard('replay');
  mode = 'demo';
  await launch('rating_v1');
  await wait('.standing');
  assert.equal(await text('.standing strong'), '1076,94');
  await page.addInitScript(() => {
    window.Telegram = {
      WebApp: {
        platform: 'test',
        initDataUnsafe: { start_param: 'game_20_v1' },
        isVersionAtLeast: () => true,
        expand() {},
        ready() {
          window.ready = true;
        },
        setHeaderColor() {},
        setBackgroundColor() {},
        BackButton: {
          onClick(cb) {
            window.goBack = cb;
          },
          show() {
            window.shown = true;
          },
          hide() {
            window.shown = false;
          },
        },
      },
    };
  });
  // Follow the Telegram arrow all the way to the close control. Checking only
  // the first step misses a loop between the launch URL and the games list.
  const nativeBack = async () => {
    assert.ok(await page.evaluate(() => window.ready && window.shown));
    await page.evaluate(() => window.goBack());
  };
  const expectRoot = async () => {
    await wait('.standing');
    assert.equal(await page.evaluate(() => window.shown), false);
  };
  mode = 'removed';
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [param, selector] of [
      ['game_20_v1', '.result'],
      ['game_21_v4', '#browse'],
    ]) {
      await launch(param);
      await wait(selector);
      const length = await page.evaluate(() => history.length);
      await nativeBack();
      await wait('.historyRow');
      await nativeBack();
      await expectRoot();
      assert.equal(await page.evaluate(() => history.length), length);
    }
    mode = 'removed';
    await launch('game_21_v4');
    await wait('#browse');
    await click('#browse');
    await wait('.historyRow');
    await nativeBack();
    await expectRoot();
    // The in-page button and the native arrow must share the same history.
    await page.goto(base + '#tgWebAppVersion=9.0');
    await wait('.result');
    await click('#back');
    await wait('.historyRow');
    await click('.historyRow');
    await wait('.result');
    await nativeBack();
    await wait('.historyRow');
    await nativeBack();
    await expectRoot();
    await click('.standing');
    await wait('.metric');
    await click('.historyRow');
    await wait('.result');
    await nativeBack();
    await wait('.metric');
    assert.equal(await text('h1'), 'Vega');
    await nativeBack();
    await expectRoot();
  }
  await page.close();
}
(async () => {
  for (const [name, engine] of Object.entries({ chromium, webkit })) {
    const browser = await engine.launch({
      executablePath: process.env[name.toUpperCase() + '_PATH'] || undefined,
    });
    try {
      await run(browser, name);
    } finally {
      await browser.close();
    }
  }
  assert.deepEqual(errors, []);
  console.log('Navigation, filters, charts, deep links, waiting and error states OK.');
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
