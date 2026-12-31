// Карта заявок. Рисунок карты и точки — OpenStreetMap, точки ищет и хранит сервер
'use strict';
window.MapView = kit => {
const { $, esc, mem, about, bare, left, call, wait: bridge, go, state } = kit;
let on = false, map = null, layer = null, pts = {}, none = [], wait = 0, rev = '', loading = false, err = '', timer = 0, pick = '', hide = new Set(), shown = '', shownBar = '', shownPan = '', shownWay = 'null', fitted = false, bad = 0, seeking = false, lookErr = false, way = null, line = null, full = false, zone = '', homed = null;
// Куда смотреть, когда заявок в направлении нет
const HOME = { '': [56.4, 38.4, 7], ver: [55.75, 37.62, 11], vost: [55.77, 37.84, 11], mo: [55.75, 37.62, 8], yar: [57.63, 39.87, 11] };
const ZONES = [['', 'Все'], ['ver', 'Центр'], ['vost', 'Восток'], ['mo', 'Область'], ['yar', 'Ярославль']];
const inZone = (t, z) => !z || t.z === z || (t.z === '' && z !== 'yar');
const KIND = { free: ['hot', 'Без инженера', 'Свободные'], check: ['warm', 'На проверке'], mine: ['go', 'На мне'], busy: ['go', 'Назначены'] };
const boss = () => state().role === 'disp';
const kind = t => {
  if (t.closed || t.stage === 'done' || (t.check === 'remote' && !t.eng)) return '';
  if (t.eng) return boss() ? 'busy' : t.eng === state().me ? 'mine' : ''; // чужие заявки инженеру на карте не нужны
  return t.rhd && !['remote', 'visit'].includes(t.check) || t.check === 'wait' ? 'check' : 'free';
};
const items = () => (state().all || []).map(t => ({ t, k: kind(t) })).filter(x => x.k && (!boss() || inZone(x.t, zone)));
const name = t => { const n = (String(t.shop).match(/Магазин\D{0,3}0*(\d+)/i) || [])[1]; return n || (t.client || String(t.shop).split(',')[0]).slice(0, 10); };
const late = t => t.due && t.due < Date.now();

const idOf = c => c.g.map(g => g.id).join(' ');

async function load() {
  if (loading) return;
  loading = true;
  const r = await call({ app: 'geo' });
  loading = false;
  if (r.ok) { pts = r.points; none = r.none; wait = r.wait; rev = state().rev; err = ''; } else err = r.error || 'сервер не ответил';
  if (!on) return;
  clearTimeout(timer);
  if (err) timer = setTimeout(load, 30000); else if (r.ask && r.ask.length) find(r.ask);
  render();
}
// Новые адреса телефон ищет сам, по одному в секунду, и отдаёт серверу: второй раз их уже никто не спросит
async function find(ask) {
  if (seeking || lookErr) return;
  seeking = true;
  for (const a of ask) {
    let best = null;
    for (const [q, level] of a.q) {
      if (best && level !== 'дом') break;
      await new Promise(r => setTimeout(r, 1200));
      if (!on) break;
      const r = await bridge(id => App.geo(id, q), 40000);
      if (!Array.isArray(r)) { lookErr = true; break; }
      const p = r[0];
      if (!p || !(p.lat > 54 && p.lat < 60 && p.lon > 34 && p.lon < 42.5)) continue;
      const no = (q.split(',')[0].match(/\s(\d+)\S*$/) || [])[1], head = String(p.display_name).split(',').slice(0, 2).join(' ');
      const n = level === 'дом' ? (new RegExp('(^|\\D)' + no + '(\\D|$)').test(head) ? 2 : 1) : level === 'улица' ? 1 : 0;
      if (!best || n > best[2]) best = [+p.lat, +p.lon, n];
      if (n === 2) break;
    }
    if (!on || lookErr) break;
    await call({ app: 'geoput', k: a.k, p: best });
  }
  seeking = false;
  if (on && !lookErr) load(); else render();
}

// ── маршрут по своим заявкам: самый короткий порядок по прямой, дороги построят Яндекс Карты ──
const km = (a, b) => { const r = Math.PI / 180, x = (b[1] - a[1]) * r * Math.cos((a[0] + b[0]) / 2 * r), y = (b[0] - a[0]) * r; return 6371 * Math.sqrt(x * x + y * y); };
function order(start, l) {
  if (l.length > 8) { const rest = l.slice(), out = []; let at = start || rest[0].p; while (rest.length) { rest.sort((a, b) => km(at, a.p) - km(at, b.p)); const g = rest.shift(); out.push(g); at = g.p; } return out; }
  let best = null, len = Infinity;
  const go = (at, rest, out, sum) => {
    if (sum >= len) return;
    if (!rest.length) { best = out; len = sum; return; }
    rest.forEach((g, i) => go(g.p, rest.filter((x, k) => k !== i), out.concat(g), sum + (at ? km(at, g.p) : 0)));
  };
  go(start, l, [], 0);
  return best;
}
const trip = () => { const at = {}; items().forEach(({ t, k }) => { const p = pts[t.num]; if (k !== 'mine' || !p) return; const id = p.slice(0, 2).join(); (at[id] = at[id] || { p, l: [] }).l.push(t); }); return Object.values(at); };
async function route() {
  if (way && way.busy) return;
  way = { busy: true }; full = false; pick = 'way'; render();
  const w = await bridge(id => App.where(id), 60000), me = w && w.lat ? [w.lat, w.lon] : null, l = trip();
  if (!l.length) { way = null; pick = ''; return render(); }
  way = { me, l: order(me, l) };
  render();
  map.fitBounds((me ? [me] : []).concat(l.map(g => g.p)), { padding: [46, 46], maxZoom: 14 });
}
const wayUrl = () => 'https://yandex.ru/maps/?rtt=auto&rtext=~' + way.l.map(g => g.p[0] + ',' + g.p[1]).join('~');
// Узкая полоска внизу: карту почти не закрывает. Потянули вверх или нажали — раскрылась целиком
const head = (title, sub, button, where) => `<div class="mhead" data-mfull><i class="grab"></i><div><b>${esc(title)}</b>${where ? `<span class="where">${esc(where)}</span>` : ''}<span>${sub}</span></div>${button || ''}</div>`;
const act = t => t.eng || !t.num ? '' : boss() ? `<button class="btn main" data-deng="${esc(t.num)}">Назначить ${esc(name(t))}</button>` : t.asked ? '<small>⏳ Беру…</small>' : `<button class="btn main" data-ask="${esc(t.num)}">Взять ${esc(name(t))}</button>`;
function wayPanel() {
  if (way.busy) return head('Маршрут', 'Смотрю, где вы сейчас…');
  let at = way.me, sum = 0;
  const li = way.l.map(g => { const d = at ? km(at, g.p) : 0; sum += d; at = g.p; return `<li><b>${esc([...new Set(g.l.map(name))].join(', '))}</b> ${d >= .1 ? `<small>${d < 10 ? d.toFixed(1).replace('.', ',') : Math.round(d)} км</small>` : ''}<span>${esc([g.l[0].street, g.l[0].city].filter(Boolean).join(', '))}</span>${g.l.some(t => t.due && t.due - Date.now() < 72e5) ? `<span class="hot">${esc(left(Math.min(...g.l.filter(t => t.due).map(t => t.due))).slice(1).join(''))}</span>` : ''}${g.p[2] < 2 ? '<span class="warm">Место примерное, проверьте адрес</span>' : ''}</li>`; }).join('');
  return head('Маршрут, точек: ' + way.l.length, `${sum >= 1 ? 'По прямой ' + Math.round(sum) + ' км' : ''}${way.me ? '' : (sum >= 1 ? ', ' : '') + 'без вашего места'}`, '<button class="btn main" data-mdrive>🚗 Поехали</button>')
    + (full ? `<div class="mfull"><ol class="way">${li}</ol><p class="hint">${way.me ? 'Порядок от вас, самый короткий.' : 'Где вы сейчас, узнать не удалось. Порядок самый короткий между магазинами.'} Дорогу построят Яндекс Карты.</p></div>` : '');
}
function open() {
  on = true; pick = ''; way = null; lookErr = false; full = false; homed = null; zone = boss() ? mem.get('mz') || '' : ''; fitted = false; bad = 0; shown = shownBar = shownPan = '';
  $('mapv').hidden = false;
  if (!map) {
    map = L.map('mapc', { zoomControl: false, attributionControl: true, minZoom: 5, maxZoom: 18 }).setView([55.75, 37.62], 9);
    map.attributionControl.setPrefix('');
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">участники OpenStreetMap</a>' }).addTo(map);
    tiles.on('tileerror', () => { if (++bad === 4) render(); }); tiles.on('tileload', () => { if (bad) { bad = 0; render(); } });
    layer = L.layerGroup().addTo(map);
    map.on('zoomend', render);
    map.on('click', () => { if (pick) { pick = ''; render(); } });
  }
  if (!open.pull) { // полоску можно тянуть пальцем
    open.pull = true; let y = null;
    $('mpan').addEventListener('touchstart', e => { y = e.target.closest('.mhead') ? e.touches[0].clientY : null; }, { passive: true });
    $('mpan').addEventListener('touchend', e => { if (y == null) return; const d = e.changedTouches[0].clientY - y; y = null; if (Math.abs(d) < 24) return; e.preventDefault(); if (d < 0) full = true; else if (full) full = false; else pick = ''; render(); });
  }
  setTimeout(() => map.invalidateSize(), 0);
  load(); render();
}
function close() { on = false; clearTimeout(timer); $('mapv').hidden = true; }

function render() {
  if (!on) return;
  if (rev && rev !== state().rev && !loading) { rev = state().rev; load(); }
  const all = items(), n = {}, every = boss() ? (state().all || []).filter(t => kind(t)) : [];
  all.forEach(x => { n[x.k] = (n[x.k] || 0) + 1; });
  const lost = all.filter(x => none.includes(x.t.num)).map(x => x.t);
  const tl = trip().length, bar = `${boss() ? `<div class="zones">${ZONES.map(([z, nm]) => { const g = every.filter(t => inZone(t, z)); return `<button data-mz="${z}" aria-pressed="${z === zone}" class="${z === zone ? 'on' : ''}">${nm}<b>${g.length}</b></button>`; }).join('')}</div>` : ''}<div class="chips">${tl ? `<button class="chip ${pick === 'way' ? 'on' : ''}" data-mway>🧭 Маршрут по моим <b>${tl}</b></button>` : ''}${Object.keys(KIND).filter(k => n[k]).map(k => `<button class="chip ${hide.has(k) ? '' : 'on'}" aria-pressed="${!hide.has(k)}" data-mk="${k}"><i class="dot ${KIND[k][0]}"></i>${boss() ? KIND[k][1] : KIND[k][2] || KIND[k][1]} <b>${n[k]}</b></button>`).join('')}${lost.length ? `<button class="chip ${pick === '?' ? 'on' : ''}" data-mlost>${wait && !lookErr ? 'Ищу на карте' : 'Нет на карте'} <b>${lost.length}</b></button>` : ''}</div>${err ? `<p class="hint in">Точки не загрузились: ${esc(err)}</p>` : bad > 3 ? '<p class="hint in">Карта не загружается. Проверьте интернет.</p>' : !all.length ? `<p class="hint in">${boss() && zone ? 'В этом направлении открытых заявок нет' : 'Открытых заявок нет'}</p>` : ''}`;
  if (shownBar !== bar) { shownBar = bar; $('mbar').innerHTML = bar; }

  const at = {};
  all.forEach(({ t, k }) => { const p = pts[t.num]; if (!p || hide.has(k)) return; const id = p[0].toFixed(4) + ',' + p[1].toFixed(4); (at[id] = at[id] || { id, p, l: [] }).l.push({ t, k }); });
  const places = Object.values(at);
  if (!fitted && places.length) { fitted = true; map.invalidateSize(); map.fitBounds(places.map(g => g.p), { padding: [46, 46], maxZoom: 13, animate: false }); }
  else if (!fitted) { const z = boss() ? zone : state().area || ''; if (homed !== z && HOME[z]) { homed = z; map.invalidateSize(); map.setView(HOME[z].slice(0, 2), HOME[z][2], { animate: false }); } }
  // метки, которые на экране налезли бы друг на друга, собираем в одну: нажатие приближает
  const groups = [];
  places.forEach(g => {
    const xy = map.latLngToContainerPoint(g.p), c = groups.find(o => Math.abs(o.xy.x - xy.x) < 78 && Math.abs(o.xy.y - xy.y) < 36);
    if (c) c.g.push(g); else groups.push({ xy, g: [g] });
  });
  if (pick && pick !== '?' && pick !== 'way' && !groups.some(c => idOf(c) === pick)) pick = '';
  $('mapc').classList.toggle('chosen', !!pick && pick !== '?' && pick !== 'way');
  const h = JSON.stringify([pick, groups.map(c => c.g.map(g => [g.id, g.l.map(x => [x.t.num, x.k, late(x.t)])]))]);
  if (shown !== h) {
    shown = h; layer.clearLayers();
    groups.forEach(c => {
      const id = idOf(c), l = c.g.flatMap(g => g.l), k = ['free', 'check', 'mine', 'busy'].find(z => l.some(x => x.k === z)), names = [...new Set(l.map(x => name(x.t)))];
      const text = (l.some(x => late(x.t)) ? '🔥 ' : '') + (c.g.length > 1 || names.length > 1 ? 'Заявок: ' + l.length : esc(names[0]) + (l.length > 1 ? ' ×' + l.length : ''));
      L.marker(c.g[0].p, { icon: L.divIcon({ className: 'mk', iconSize: [0, 0], html: `<span class="${KIND[k][0]} ${c.g.length === 1 && c.g[0].p[2] < 2 ? 'soft' : ''} ${c.g.length > 1 ? 'many' : ''} ${pick === id ? 'sel' : ''}">${text}</span>` }), zIndexOffset: pick === id ? 9000 : k === 'free' ? 500 : 0, keyboard: false })
        .on('click', () => {
          full = false;
          if (c.g.length > 1 && map.getZoom() < 16) { pick = ''; map.fitBounds(c.g.map(g => g.p), { padding: [60, 60], maxZoom: Math.min(17, map.getZoom() + 4) }); } else pick = id;
          render();
        }).addTo(layer);
    });
  }
  const l = pick === 'way' ? [] : pick === '?' ? lost : pick ? groups.find(c => idOf(c) === pick).g.flatMap(g => g.l).map(x => x.t) : [];
  const path = pick === 'way' && way && way.l ? (way.me ? [way.me] : []).concat(way.l.map(g => g.p)) : null, ps = JSON.stringify(path);
  if (ps !== shownWay) { shownWay = ps; if (line) line.remove(); line = path ? L.layerGroup([L.polyline(path, { color: '#7b3fe4', weight: 4, dashArray: '8 8' })].concat(way.me ? [L.circleMarker(way.me, { radius: 8, color: '#fff', weight: 3, fillColor: '#7b3fe4', fillOpacity: 1 })] : [])).addTo(map) : null; }
  let pan = '';
  if (pick === 'way' && way) pan = wayPanel();
  else if (l.length) {
    const t = l[0], one = l.length === 1 && pick !== '?', rough = pick !== '?' && l.some(x => pts[x.num][2] < 2), d = left(l.reduce((a, x) => x.due && (!a || x.due < a) ? x.due : a, 0));
    pan = head(one ? name(t) + '. ' + bare(t.title) : pick === '?' ? 'Нет на карте: ' + l.length : [...new Set(l.map(name))].join(', ') + '. Заявок: ' + l.length,
      pick === '?' ? (wait && lookErr ? 'Поиск адресов не отвечает, откройте карту позже' : wait ? 'Адреса ещё ищутся' : 'Эти адреса не нашлись') : `<i class="${d[0]}">${esc(d.slice(1).join(''))}</i>${one && t.eng && boss() ? ', ' + esc(t.eng) : ''}${rough ? ', место примерное' : ''}`, one ? act(t) : '', pick !== '?' && [t.street, t.city].filter(Boolean).join(', '))
      + (full ? `<div class="mfull">${l.map(x => `<div class="mt">${one ? '' : `<div class="mrow"><div><b>${esc(name(x))}. ${esc(bare(x.title))}</b><span class="${left(x.due)[0]}">${esc(left(x.due).slice(1).join(''))}${x.eng && boss() ? ', ' + esc(x.eng) : ''}</span></div>${act(x)}</div>`}${about(x, x)}<button class="link" data-mopen="${esc(x.num)}">Открыть заявку в списке</button></div>`).join('')}</div>` : '');
  }
  if (shownPan !== pan) { shownPan = pan; $('mpan').innerHTML = pan; $('mpan').hidden = !pan; map.invalidateSize({ pan: false }); }
}
function click(e) {
  const q = a => e.target.closest('[data-' + a + ']');
  let x;
  if (e.target.closest('#mapb')) { open(); return true; }
  if (!on) return false;
  if (e.target.closest('#mback')) { close(); return true; }
  if ((x = q('mk'))) { const k = x.dataset.mk; if (hide.has(k)) hide.delete(k); else hide.add(k); render(); return true; }
  if ((x = q('mz'))) { zone = x.dataset.mz; mem.set('mz', zone); pick = ''; way = null; fitted = false; homed = null; render(); return true; }
  if (q('mlost')) { full = true; pick = pick === '?' ? '' : '?'; render(); return true; }
  if (q('mway')) { route(); return true; }
  if (q('mdrive')) { App.route(wayUrl()); return true; }
  if (q('mfull') && !q('ask') && !q('deng') && !q('mdrive')) { full = !full; render(); return true; }
  if ((x = q('mopen'))) { const n = x.dataset.mopen; close(); go(n); return true; }
  return false;
}
function back() { if (!on) return false; if (full && pick) { full = false; render(); } else if (pick) { pick = ''; render(); } else close(); return true; }
return { render, click, back, close };
};
