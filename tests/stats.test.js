import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { points, elo } from '../site/chart.js';

const allowed = [
  'index.html',
  'app.js',
  'chart.js',
  'style.css',
  'seal.svg',
  'horizon.svg',
  'demo.json',
  'guest.json',
];
test('only demo assets in Pages bundle', () => {
  assert.deepEqual(readdirSync('site').sort(), allowed.sort());
});

function keys(value, fields) {
  assert.deepEqual(Object.keys(value).sort(), fields.split(' ').sort());
}
function heroes(table) {
  for (const hero of table) keys(hero, 'name games wins points place record share');
}
const roster = ['Vega', 'Orion', 'Mira', 'Altair'];
for (const name of ['demo', 'guest']) {
  const d = JSON.parse(readFileSync('site/' + name + '.json', 'utf8'));
  test(name + ' · public field allowlist and fictional participants', () => {
    keys(d, 'schema version games players heroes demo');
    assert.equal(d.demo, name === 'demo' ? 'regular' : 'guest');
    assert.equal(d.schema, 1);
    assert.deepEqual(
      d.players.map((p) => p.name),
      roster,
    );
    heroes(d.heroes);
    for (const p of d.players) {
      keys(
        p,
        'name archived elo games wins place points record peak streak gap favorite best color places heroes sizes averages',
      );
      for (const size of p.sizes) keys(size, 'games size wins');
      for (const avg of p.averages) keys(avg, 'label average count');
      heroes(p.heroes);
    }
    for (const g of d.games) {
      keys(g, 'id day order sets rounds conflict mode rows');
      assert.match(g.day, /^\d{4}-\d{2}-\d{2}$/);
      for (const r of g.rows) {
        keys(r, 'name guest hero points place eloBefore elo delta resources influence');
        if (r.guest) {
          assert.equal(r.name, 'TravellerBeyondTheDunes');
          assert.equal(r.elo, 1000);
          assert.equal(r.delta, null);
        } else assert.ok(roster.includes(r.name));
      }
    }
  });
  test(name + ' · all points match each result and the leaderboard', () => {
    for (const p of d.players) {
      const line = points(p, d.games);
      assert.equal(line.length, d.games.length + 1);
      assert.equal(line[0], 1000);
      assert.equal(line.at(-1), p.elo);
      for (const [i, g] of d.games.entries()) {
        const row = g.rows.find((r) => r.name === p.name && !r.guest);
        if (row) {
          assert.equal(line[i], row.eloBefore);
          assert.equal(line[i + 1], row.elo);
          assert.ok(Math.abs(line[i] + row.delta - line[i + 1]) < 1e-8);
        } else assert.equal(line[i], line[i + 1]);
      }
    }
    assert.equal(elo(d.players[0].elo), name === 'demo' ? '1076,94' : '1077,61');
    assert.equal(
      d.heroes.reduce((n, h) => n + h.games, 0),
      d.players.reduce((n, p) => n + p.games, 0),
    );
    assert.equal(d.games.length, 20);
    assert.equal(d.games.at(-1).rows[0].resources[2], 0);
    assert.ok(d.games.some((g) => g.rows.some((r) => r.resources.includes(null))));
  });
}
test('a later member keeps earlier guest entries outside their curve', () => {
  assert.deepEqual(
    points({ name: 'Visitor' }, [
      { rows: [{ name: 'Visitor', guest: true, elo: 1000 }] },
      { rows: [{ name: 'Visitor', guest: false, elo: 1012 }] },
      { rows: [{ name: 'Visitor', guest: true, elo: 1000 }] },
    ]),
    [1000, 1000, 1012, 1012],
  );
});
