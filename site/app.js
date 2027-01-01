import { plot, ink, points, elo, escape as esc } from './chart.js';

const target = document.querySelector('#app');
const sample = document.querySelector('#sample');
const query = new URLSearchParams(location.search);
// Telegram may provide launch data before its asynchronous SDK has loaded.
// Only the public navigation parameter is used. It conveys no permissions.
const fragment = new URLSearchParams(location.hash.slice(1));
const launch =
  /^(?:(guest|next|replay|removed)_)?(rating|game_(\d{1,14}))(?:_v(\d{1,14}))?(?:_([0-9a-f]{8}))?$/.exec(
    query.get('tgWebAppStartParam') ||
      fragment.get('tgWebAppStartParam') ||
      new URLSearchParams(fragment.get('tgWebAppData') || '').get('start_param') ||
      window.Telegram?.WebApp?.initDataUnsafe?.start_param ||
      '',
  );
let mode = launch?.[1] || (query.get('demo') === 'guest' ? 'guest' : 'regular');
const labels = {
  regular: '4 игрока',
  guest: 'с гостем',
  next: '№21',
  replay: 'пересчёт',
  removed: 'удаление',
};
const special = () => mode !== 'regular' && mode !== 'guest';
const cycle = launch?.[5] || 'default';
let minVersion = Number(launch?.[4] || 0);
const requested = launch?.[3] || query.get('game');
const initial = requested && /^\d{1,14}$/.test(requested) ? 'game/' + Number(requested) : 'rating';
const icons = {
  rating: 'M3 19h18M5 15l5-6 4 3 6-8m-5 0h5v5',
  games: 'M3 5h18v15H3zM7 3v4m10-4v4M3 10h18M7 14h3m4 0h3m-10 3h3',
  heroes: 'M8 20h8M12 17v3M6 4h12v4q0 7-6 9Q6 15 6 8zM6 6H2q0 7 6 7m10-7h4q0 7-6 7',
  next: 'm9 6 6 6-6 6',
  back: 'M20 12H4m7-7-7 7 7 7',
  open: 'M5 19 19 5M6 5h13v13',
  swap: 'M4 8h15l-4-4M20 16H5l4 4',
};
const names = { rating: 'Рейтинг', games: 'Партии', heroes: 'Герои' };
const icon = (key, size = 19) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[key]}"/></svg>`;
const playerUrl = (p) => '#player/' + p.color;
const number = (n) => (n == null ? '—' : Number(n.toFixed(2)).toString().replace('.', ','));
const pct = (n, total) => (total ? number(+((n * 100) / total).toFixed(1)) + '%' : '—');
const signed = (n) =>
  n == null ? '' : (elo(Math.abs(n)) === '0,00' ? '' : n < 0 ? '−' : '+') + elo(Math.abs(n));
const date = (day, year = true) =>
  new Intl.DateTimeFormat('ru-RU', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'long',
    year: year ? 'numeric' : undefined,
  })
    .format(new Date(day))
    .replace(/ г\.$/, '');
const plural = (n, one, two, many) =>
  n + ' ' + ({ one, few: two, many }[new Intl.PluralRules('ru').select(n)] || many);
const plays = (n) => plural(n, 'партия', 'партии', 'партий');
const people = (n) => plural(n, 'игрок', 'игрока', 'игроков');
const metric = (label, value) => `<div class="metric"><span>${label}</span><b>${value ?? '—'}</b></div>`;
const mean = (v, count) => (v == null ? '—' : number(v) + ' <small>(' + count + ')</small>');
const member = (p, g) => g.rows.find((r) => !r.guest && r.name === p.name);
const textGuest = (r) => esc(r.name) + (r.guest ? ' <small>· гость</small>' : '');
const linkGame = (g) => '#game/' + g.id;
const card = (title, body, aside = '') =>
  `<section class="panel"><div class="topline"><h2>${title}</h2>${aside}</div>${body}</section>`;
let data,
  active,
  stopPlot,
  timer,
  route,
  latestOnly = false,
  attempt = 0,
  tg;
const memory = { player: '', size: '', order: 'games', heroPlayer: '' };
let depth = 0;
// Going up from a direct link consumes the launch screen. Assigning location.hash
// here would push a new entry, making the next Back reopen the same game.
function replaceRoute(next) {
  history.replaceState({ depth }, '', '#' + next);
  render();
  window.scrollTo(0, 0);
}
function back() {
  if (!route || route === 'rating') return;
  if (depth > 0) return history.back();
  replaceRoute(route.startsWith('game/') ? 'games' : 'rating');
}
function configure() {
  const api = window.Telegram?.WebApp;
  if (!api || api === tg || api.platform === 'unknown') return;
  tg = api;
  tg.ready();
  tg.expand();
  if (tg.isVersionAtLeast('6.1')) {
    tg.setHeaderColor(tg.isVersionAtLeast('6.9') ? '#0b1722' : 'bg_color');
    tg.setBackgroundColor('#0b1722');
    tg.BackButton.onClick(back);
    nativeBack();
  }
}
function nativeBack() {
  if (tg?.isVersionAtLeast('6.1')) tg.BackButton[!route || route === 'rating' ? 'hide' : 'show']();
}
window.addEventListener('load', configure);
configure();
function banner(kicker, title, subtitle, tab) {
  return `<div class="banner">
    <div><p class="eyebrow">${kicker}</p><h1>${title}</h1><p class="sub">${subtitle}</p></div>
  </div>
  <nav aria-label="Статистика">${Object.entries(names)
    .map(
      ([key, label]) =>
        `<a href="#${key}" ${key === tab ? 'aria-current="page"' : ''}>${icon(key)}${label}</a>`,
    )
    .join('')}</nav>`;
}
function spark(p) {
  const values = points(p, data.games);
  let min = 1000,
    max = 1000;
  for (const n of values) {
    min = Math.min(n, min);
    max = Math.max(n, max);
  }
  const scale = Math.max(1, max - min);
  const pts = values
    .map((n, i) => (100 * i) / Math.max(1, values.length - 1) + ',' + (28 - ((n - min) * 25) / scale))
    .join(' ');
  return `<svg class="spark" viewBox="0 0 100 32" aria-hidden="true" preserveAspectRatio="none">
    <polyline stroke="currentColor" points="${pts}" fill="none" stroke-width="1.7" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
}
function summary(p, i) {
  return `<a class="standing" style="--ink:${ink(p)}" href="${playerUrl(p)}">
    <span class="rank">${p.archived ? '·' : i + 1}</span>
    <div><b>${esc(p.name)}</b><small>${p.wins} из ${p.games} · ${pct(p.wins, p.games)}</small></div>
    ${spark(p)}<strong>${elo(p.elo)}</strong>${icon('next', 16)}
  </a>`;
}
function historyRow(g, p) {
  const r = p ? member(p, g) : g.rows[0];
  return `<a class="historyRow" href="${linkGame(g)}">
    <div class="num">№${g.id}<small>${date(g.day, false)}</small></div>
    <div><b>${p ? r.place + '-е место' : textGuest(r)}</b><small>${p ? esc(r.hero) : people(g.rows.length)}</small></div>
    <strong>${r.points} ПО</strong>${icon('next', 16)}
  </a>`;
}
function rating() {
  const { games, players } = data;
  const last = games.at(-1),
    archived = players.filter((p) => p.archived);
  return (
    banner('Dune Imperium', 'Рейтинг', plays(games.length) + ' · ' + people(active.length), 'rating') +
    `<div class="grid rankgrid"><section id="chart" class="panel"></section>
    <div class="stack">${card('Игроки', active.map(summary).join('') || '<p>Нет игроков</p>', '<small>Победы и Elo</small>')}
    ${
      last
        ? `<a class="latest" href="${linkGame(last)}">
      <span class="eyebrow">Последняя партия · №${last.id}</span>
      <strong>${textGuest(last.rows[0])} · ${last.rows[0].points} ПО</strong>
      <span>${date(last.day)}</span>${icon('open', 20)}</a>`
        : ''
    }
    ${archived.length ? card('Архив', archived.map(summary).join('')) : ''}</div></div>`
  );
}
function options(list, selected) {
  return list
    .map(
      ([value, name]) =>
        `<option value="${esc(value)}" ${String(value) === selected ? 'selected' : ''}>${esc(name)}</option>`,
    )
    .join('');
}
function select(id, label, opts) {
  return `<label class="picker"><span>${label}</span><select id="${id}" aria-label="${label}">${options(opts, memory[id])}</select></label>`;
}
const playerOptions = () => data.players.map((p) => [p.color, p.name + (p.archived ? ' · архив' : '')]);
function games() {
  const p = data.players.find((p) => String(p.color) === memory.player);
  const matches = data.games
    .filter((g) => (!p || member(p, g)) && (!memory.size || String(g.rows.length) === memory.size))
    .reverse();
  let current = '',
    rows = '';
  for (const g of matches) {
    const month = g.day.slice(0, 7);
    if (month !== current) {
      current = month;
      const title = new Intl.DateTimeFormat('ru-RU', { timeZone: 'UTC', month: 'long', year: 'numeric' })
        .format(new Date(g.day))
        .replace(/ г\.$/, '');
      rows += '<h3 class="month">' + title + '</h3>';
    }
    rows += historyRow(g, p);
  }
  return (
    banner('Dune Imperium', 'Партии', plays(matches.length) + ' · по дате игры', 'games') +
    `<section class="panel list">
      <div class="filters">${select('player', 'Игрок', [['', 'Все игроки'], ...playerOptions()])}
      ${select('size', 'Состав', [
        ['', 'Все составы'],
        ['2', '2 игрока'],
        ['3', '3 игрока'],
        ['4', '4 игрока'],
      ])}</div>
      ${rows || '<p class="empty">С таким составом партий пока нет.</p>'}
    </section>`
  );
}
function heroes(person) {
  const p = person ?? data.players.find((p) => String(p.color) === memory.heroPlayer);
  const list = [...(p || data).heroes];
  const order = memory.order;
  list.sort(
    (a, b) =>
      b[order] - a[order] || b.wins - a.wins || b.games - a.games || a.name.localeCompare(b.name, 'ru'),
  );
  const cards = list
    .map(
      (h) => `<details class="hero">
    <summary><div><b>${esc(h.name)}</b><small>${h.wins} из ${h.games} · ${pct(h.wins, h.games)} побед</small></div>
    <span class="bar"><i style="width:${(100 * h.wins) / h.games}%"></i></span>
    <strong>${number(h.points)} ПО</strong>${icon('next', 16)}</summary>
    <div class="stats">${metric('Среднее место', mean(h.place, h.games))}${metric('Средние ПО', mean(h.points, h.games))}
    ${metric('Рекорд ПО', h.record)}${metric('Частота выбора', pct(h.share, 1))}</div>
    </details>`,
    )
    .join('');
  if (person) return card('Герои', cards || '<p>Нет данных</p>');
  return (
    banner('Dune Imperium', 'Герои', p ? esc(p.name) : 'Вся группа · без гостей', 'heroes') +
    `<section class="panel list"><div class="filters">
      ${select('heroPlayer', 'Игрок', [['', 'Вся группа'], ...playerOptions()])}
      ${select('order', 'Сортировка', [
        ['games', 'По играм'],
        ['wins', 'По победам'],
        ['points', 'По средним ПО'],
      ])}</div>
      <div class="listhead"><span>Герой и победы</span><span>Средние ПО</span></div>
      ${cards || '<p>Пока нет данных.</p>'}
    </section>`
  );
}
function profile(p) {
  const games = data.games.filter((g) => member(p, g)).reverse();
  const recent = games
    .slice(0, 5)
    .reverse()
    .map((g) => member(p, g).place)
    .join(' → ');
  const info = [
    ['Среднее место', mean(p.place, p.games)],
    ['Средние ПО', mean(p.points, p.games)],
    ['Рекорд ПО', p.record],
    ['Пик Elo', elo(p.peak)],
    ['Лучшая серия побед', p.streak],
    ['Среднее отставание, ПО', mean(p.gap, p.games - p.wins)],
    ['Последние места', recent || '—'],
    ['Частый выбор', esc(p.favorite)],
    ['Больше всего побед', esc(p.best)],
  ];
  return (
    banner(
      p.archived ? 'В архиве' : 'Место в рейтинге · ' + (active.indexOf(p) + 1),
      esc(p.name),
      elo(p.elo) + ' Elo · ' + pct(p.wins, p.games) + ' побед',
      'rating',
    ) +
    `<div class="grid">
      <div class="stack"><section id="chart" class="panel"></section>
        ${card('Результаты', metric('Победы', p.wins + ' из ' + p.games) + info.map(([k, v]) => metric(k, v)).join(''))}
        ${card(
          'Места и состав',
          p.places.map((n, i) => metric(i + 1 + '-е место', n)).join('') +
            p.sizes
              .map((s) => metric(people(s.size), s.wins + ' из ' + s.games + ' · ' + pct(s.wins, s.games)))
              .join(''),
        )}
        ${card('В среднем за партию', p.averages.map((a) => metric(esc(a.label), mean(a.average, a.count))).join(''), '<small>В скобках — игр</small>')}
      </div>
      <div class="stack">${heroes(p)}${card('История игрока', games.map((g) => historyRow(g, p)).join(''))}</div>
    </div>`
  );
}
function scoreRow(r) {
  const p = !r.guest && data.players.find((x) => x.name === r.name);
  const name = p ? `<a href="${playerUrl(p)}">${esc(r.name)}</a>` : textGuest(r);
  const shift = r.guest ? '' : `<span class="${r.delta > 0 ? 'plus' : 'minus'}"> (${signed(r.delta)})</span>`;
  return `<div class="result" style="--ink:${p ? ink(p) : '#c5b7a3'}">
    <span class="rank">${r.place}</span>
    <div><b>${name}</b><small>${esc(r.hero)}</small></div><strong>${r.points} ПО</strong>
    <span class="elo">${p ? elo(r.eloBefore) + ' → ' : ''}<b>${elo(r.elo)}</b>${shift}</span></div>`;
}
function values(rows, field, labels) {
  return rows
    .map(
      (r) => `<div class="measure"><h3>${r.place}. ${textGuest(r)}</h3>
    <div class="stats">${labels.map((label, i) => metric(label, r[field][i])).join('')}</div></div>`,
    )
    .join('');
}
function game(g) {
  const winner = g.rows[0];
  const sets = { ix: 'Расцвет Иксианцев', immortality: 'Бессмертие' };
  const more = [
    ['Дата', date(g.day)],
    ['Игроков', g.rows.length],
    ['Раунд', g.rounds],
    ['Последний конфликт', g.conflict ? esc(g.conflict) : '—'],
    ['Дополнения', g.sets.map((s) => sets[s]).join(', ') || '—'],
  ];
  if (g.mode) more.push(['Режим', g.mode === 'Live' ? 'В реальном времени' : 'Асинхронно']);
  return (
    banner(
      'Партия №' + g.id + ' · ' + date(g.day, false),
      textGuest(winner),
      esc(winner.hero) + ' · ' + winner.points + ' ПО',
      'games',
    ) +
    `<div class="grid match">
      ${card('Итоги партии', g.rows.map(scoreRow).join(''), '<small>ПО и Elo</small>')}
      ${card('О партии', more.map(([k, v]) => metric(k, v)).join(''))}
      ${card('Ресурсы', values(g.rows, 'resources', ['Пряность', 'Солярии', 'Вода']))}
      ${card('Влияние', values(g.rows, 'influence', ['Император', 'Космическая гильдия', 'Бене Гессерит', 'Фримены']))}
    </div>`
  );
}
function notice(title, msg, retry = false) {
  stopPlot?.();
  target.innerHTML = `<section class="notice panel" role="status"><h2>${title}</h2><p>${msg}</p>
     ${retry ? '<button id="retry">Проверить ещё раз</button>' : ''}
     ${data ? '<a href="#games" id="browse">Открыть историю</a>' : ''}</section>`;
  const button = target.querySelector('#retry');
  if (button) button.onclick = () => load(0);
  const browse = target.querySelector('#browse');
  if (browse)
    browse.onclick = (e) => {
      e.preventDefault();
      clearTimeout(timer);
      attempt++;
      latestOnly = data.version < minVersion;
      replaceRoute('games');
    };
}
function render() {
  stopPlot?.();
  stopPlot = null;
  const hash = location.hash.slice(1);
  route = hash && !hash.includes('tgWebApp') ? hash : initial;
  sample.href = special() ? '?#rating' : (mode === 'guest' ? '?' : '?demo=guest') + '#' + route;
  nativeBack();
  const [key, id] = route.split('/');
  const p = key === 'player' && data.players.find((p) => String(p.color) === id);
  const g = key === 'game' && data.games.find((g) => String(g.id) === id);
  if (key === 'game' && !g) {
    notice(
      'Партия ' + (/^\d{1,14}$/.test(id) ? '№' + id + ' ' : '') + 'недоступна',
      'В опубликованной истории такой записи нет.',
    );
    return;
  }
  const screen = p
    ? profile(p)
    : g
      ? game(g)
      : key === 'games'
        ? games()
        : key === 'heroes'
          ? heroes()
          : rating();
  const warning = latestOnly
    ? '<div class="warning">Последняя опубликованная история <button id="retry">Проверить ещё раз</button></div>'
    : '';
  target.innerHTML =
    warning + (p || g ? '<button id="back">' + icon('back', 17) + 'Назад</button>' : '') + screen;
  if (p || g) target.querySelector('#back').onclick = back;
  if (latestOnly)
    target.querySelector('#retry').onclick = () => {
      latestOnly = false;
      history.replaceState(null, '', location.pathname + location.search);
      depth = 0;
      load(0);
    };
  const chart = target.querySelector('#chart');
  if (chart) stopPlot = plot(chart, p ? [p] : active, data.games);
  target.querySelectorAll('select').forEach(
    (sel) =>
      (sel.onchange = () => {
        memory[sel.id] = sel.value;
        render();
        document.getElementById(sel.id).focus({ preventScroll: true });
      }),
  );
  document.title = target.querySelector('h1').textContent + ' · Dune Digital';
}
// Simulate Pages lag on the first opening of each new pair of demo links.
// No private data is stored, just the last successfully loaded test cycle.
function fixture(step) {
  if (mode === 'next' && step < 2) {
    try {
      if (localStorage.getItem('demo.published') === cycle) return mode;
    } catch {
      /* Storage is optional in embedded browsers. */
    }
    return 'regular';
  }
  return mode;
}
async function load(step) {
  const token = ++attempt;
  clearTimeout(timer);
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), 10000);
  try {
    const source = fixture(step);
    const response = await fetch(
      (source === 'regular' ? 'demo' : source) +
        '.json' +
        (minVersion ? '?v=' + minVersion + '&try=' + step : ''),
      { cache: 'no-store', signal: controller.signal },
    );
    if (!response.ok) throw Error();
    const next = await response.json();
    if (token !== attempt) return;
    if (
      next.schema !== 1 ||
      next.demo !== source ||
      !Number.isSafeInteger(next.version) ||
      !Array.isArray(next.games) ||
      !Array.isArray(next.players) ||
      !Array.isArray(next.heroes)
    )
      throw Error();
    data = next;
    active = data.players.filter((p) => !p.archived);
    if (source !== mode || data.version < minVersion) {
      const late = step >= 5;
      notice(
        requested && /^\d{1,14}$/.test(requested)
          ? 'Партия №' + requested + ' записана'
          : 'Обновляем рейтинг',
        late ? 'Доступна последняя опубликованная история.' : 'Обновляем статистику…',
        late,
      );
      if (!late) timer = setTimeout(() => load(step + 1), [1500, 2500, 4000, 7000, 10000][step]);
      return;
    }
    if (mode === 'next') {
      try {
        localStorage.setItem('demo.published', cycle);
      } catch {
        /* Reopen with delay. */
      }
    }
    latestOnly = false;
    render();
  } catch {
    if (token === attempt)
      notice('Статистика не загрузилась', 'Проверьте соединение и повторите попытку.', true);
  } finally {
    clearTimeout(deadline);
  }
}
// A sample switch replaces the query string in place. Traversal to a previous
// entry with another query fires popstate without necessarily firing hashchange.
window.addEventListener('popstate', () => {
  if (!data || (data.version < minVersion && !latestOnly)) return;
  if (Number.isInteger(history.state?.depth)) depth = history.state.depth;
  else history.replaceState({ depth: ++depth }, '');
  if (!minVersion && !special()) {
    const url = new URL(location.href);
    url.searchParams.delete('tgWebAppStartParam');
    if (mode === 'guest') url.searchParams.set('demo', 'guest');
    else url.searchParams.delete('demo');
    history.replaceState({ depth }, '', url);
  }
  render();
  window.scrollTo(0, 0);
});
function sampleLabel() {
  if (special()) sample.href = '?#rating';
  sample.title = special() ? 'Вернуться к обычному демо' : 'Сменить тестовый состав';
  sample.innerHTML = '<i></i><span>Демо · ' + labels[mode] + '</span>' + icon('swap', 15);
}
sample.addEventListener('click', (e) => {
  if (!data || !route || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  mode = mode === 'regular' ? 'guest' : 'regular';
  minVersion = 0;
  data = null;
  history.replaceState({ depth }, '', sample.href);
  sampleLabel();
  notice('Меняем состав', 'Загружаем статистику…');
  load(0);
});
history.replaceState({ depth }, '');
sampleLabel();
load(0);
