import { points } from '../site/chart.js';

function require(condition) {
  if (!condition) throw Error('Invalid public statistics');
}
function fields(obj, names) {
  const keys = names.split(' ');
  require(Object.keys(obj).length === keys.length && keys.every((key) => Object.hasOwn(obj, key)));
}
function scalarFields(obj) {
  for (const v of Object.values(obj))
    require(v === null || ['boolean', 'number', 'string'].includes(typeof v));
}
function heroes(table) {
  for (const hero of table) {
    fields(hero, 'name games wins points place record share');
    scalarFields(hero);
  }
}
function numbers(array, length) {
  require(
    Array.isArray(array) && array.length === length && array.every((v) => v === null || Number.isInteger(v)),
  );
}
export function validate(data) {
  fields(data, 'schema version games players heroes');
  require(data.schema === 1 && Number.isSafeInteger(data.version) && data.version > 0);
  heroes(data.heroes);
  const names = new Set(data.players.map((p) => p.name));
  require(names.size === data.players.length);
  const ids = new Set();
  let day = '',
    order = 0;
  for (const g of data.games) {
    fields(g, 'id day order sets rounds conflict mode rows');
    require(Number.isSafeInteger(g.id) && g.id > 0 && !ids.has(g.id));
    ids.add(g.id);
    require(/^\d{4}-\d{2}-\d{2}$/.test(g.day) && day <= g.day);
    order = day === g.day ? order + 1 : 1;
    day = g.day;
    require(order === g.order && g.sets.every((x) => ['ix', 'immortality'].includes(x)));
    require([null, 'Live', 'Async'].includes(g.mode) && (g.rounds === null || Number.isInteger(g.rounds)));
    require(g.conflict === null || typeof g.conflict === 'string');
    require(g.rows.length >= 2 && g.rows.length <= 4);
    for (const [i, r] of g.rows.entries()) {
      fields(r, 'name guest hero points place eloBefore elo delta resources influence');
      const { resources, influence, ...row } = r;
      scalarFields(row);
      numbers(resources, 3);
      numbers(influence, 4);
      require(
        typeof r.name === 'string' &&
          typeof r.guest === 'boolean' &&
          r.place === i + 1 &&
          Number.isInteger(r.points),
      );
      require(r.guest ? r.elo === 1000 && r.eloBefore === 1000 && r.delta === null : names.has(r.name));
    }
  }
  for (const p of data.players) {
    fields(
      p,
      'name archived elo games wins place points record peak streak gap favorite best color places heroes sizes averages',
    );
    const { heroes: list, sizes, averages, places, ...player } = p;
    scalarFields(player);
    numbers(places, 4);
    heroes(list);
    for (const s of sizes) {
      fields(s, 'size games wins');
      scalarFields(s);
    }
    for (const a of averages) {
      fields(a, 'label average count');
      scalarFields(a);
    }
    const line = points(p, data.games);
    require(line.at(-1) === p.elo && Number.isSafeInteger(p.color));
    let played = 0;
    for (const [i, g] of data.games.entries()) {
      const r = g.rows.find((x) => !x.guest && x.name === p.name);
      if (r) {
        played++;
        require(r.eloBefore === line[i] && Math.abs(r.eloBefore + r.delta - r.elo) < 1e-8);
      }
    }
    require(played === p.games);
  }
}
