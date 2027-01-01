import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { points, elo } from '../site/chart.js';

const allowed = ['index.html', 'app.js', 'chart.js', 'style.css', 'seal.svg', 'horizon.svg'];
test('only interface assets tracked in site', () => {
  assert.deepEqual(
    readdirSync('site')
      .filter((f) => f !== 'stats.json')
      .sort(),
    allowed.sort(),
  );
});

function keys(value, fields) {
  assert.deepEqual(Object.keys(value).sort(), fields.split(' ').sort());
}
function heroes(table) {
  for (const hero of table) keys(hero, 'name games wins points place record share');
}
const roster = ['Vega', 'Orion', 'Mira', 'Altair'];
const fixture = (name) => JSON.parse(readFileSync('tests/fixtures/' + name + '.json', 'utf8'));
const examples = {
  demo: [1, 20, '1076,94'],
  guest: [1, 20, '1077,61'],
  next: [2, 21, '1073,91'],
  replay: [3, 21, '1057,10'],
  removed: [4, 20, '1058,97'],
};
for (const [name, [version, count, rating]] of Object.entries(examples)) {
  const d = fixture(name);
  test(name + ' · public field allowlist and fictional participants', () => {
    keys(d, 'schema version games players heroes demo');
    assert.equal(d.demo, name === 'demo' ? 'regular' : name);
    assert.equal(d.version, version);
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
    assert.equal(elo(d.players[0].elo), rating);
    assert.equal(
      d.heroes.reduce((n, h) => n + h.games, 0),
      d.players.reduce((n, p) => n + p.games, 0),
    );
    assert.equal(d.games.length, count);
    assert.equal(d.games[19].rows[0].resources[2], 0);
    assert.ok(d.games.some((g) => g.rows.some((r) => r.resources.includes(null))));
  });
}
test('adding #21, correcting #19 and removing #21 preserve the earlier journal', () => {
  const next = fixture('next').games,
    replay = fixture('replay').games;
  assert.deepEqual(next.slice(0, 20), fixture('demo').games);
  assert.deepEqual(next.slice(0, 18), replay.slice(0, 18));
  assert.notEqual(next[18].rows[0].name, replay[18].rows[0].name);
  for (const i of [19, 20]) {
    assert.equal(next[i].rows[0].name, replay[i].rows[0].name);
    assert.notEqual(next[i].rows[0].elo, replay[i].rows[0].elo);
  }
  assert.deepEqual(replay.slice(0, 20), fixture('removed').games);
});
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

import { validate } from '../scripts/validate.mjs';
test('publish only the checked read-only projection', () => {
  for (const name of Object.keys(examples)) {
    const d = fixture(name);
    assert.throws(() => validate(d));
    delete d.demo;
    validate(d);
    for (const obj of [d, d.games[0], d.games[0].rows[0], d.players[0], d.players[0].heroes[0]]) {
      obj.author = 123;
      assert.throws(() => validate(d));
      delete obj.author;
    }
    d.players[0].elo += 0.1;
    assert.throws(() => validate(d));
  }
});
