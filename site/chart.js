// The only source of Elo is the Mac replay. Positions, including absences, follow its order.
export const palette = ['#ffc57d', '#72dfc4', '#9dbaff', '#ff9293', '#d9afff', '#b9df7e'];
export const ink = (p) => palette[p.color] || 'hsl(' + ((p.color * 137.5) % 360) + ' 80% 75%)';
export const elo = (n) => (n == null ? '—' : n.toFixed(2).replace('.', ','));
export const shortDate = (g) => g.day.slice(8) + '.' + g.day.slice(5, 7);
export const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export function points(player, games) {
  let score = 1000;
  return [
    score,
    ...games.map((g) => {
      const row = g.rows.find((r) => !r.guest && r.name === player.name);
      if (row) score = row.elo;
      return score;
    }),
  ];
}

export function plot(root, players, games) {
  const count = games.length;
  if (!count || !players.length) {
    root.innerHTML = '<p>Здесь появится график после первой партии.</p>';
    return () => {};
  }
  const lines = players.map((p) => points(p, games));
  const min = Math.min(3, count);
  let length = count,
    start = 0,
    selected = null,
    focus = -1;
  const xy = new Map();
  let touch = null;
  const btn = (key, title, svg) =>
    '<button data-action="' +
    key +
    '" title="' +
    title +
    '" aria-label="' +
    title +
    '"><svg viewBox="0 0 22 22" width="18" height="18" aria-hidden="true"><path d="' +
    svg +
    '"/></svg></button>';
  root.innerHTML = `
    <div class="topline">
      <h2>Динамика Elo</h2>
      <div class="tools">
        ${btn('out', 'Отдалить', 'M4 11h14')}
        ${btn('in', 'Приблизить', 'M4 11h14M11 4v14')}
        ${btn('reset', 'Вся история', 'M4 9a7.5 7.5 0 1 1 1.4 7 M4 3v6h6')}
      </div>
    </div>
    <div class="legend">${players.map((p, i) => '<button data-player="' + i + '" style="--ink:' + ink(p) + '" aria-pressed="false"><i></i>' + escape(p.name) + '</button>').join('')}</div>
    <div class="graph" tabindex="0" role="group" aria-label="График Elo. Стрелки выбирают партию, плюс и минус меняют масштаб. Enter открывает выбранную партию.">
      <svg aria-hidden="true"></svg>
    </div>
    <input class="pan" type="range" min="0" value="0" step="1" aria-label="Положение окна графика" hidden>
    <div class="point" aria-live="polite"></div>`;
  const graph = root.querySelector('.graph'),
    svg = graph.querySelector('svg');
  const bar = root.querySelector('input'),
    note = root.querySelector('.point');
  const controls = (key) => root.querySelector('[data-action="' + key + '"]');
  const left = 43,
    right = 10,
    top = 13;
  let unit;
  function paint() {
    const w = graph.clientWidth,
      h = graph.clientHeight,
      bottom = h - 29;
    if (!w) return;
    const end = start + length;
    let low = Infinity,
      high = -Infinity;
    for (const series of lines)
      for (let i = start; i <= end; i++) {
        low = Math.min(low, series[i]);
        high = Math.max(high, series[i]);
      }
    const step = Math.max(10, Math.ceil((high - low) / 40) * 10);
    low = 1000 + Math.floor((low - 1000) / step) * step;
    high = Math.max(low + 2 * step, 1000 + Math.ceil((high - 1000) / step) * step);
    const x = (n) => left + (n - start) * unit;
    const y = (n) => top + ((bottom - top) * (high - n)) / (high - low);
    unit = (w - left - right) / length;
    let out = '';
    for (let i = low; i <= high; i += step)
      out += `<path class="grid ${i === 1000 ? 'baseline' : ''}" d="M${left} ${y(i)}H${w - right}"/><text x="0" y="${y(i) + 4}">${i}</text>`;
    const ticks = Math.min(length, Math.max(2, Math.floor((w - left) / 68)));
    for (let j = 0; j <= ticks; j++) {
      const n = start + Math.round((j * length) / ticks);
      const label = n ? '№' + games[n - 1].id : 'Старт';
      out += `<text x="${x(n)}" y="${h - 5}" text-anchor="${!j ? 'start' : j === ticks ? 'end' : 'middle'}">${label}</text>`;
    }
    if (selected !== null)
      out += `<path d="M${x(selected)} ${top}V${bottom}" stroke="#c3d1db" stroke-dasharray="3 4"/>`;
    const paths = lines.map((values, i) => {
      const color = ink(players[i]);
      const d = values
        .slice(start, end + 1)
        .map((value, k) => x(k + start).toFixed(2) + ',' + y(value).toFixed(2))
        .join(' ');
      const n = selected ?? end;
      return `<g opacity="${focus < 0 || focus === i ? 1 : 0.17}"><polyline points="${d}" fill="none" stroke="${color}" stroke-width="${i === focus ? 3 : 2.2}" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${x(n)}" cy="${y(values[n])}" r="4.3" fill="${color}" stroke="#122430" stroke-width="1.5"/></g>`;
    });
    if (focus >= 0) paths.push(...paths.splice(focus, 1));
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.innerHTML = out + paths.join('');
    controls('in').disabled = length <= min;
    controls('out').disabled = length === count;
    controls('reset').disabled = length === count && selected === null && focus === -1;
    bar.hidden = length === count;
    bar.max = count - length;
    bar.value = start;
    root
      .querySelectorAll('[data-player]')
      .forEach((b, i) => b.setAttribute('aria-pressed', String(i === focus)));
    const ref = games[selected - 1];
    if (ref) {
      note.innerHTML = `<a href="#game/${ref.id}">Партия №${ref.id} · ${shortDate(ref)} <span>Открыть →</span></a>
        <div class="values">${players.map((p, i) => '<span style="color:' + ink(p) + '">' + escape(p.name) + ' ' + elo(lines[i][selected]) + '</span>').join('')}</div>`;
    } else {
      note.innerHTML = `<span>${shortDate(games[start])} — ${shortDate(games[end - 1])}</span><span>${length === count ? 'Вся история' : length + ' из ' + count}</span>`;
    }
  }
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  function windowAt(size, offset) {
    length = clamp(Math.round(size), min, count);
    start = clamp(Math.round(offset), 0, count - length);
    if (selected <= start || selected > start + length) selected = null;
    paint();
  }
  function zoom(ratio, anchor = selected ?? start + length / 2) {
    const next = clamp(Math.round(length * ratio), min, count);
    windowAt(next, anchor - ((anchor - start) * next) / length);
  }
  controls('in').onclick = () => zoom(0.6);
  controls('out').onclick = () => zoom(1 / 0.6);
  controls('reset').onclick = () => {
    focus = -1;
    selected = null;
    windowAt(count, 0);
  };
  root.querySelectorAll('[data-player]').forEach(
    (b, i) =>
      (b.onclick = () => {
        focus = i === focus ? -1 : i;
        paint();
      }),
  );
  bar.oninput = () => windowAt(length, +bar.value);
  const position = (px) => clamp((px - graph.getBoundingClientRect().left - left) / unit, 0, length);
  graph.onwheel = (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoom(e.deltaY < 0 ? 0.8 : 1.25, start + position(e.clientX));
  };
  graph.onpointerdown = (e) => {
    if (e.button !== 0) return;
    graph.setPointerCapture(e.pointerId);
    xy.set(e.pointerId, e.clientX);
    if (xy.size === 1) touch = { at: e.clientX, start, unit };
    if (xy.size === 2) {
      const [a, b] = xy.values();
      const f = position((a + b) / 2) / length;
      touch = { span: Math.max(1, Math.abs(a - b)), length, f, anchor: start + length * f, moved: true };
    }
  };
  graph.onpointermove = (e) => {
    if (!xy.has(e.pointerId)) return;
    xy.set(e.pointerId, e.clientX);
    if (xy.size === 2 && touch.span) {
      const [a, b] = xy.values();
      const next = clamp(Math.round((touch.length * touch.span) / Math.max(1, Math.abs(a - b))), min, count);
      windowAt(next, touch.anchor - touch.f * next);
    } else if (touch.at != null && Math.abs(e.clientX - touch.at) > 4) {
      touch.moved = true;
      windowAt(length, touch.start + (touch.at - e.clientX) / touch.unit);
    }
  };
  graph.onpointerup = graph.onpointercancel = (e) => {
    if (!xy.delete(e.pointerId)) return;
    if (!touch.moved && e.type === 'pointerup') {
      const n = clamp(start + Math.round(position(e.clientX)), Math.max(1, start), start + length);
      selected = selected === n ? null : n;
      paint();
    }
  };
  graph.onkeydown = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const n = clamp(
        (selected ?? (e.key === 'ArrowLeft' ? start + length + 1 : start)) + (e.key === 'ArrowLeft' ? -1 : 1),
        1,
        count,
      );
      selected = n;
      windowAt(length, clamp(start, n - length, n - 1));
    } else if (e.key === 'Enter' && selected) note.querySelector('a').click();
    else if (e.key === '+' || e.key === '=') zoom(0.6);
    else if (e.key === '-') zoom(1 / 0.6);
    else if (e.key === 'Escape') controls('reset').click();
    else return;
    e.preventDefault();
  };
  const observer = new ResizeObserver(paint);
  observer.observe(graph);
  paint();
  return () => observer.disconnect();
}
