// Диспетчер в телефоне: те же заявки и действия, что в программе. Закрыть в самом OTRS отсюда нельзя, для этого нужен компьютер
'use strict';
window.Disp = kit => {
const { $, esc, mem, bare, left, top, about, show, shut, toast, refresh, when, state } = kit;
const S = () => state();
const STAGE = { go: ['🚗', 'Едет', 'с'], here: ['📍', 'На месте', 'с'], done: ['✅', 'Выполнил', 'в'] };
const REG = [['', 'Все'], ['ver', 'Центр'], ['vost', 'Восток'], ['mo', 'Область'], ['yar', 'Ярославль']];
const AREA = { yar: 'Ярославль', ver: 'Москва (центр)', vost: 'Москва Восток', mo: 'Московская область' };
const TERMS = [['3', '🔥', 'Просрочены', 'hot'], ['2', '⏰', 'До 1 часа', 'hot'], ['1', '⏳', 'До 2 часов', 'warm'], ['0', '👌', 'Есть время', '']];
const GROUPS = [['🔥 Срок вышел', m => m < 0], ['⏰ Осталось меньше часа', m => m < 60], ['⏳ Осталось меньше 2 часов', m => m < 120], ['Осталось меньше 6 часов', m => m < 360], ['👌 Время есть', m => m < Infinity], ['Без срока', () => true]];
const NAV = [['all', '📋', 'Все'], ['new', '🆕', 'Новые'], ['todo', '👷', 'Назначить'], ['check', '🔍', 'Проверка'], ['done', '✅', 'Закрыть']];
const HEAD = { all: 'Все открытые', new: 'Новые', todo: 'Нужно назначить', check: 'На проверке', done: 'Можно закрывать' };
const NONE = { all: 'Открытых заявок нет', new: 'Новых заявок нет', todo: 'Всё назначено', check: 'На проверке ничего нет', done: 'Закрывать нечего' };
let V = { nav: 'all', reg: '', seg: 'open' };
try { V = { ...V, ...JSON.parse(mem.get('dv') || '{}') }; } catch (e) { /* по умолчанию */ }
let jump = '', term = '', cli = '', q = null, open = '', busy = '', over = {}, shownTop = '', shownNav = '', shownList = '';

// ── заявки ──
const mins = t => t.due ? Math.round((t.due - Date.now()) / 60000) : Infinity;
const ready = t => t.stage === 'done' || (t.check === 'remote' && !t.eng);
const waiting = t => !!t.rhd && !['remote', 'visit'].includes(t.check);
const level = t => { if (ready(t) && t.man) return 0; const m = mins(t); return m < 0 ? 3 : m < 60 ? 2 : m < 120 ? 1 : 0; };
const inReg = (t, r) => !r || t.z === r || (t.z === '' && r !== 'yar');
const noZone = t => t.z === '';
const place = t => [t.shop, t.street, t.city].filter(Boolean).join(', ');
const shopNum = t => (String(t.shop).match(/Магазин\D{0,3}0*(\d+)/i) || String(t.shop).match(/0*(\d+)/) || [])[1] || '';
// Картридж пишут как угодно: сравниваем по согласным. То же правило, что в программе
const LAT = { a: 'а', c: 'с', e: 'е', k: 'к', o: 'о', p: 'р', t: 'т', x: 'х', y: 'у' };
const cartWord = w => { const c = w.toLowerCase().replace(/[acekoptxy]/g, x => LAT[x]).replace(/[^а-яё]|[аеёиоуыэюяйьъ]/g, '').replace(/(.)\1+/g, '$1'); return /^к(р[тд]р?|[тд]р)(дж|жд|дш|тж|ж|ш$)/.test(c) || /^кртрд?$/.test(c); };
const hasCart = s => /cartridge/i.test(s) || (String(s).match(/[а-яёa-z]{5,}/gi) || []).some(cartWord);
const free = t => !t.closed && !t.eng && t.check !== 'remote' && !waiting(t);
const cartNow = t => free(t) && (hasCart([t.title, t.about, (t.fields || []).map(f => f[1]).join(' ')].join(' ')) || /(законч|кончил|нет\s|замен|нужн|достав)[^.\n]{0,40}картридж/i.test(t.diag || ''));
const ksoNow = t => !t.closed && !t.man && /server\s*kso|сервер\S*\s+ксо/i.test(t.title) && !t.eng && !t.rhd && !t.check;

function data() { // ответ сервера плюс то, что сделали только что
  const s = S(), fix = t => over[t.num] ? { ...t, ...over[t.num] } : t;
  Object.keys(over).forEach(n => { if (over[n].rev !== s.rev) delete over[n]; });
  const all = (s.all || []).map(fix), closed = (s.closed || []).map(fix);
  return { all: all.filter(t => !t.closed && !t.gone), closed: all.filter(t => t.closed && !t.gone).concat(closed.filter(t => !t.gone)) };
}
const find = num => { const d = data(); return d.all.concat(d.closed).find(t => t.num === num); };

// Новые: те, что диспетчер ещё не открывал на этом телефоне
let seenSet = null;
function fresh(all) {
  if (!seenSet) { const l = mem.get('dseen'); seenSet = l ? new Set(l.split(' ')) : null; }
  if (!seenSet) { if (!all.length) return []; seenSet = new Set(all.map(t => t.num)); keepSeen(); }
  return all.filter(t => !seenSet.has(t.num));
}
const keepSeen = () => mem.set('dseen', [...seenSet].slice(-3000).join(' '));
function look(num) { if (seenSet && !seenSet.has(num)) { seenSet.add(num); keepSeen(); } }

// ── экран ──
const VIEW = {
  all: () => true, new: (t, f) => f.includes(t) || t.num === open, todo: t => !t.eng && t.check !== 'remote' && !waiting(t),
  check: t => waiting(t) || !!t.want, done: ready
};
const inSeg = t => V.seg === 'out' ? !!t.eng && !ready(t) : true;
const inCli = t => !cli || (cli === 'shops' ? !t.man : t.man && t.client === cli);
const chip = (attr, on, body, cls) => `<button class="chip ${cls || ''} ${on ? 'on' : ''}" aria-pressed="${!!on}" ${attr}>${body}</button>`;

function render(tail) {
  const s = S(), d = data(), f = fresh(d.all), text = (q || '').trim().toLowerCase();
  const n = { all: d.all.length, new: f.length, todo: d.all.filter(VIEW.todo).length, check: d.all.filter(VIEW.check).length, done: d.all.filter(VIEW.done).length };
  const call = { new: f.length, todo: n.todo, check: d.all.some(t => t.want), done: n.done };
  $('title').textContent = q != null ? 'Поиск' : V.nav === 'all' && V.reg ? AREA[V.reg] : HEAD[V.nav];
  const nav = NAV.map(([k, i, name]) => `<button data-dn="${k}" class="${k === V.nav && q == null ? 'on' : ''}" aria-pressed="${k === V.nav && q == null}"><i>${i}</i>${name}${n[k] ? `<span class="${k !== 'all' && call[k] ? 'hot' : ''}">${n[k]}</span>` : ''}</button>`).join('');
  if (shownNav !== nav) { shownNav = nav; document.querySelector('nav').innerHTML = nav; }

  // верхние кнопки: направление, открытые или закрытые, срок, клиент
  let up = '';
  const base = (V.seg === 'closed' ? d.closed : d.all).filter(t => inReg(t, V.reg) && inSeg(t));
  const names = [...new Set(base.filter(t => t.man).map(t => t.client))];
  if (cli && cli !== 'shops' && !names.includes(cli)) cli = '';
  if (q != null) up = '<input id="dq" type="text" enterkeyhint="search" autocomplete="off" placeholder="Номер, магазин, адрес, инженер" aria-label="Поиск">';
  else if (V.nav === 'all') {
    const seg = [['open', 'Открытые', d.all], ['out', 'На выезде', d.all.filter(t => t.eng && !ready(t))], ['closed', 'Закрытые', d.closed]];
    up = `<div class="chips">${REG.map(([k, name]) => { const g = d.all.filter(t => inReg(t, k)); return chip(`data-dreg="${k}"`, k === V.reg, `${name} <b>${g.length}</b>${g.some(t => level(t) > 1) ? '<i class="fire"></i>' : ''}`); }).join('')}</div>
      <div class="segs">${seg.map(([k, name, l]) => `<button class="${k === V.seg ? 'on' : ''}" aria-pressed="${k === V.seg}" data-dseg="${k}">${name} <b>${l.filter(t => inReg(t, V.reg)).length}</b></button>`).join('')}</div>`;
    const pool = base.filter(inCli);
    if (V.seg !== 'closed' && base.length) up += `<div class="chips">${TERMS.map(([k, e, name, c]) => { const g = pool.filter(t => String(level(t)) === k).length; return g || term === k ? chip(`data-dterm="${k}"`, term === k, `${e} ${name} <b>${g}</b>`, c) : ''; }).join('')}</div>`;
    if (V.reg && names.length + (base.some(t => !t.man) ? 1 : 0) > 1) up += `<div class="chips">${[['', 'Все клиенты'], ...(base.some(t => !t.man) ? [['shops', 'Верный']] : []), ...names.map(c => [c, c])].map(([k, name]) => { const g = base.filter(t => !k || (k === 'shops' ? !t.man : t.client === k)); return chip(`data-dcli="${esc(k)}"`, k === cli, `${esc(name)} <b>${g.length}</b>`); }).join('')}</div>`;
  } else if (V.nav === 'new' && f.length > 1) up = '<div class="chips">' + chip('data-dseen', false, 'Отметить все просмотренными') + '</div>';
  else if (V.nav === 'check') up = `<p class="hint in">${s.duty ? 'Сегодня проверяет ' + esc(s.duty) : 'Сегодня никто не заступил. Специалист нажимает в боте «Я на проверке».'}</p>`;
  if (shownTop !== up) {
    const x = [...$('dtop').querySelectorAll('.chips')].map(e => e.scrollLeft), was = $('dq');
    shownTop = up; $('dtop').innerHTML = up;
    $('dtop').querySelectorAll('.chips').forEach((e, i) => { e.scrollLeft = x[i] || 0; });
    if ($('dq')) { $('dq').value = q; if (!was) $('dq').focus(); }
  }

  let l;
  if (q != null) l = text ? d.all.concat(d.closed).filter(t => [t.num, t.title, place(t), t.about, t.diag, t.phone, t.who, t.eng, t.client, Object.values(t.ext || {}).join(' ')].join(' ').toLowerCase().includes(text)) : [];
  else if (V.nav === 'all') l = base.filter(t => inCli(t) && (!term || V.seg === 'closed' || String(level(t)) === term));
  else l = d.all.filter(t => VIEW[V.nav](t, f));
  l = l.slice().sort((a, b) => (mins(a) === mins(b) ? 0 : mins(a) - mins(b)));
  let h = '';
  const put = (name, g) => { if (g.length) h += (name ? `<h2 class="grp">${name}</h2>` : '') + g.map(t => card(t)).join(''); };
  if (!l.length) h = `<p class="empty">${q != null ? (text ? 'Среди открытых не нашлось' : 'Впишите номер заявки, магазин, адрес или имя инженера') : V.nav !== 'all' ? NONE[V.nav] : V.seg === 'closed' ? 'Всё обработано' : V.seg === 'out' ? 'На выезде никого нет' : NONE.all}</p>`;
  else if (q == null && V.nav === 'done') { put('Можно закрыть здесь', l.filter(t => t.man)); put('🖥️ Закрыть в OTRS, с компьютера', l.filter(t => !t.man)); }
  else if (q == null && V.nav === 'all' && V.seg === 'closed') put('', l);
  else {
    const fin = V.nav === 'all' && q == null ? l.filter(t => t.man && ready(t)) : [];
    put('✅ Выполнены, осталось закрыть', fin);
    let rest = l.filter(t => !fin.includes(t));
    GROUPS.forEach(([name, fn]) => { const g = rest.filter(t => fn(mins(t))); rest = rest.filter(t => !g.includes(t)); put(name, g); });
  }
  if (shownList !== h) { shownList = h; $('list').innerHTML = h; }
  if (jump && find(jump)) { const el = document.querySelector(`[data-open="${jump}"]`); if (el) el.scrollIntoView({ block: 'start' }); jump = ''; }
  if (view) drawView();
  tail();
}

function tags(t) {
  const o = [], g = STAGE[t.stage];
  if (t.closed) return [['', '📁 Закрыта ' + t.closed], t.eng && ['', '👷 ' + t.eng], t.photos && ['', '📎 ' + t.photos], t.noact && ['warm', '⚠️ Без акта']].filter(Boolean);
  if (noZone(t)) o.push(['warm', '❓ Магазин не распределён']);
  if (cartNow(t)) o.push(['go', '📦 Доставка картриджей']); else if (ksoNow(t)) o.push(['go', '🔍 Сначала удалённая проверка']);
  else if (free(t) && level(t)) o.push(['warm', '⚠️ Инженер не назначен']);
  if (t.want) o.push(['warm', '🔍 Инженер просит проверить']);
  if (t.check === 'remote') o.push(['good', '✅ Решена удалённо']); else if (waiting(t)) o.push(['', '🔍 На проверке']); else if (t.check === 'visit') o.push(['warm', '🧰 Нужен выезд']);
  if (t.eng) o.push(g ? [t.stage === 'done' ? 'good' : 'go', `${g[0]} ${t.eng}: ${g[1].toLowerCase()}`] : ['', '👷 ' + t.eng]);
  if (t.photos) o.push(['', '📎 ' + t.photos]);
  if (t.noact) o.push(['warm', '⚠️ Без акта']);
  if (!t.man && !t.phone) o.push(['', '🤖 Автозаявка']);
  if (!noZone(t) && !(V.nav === 'all' && V.reg && q == null)) o.push(['', REG.find(r => r[0] === t.z)[1]]);
  return o;
}

const btn = (attr, text, cls) => `<button class="btn ${cls || ''}" ${attr} ${busy ? 'disabled' : ''}>${text}</button>`;
const copy = v => `<button class="link lft" data-dcp="${esc(v)}">Скопировать</button>`;
function card(t) {
  const on = open === t.num, x = t.man && (ready(t) || t.closed) ? { ...t, due: 0 } : t;
  const cls = t.closed ? '' : ready(t) ? 'good' : left(t.due)[0];
  let h = `<article class="card ${cls}">` + top(x, x, tags(t), on, `№ ${t.num}`);
  if (!on) return h + '</article>';
  const duty = S().duty, e = t.ext || {};
  let a = '';
  if (noZone(t)) a += `<div class="note warm"><b>❓ Магазин ${esc(shopNum(t) || 'без номера')} не распределён</b>Назначить можно любого инженера Москвы и области. Номер магазина передайте Павлу.</div>`;
  if (cartNow(t)) a += '<div class="note"><b>📦 Доставка картриджей</b>Сразу назначьте инженера на выезд.</div>';
  if (ksoNow(t)) a += '<div class="note"><b>🔍 Сервер КСО не в сети</b>Сначала отправьте на удалённую проверку. Возможно, ехать не придётся.</div>';
  if (t.comment || t.check) { const r = { remote: '✅ Решено удалённо', visit: '🧰 Нужен выезд' }[t.check] || '💬 Комментарий с проверки'; if (!waiting(t) || t.comment) a += `<div class="note ${t.check === 'visit' ? 'warm' : ''}"><b>${r}</b>${esc(t.comment)}${t.checker ? `<br><small>${esc(t.checker)}</small>` : ''}${t.check === 'remote' && t.comment ? copy(t.comment) : ''}</div>`; }
  if (waiting(t)) a += `<div class="note"><b>🔍 На удалённой проверке</b>${t.checker ? 'Ждём ответа: ' + esc(t.checker) : 'Ждём ответа'}</div>`;
  if (t.want) a += `<div class="note warm"><b>🔍 ${esc(t.eng)} просит проверить удалённо</b>${esc(t.want.text)}</div>`;
  if (t.eng) { const g = STAGE[t.stage]; a += `<div class="note plain"><b>👷 ${esc(t.eng)}</b>${t.closed ? 'Инженер' : g ? `${g[0]} ${g[1]}${t.stageAt ? ` ${g[2]} ${when(t.stageAt)}` : ''}` : t.easy ? 'Заявка у инженера' : 'Ещё не нажал «Еду»'}</div>`; }
  if (t.result) a += `<div class="note"><b>💬 Что сделано</b>${esc(t.result)}${copy(t.result)}</div>`;
  if (t.noact) a += `<div class="note warm"><b>⚠️ Без акта</b>${esc(t.noact)}</div>`;
  a += pics(t);
  if (t.closed && t.fn) a += `<div class="note"><b>Дата следующей замены ФН: ${fnNext(t.closed)}</b>Впишите её в таблицу. Это 12 месяцев со дня закрытия.${copy(fnNext(t.closed))}</div>`;

  let b = '';
  if (t.closed) b = btn(`data-dgo="dprocessed" data-num="${t.num}"`, busy === t.num ? 'Убираю…' : t.fn ? '✅ Внесено в таблицу' : '✅ Заявка обработана', 'main') + '<p class="hint">Заявка уйдёт из «Закрытых» у всех диспетчеров. В таблице она останется.</p>';
  else {
    const rhd = main => t.man || t.rhd || t.want || t.stage === 'done' ? '' : duty ? btn(`data-dask="rhd" data-num="${t.num}"`, '🔍 Отправить на проверку', main) : '<p class="hint">На проверку отправить некому: сегодня никто не заступил.</p>';
    if (t.want) b += (duty ? btn(`data-dgo="drhd" data-num="${t.num}"`, busy === t.num ? 'Отправляю…' : 'Отправить на проверку: ' + esc(duty), 'main') : '<p class="hint">Сегодня никто не заступил. Специалист нажимает в боте «Я на проверке».</p>') + btn(`data-dgo="dnocheck" data-num="${t.num}"`, 'Проверка не нужна');
    if (!t.eng && t.check === 'remote') b += `<p class="hint">Выезд не нужен, осталось закрыть заявку.</p>${t.man ? '' : '<p class="hint">Закройте её в OTRS с компьютера.</p>'}<button class="link" data-deng="${t.num}">Всё-таки отправить инженера</button>`;
    else if (!t.eng) b += ksoNow(t) ? rhd('main') + btn(`data-deng="${t.num}"`, '👷 Назначить инженера') : btn(`data-deng="${t.num}"`, '👷 Назначить инженера', 'main') + rhd('');
    else if (t.stage !== 'done') b += btn(`data-deng="${t.num}"`, 'Сменить инженера') + rhd('');
    else if (!t.man) b += '<p class="hint">Закройте заявку в OTRS с компьютера: фото и текст инженера добавятся в форму сами.</p>';
    if (t.man) b += btn(ready(t) ? `data-dgo="dfinish" data-num="${t.num}"` : `data-dask="finish" data-num="${t.num}"`, busy === t.num ? 'Закрываю…' : '✅ Закрыть заявку', ready(t) ? 'main' : '');
  }
  const more = [['Услуга', e.service], ['Почта', e.mail]].filter(f => f[1]);
  h += `<div class="body">${a}<div class="acts">${b}</div>${about(t, { ...x, fields: (t.fields || []).concat(more) })}
    <div class="two"><button class="link" data-dcp="${esc(e.num || t.num)}">Скопировать номер</button><button class="link" data-dcp="${esc([t.city, t.street].filter(Boolean).join(', '))}">Скопировать адрес</button></div></div>`;
  return h + '</article>';
}

// Фискальный накопитель меняют раз в 12 месяцев
function fnNext(closed) {
  const m = String(closed || '').match(/(\d{2})\.(\d{2})(?:\.(\d{4}))?/), n = new Date(), d = m ? +m[1] : n.getDate(), mo = m ? +m[2] : n.getMonth() + 1;
  const y = (m && m[3] ? +m[3] : n.getFullYear() - (new Date(n.getFullYear(), mo - 1, d) > n ? 1 : 0)) + 1, p = x => String(x).padStart(2, '0');
  return `${p(Math.min(d, new Date(y, mo, 0).getDate()))}.${p(mo)}.${y}`;
}

// ── прямой вопрос серверу: ответ нужен сразу ──
const asked = {};
let askN = 0;
// start(id) запускает работу в приложении, ответ приходит в got(id, …)
const wait = (start, ms) => new Promise(ok => {
  const id = 'c' + ++askN, t = setTimeout(() => { delete asked[id]; ok({ ok: false, error: 'сервер не ответил, проверьте интернет' }); }, ms);
  asked[id] = r => { clearTimeout(t); delete asked[id]; ok(r); };
  start(id);
});
const call = o => wait(id => App.call(id, JSON.stringify(o)), 170000);
window.got = (id, s) => { let r; try { r = typeof s === 'string' ? JSON.parse(s) : s; } catch (e) { r = { ok: false, error: 'сервер ответил непонятно' }; } if (asked[id]) asked[id](r); };
const warn = r => r.warn && r.warn.length ? '\nВажно: ' + r.warn.join('\n') : '';
const newOp = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

async function go(app, num, extra, done) {
  if (busy) return null;
  const t = find(num);
  busy = num || app; refresh();
  const r = await call({ app, num, op: newOp(), ...extra });
  busy = '';
  if (!r.ok) { toast('Не получилось: ' + (r.error || 'ошибка')); App.kick(); refresh(); return null; }
  const rev = S().rev, s = r.state;
  if (s) over[num] = { rev, eng: s.engineer, stage: s.stage, stageAt: s.stageAt, rhd: s.rhd, check: s.check, checker: s.checker, comment: s.comment, want: s.want, photos: s.photos, result: s.result, noact: s.noact };
  if (app === 'dfinish') over[num] = { rev, closed: new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit' }) };
  if (app === 'dprocessed') over[num] = { rev, gone: true };
  App.kick();
  toast(done(r, t) + warn(r));
  refresh();
  return r;
}
const DONE = {
  drhd: r => 'Отправлено на проверку: ' + ((r.state || {}).checker || S().duty), dnocheck: () => 'Инженер увидит, что проверка не нужна',
  dprocessed: (r, t) => `Заявка ${t.num} обработана`, dfinish: (r, t) => t.fn ? 'Заявка закрыта' : `Заявка ${t.num} закрыта. Она ждёт обработки в «Закрытых»`
};
async function act(app, num) {
  const t = find(num);
  if (!t) return;
  const r = await go(app, num, {}, DONE[app]);
  if (r && app === 'dfinish' && t.fn) show({ kind: 'x-fnok', t });
}

// ── фото инженера ──
const lists = {}, shots = new Map(), line = [];
let running = 0, view = null;
function pics(t) {
  if (!t.photos) return '';
  const l = lists[t.num];
  if (!l || l.l.length < t.photos) loadList(t.num);
  if (!l) return '<p class="hint">📎 Загружаю фото…</p>';
  return `<div class="pics">${l.l.map((p, i) => {
    const pic = p.type === 'photo' || /\.(jpe?g|png|webp)$/i.test(p.name), s = shots.get(`${t.num}/${i}/s`);
    if (!s && pic) load(t.num, i, false);
    return `<button class="pic" data-dshot="${i}" data-num="${t.num}" aria-label="Фото ${i + 1}">${s && s.startsWith('data:image') ? `<img src="${s}" alt="">` : `<span>${p.type === 'video' ? '🎬' : pic ? (s === 'err' ? '⚠️' : '…') : '📄'}</span>`}${/Акт замены/.test(p.note) ? '<em>акт замены</em>' : ''}</button>`;
  }).join('')}</div>`;
}
async function loadList(num) {
  const was = lists[num] || {};
  if (was.at && Date.now() - was.at < 8000) return;
  if (loadList[num] && Date.now() - loadList[num] < 8000) return;
  loadList[num] = Date.now();
  const r = await call({ app: 'photos', num });
  if (r.ok) { lists[num] = { l: r.photos, at: Date.now() }; refresh(); }
}
function load(num, i, full) {
  const k = `${num}/${i}/${full ? 'f' : 's'}`;
  if (shots.has(k)) return;
  shots.set(k, 'load'); line[full ? 'unshift' : 'push']([k, num, i, full]); pump();
}
async function pump() {
  if (running >= 3 || !line.length) return;
  const [k, num, i, full] = line.shift();
  running++;
  const r = await call({ app: 'shot', num, i, full });
  running--;
  if (r.ok) { shots.set(k, `data:${r.mime};base64,${r.data}`); const big = [...shots.keys()].filter(x => x.endsWith('/f')); big.slice(0, Math.max(0, big.length - 8)).forEach(x => shots.delete(x)); }
  else { shots.set(k, 'err'); setTimeout(() => { if (shots.get(k) === 'err') { shots.delete(k); refresh(); } }, 30000); }
  refresh(); pump();
}
const box = document.createElement('div');
box.id = 'view'; box.hidden = true; document.body.append(box);
function drawView() {
  const l = view && (lists[view.num] || {}).l, p = l && l[view.i];
  if (!p) { view = null; box.hidden = true; box.innerHTML = box._h = ''; return; }
  load(view.num, view.i, true);
  const f = shots.get(`${view.num}/${view.i}/f`), s = shots.get(`${view.num}/${view.i}/s`), ok = f && f.startsWith('data:');
  const body = ok && f.startsWith('data:image') ? `<img src="${f}" alt="Фото ${view.i + 1}" data-dzoom>` : ok && f.startsWith('data:video') ? `<video src="${f}" controls playsinline></video>`
    : ok ? `<p>${esc(p.name || 'Файл')} здесь не открыть. Посмотрите его на компьютере.</p>` : f === 'err' ? '<p>Не загрузилось. Откройте фото ещё раз через полминуты.</p>' : s && s.startsWith('data:image') ? `<img src="${s}" alt="" class="soft">` : '<p>Загружаю…</p>';
  const h = `<div class="vt"><span>Фото ${view.i + 1} из ${l.length}${p.by ? '<br><small>' + esc(p.by) + '</small>' : ''}</span>${ok ? '<button data-dsave>Сохранить</button>' : ''}<button data-dclose>Закрыть</button></div><div class="vb ${view.zoom ? 'zoom' : ''}">${body}</div>
    ${p.note ? `<p class="vn">${esc(p.note)}</p>` : ''}<div class="vg"><button data-dstep="-1" ${view.i ? '' : 'disabled'} aria-label="Предыдущее фото">‹</button><button data-dstep="1" ${view.i < l.length - 1 ? '' : 'disabled'} aria-label="Следующее фото">›</button></div>`;
  box.hidden = false;
  if (box._h !== h) { box._h = h; box.innerHTML = h; }
}
const step = n => { const l = (lists[view.num] || {}).l || []; if (l[view.i + n]) { view.i += n; view.zoom = false; drawView(); } };
let tx = null;
box.addEventListener('touchstart', e => { tx = e.touches.length === 1 && view && !view.zoom ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
box.addEventListener('touchend', e => { if (!tx || !view) return; const c = e.changedTouches[0], x = c.clientX - tx[0]; if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(c.clientY - tx[1])) step(x < 0 ? 1 : -1); tx = null; });

// ── нижняя панель ──
let pick = '', form = {}, op = '';
const clientsOf = () => S().clients || [];
function sheet(s, first) {
  const b = $('box'), t = s.num && find(s.num);
  if (s.num && !t) { shut(); return; }
  let h = '';
  if (s.kind === 'x-eng') {
    const d = data(), load = {}, at = {};
    d.all.forEach(x => { if (!x.eng || x.stage === 'done') return; load[x.eng] = (load[x.eng] || 0) + 1; if (x.stage && at[x.eng] !== '📍 на месте') at[x.eng] = x.stage === 'here' ? '📍 на месте' : '🚗 едет'; });
    const all = (S().engineers || []).filter(e => e.name !== t.eng && (!e.area || (t.z ? e.area === t.z : e.area !== 'yar'))), text = (s.q || '').toLowerCase(), l = all.filter(e => e.name.toLowerCase().includes(text));
    if (!all.some(e => e.name === pick)) pick = '';
    h = `<h2>${t.eng ? 'Кто поедет вместо' : 'Кто поедет'}</h2><p class="hint">${t.eng ? esc(t.eng) + '. ' : ''}${AREA[t.z] || 'Москва, Восток и область'}. ${esc(bare(t.title))}</p>${all.length > 7 ? '<input id="xq" placeholder="Найти инженера" aria-label="Найти инженера" autocomplete="off">' : ''}
      <div class="engs">${l.map(e => `<button class="eng ${e.name === pick ? 'on' : ''}" role="radio" aria-checked="${e.name === pick}" data-dpick="${esc(e.name)}"><i></i><span>${esc(e.name)}<small>${[!t.z && e.area ? AREA[e.area] : '', e.on ? [at[e.name], load[e.name] ? 'заявок: ' + load[e.name] : 'свободен'].filter(Boolean).join(', ') : 'ещё не подключился'].filter(Boolean).join('. ')}</small></span></button>`).join('') || `<p class="hint">${all.length ? 'Никого не нашлось' : 'Инженеров этого направления в таблице нет'}</p>`}</div>
      ${btn(`data-dsend="${t.num}" ${pick ? '' : 'disabled'}`, busy ? 'Отправляю…' : pick ? '🚗 Отправить на выезд: ' + esc(pick) : 'Выберите инженера', 'main')}<button class="link" data-shut>Отмена</button>`;
    if (!first && s.html === h) return;
    const y = b.querySelector('.engs') ? b.querySelector('.engs').scrollTop : 0, foc = document.activeElement && document.activeElement.id === 'xq';
    s.html = h; b.innerHTML = h;
    b.querySelector('.engs').scrollTop = y;
    if ($('xq')) { $('xq').value = s.q || ''; if (foc && !first) $('xq').focus(); }
    return;
  }
  if (s.kind === 'x-rhd') h = `<h2>Отправить на проверку?</h2><p class="hint">Заявку получит ${esc(S().duty)}${t.eng ? '. Инженер с неё не снимается.' : ', и она появится в общем чате.'}</p>${btn(`data-dgo="drhd" data-num="${t.num}"`, 'Отправить', 'main')}<button class="link" data-shut>Не отправлять</button>`;
  if (s.kind === 'x-finish') h = `<h2>Закрыть заявку?</h2><p class="hint">Инженер ещё не отметил «Выполнено».${t.fn ? '' : ' В чат уйдёт «Заявка выполнена».'}</p>${btn(`data-dgo="dfinish" data-num="${t.num}"`, 'Закрыть', 'main')}<button class="link" data-shut>Не закрывать</button>`;
  if (s.kind === 'x-fnok') { const d = fnNext(new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' })); h = `<h2>Впишите в таблицу дату следующей замены ФН</h2><p class="big">${d}</p><p class="hint">${esc(place(s.t))}</p><button class="btn" data-dcp="${d}">Скопировать дату</button><p class="hint">Потом откройте заявку в «Закрытых» и нажмите «Внесено в таблицу».</p><button class="btn main" data-shut>Понятно</button>`; }
  if (s.kind === 'x-new') h = '<h2>Новая заявка</h2><button class="btn" data-dform="fn">Замена ФН<br><small>Москва, Восток и область</small></button><button class="btn" data-dform="cli">Заявка клиента на выезд<br><small>Ярославль</small></button><button class="link" data-shut>Отмена</button>';
  if (h) { if (first || s.html !== h) { s.html = h; b.innerHTML = h; } return; }

  // формы рисуем один раз, дальше меняем только подсказки: набранное не сбивается
  if (s.kind === 'x-fn') {
    if (first) {
      const min = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
      b.innerHTML = `<h2>Замена ФН</h2><label>Номер магазина<input id="xshop" inputmode="numeric" autocomplete="off"></label><label>Адрес<input id="xaddr" autocomplete="off"></label><label>Заменить до<input id="xdue" type="date" min="${min}"></label><p class="err" id="xerr" role="alert"></p><button class="btn main" id="xsave" data-dsave-fn>Создать заявку</button><button class="link" data-shut>Отмена</button>`;
      ['xshop', 'xaddr', 'xdue'].forEach(k => { $(k).value = form[k] || ''; });
    }
    $('xsave').disabled = !!busy; $('xsave').textContent = busy ? 'Создаю…' : 'Создать заявку';
    return;
  }
  if (first) {
    b.innerHTML = '<h2>Заявка клиента</h2><div class="cls" id="xcls"></div><label id="xaddrL">Адрес<input id="xaddr2" autocomplete="off"></label><label><span id="xaboutL"></span><textarea id="xabout"></textarea></label><div id="xpar"></div><p class="err" id="xerr" role="alert"></p><button class="btn main" id="xsave" data-dsave-cli></button><button class="link" data-shut>Отмена</button>';
    $('xaddr2').value = form.xaddr2 || ''; $('xabout').value = form.xabout || '';
  }
  const c = form.client || '', parse = parserOf(c), text = $('xabout').value, p = parse ? parse(text) : null;
  const cls = clientsOf().map(x => chip(`data-dclient="${esc(x)}"`, x === c, esc(x))).join('');
  if ($('xcls')._h !== cls) { $('xcls')._h = cls; $('xcls').innerHTML = cls; }
  $('xaddrL').hidden = !!parse; $('xaboutL').textContent = parse ? 'Текст заявки целиком' : 'Что нужно сделать';
  const f = p && text.trim() ? [['Номер', p.num], ['Магазин', p.shop], ['Адрес', p.address], ['Срок', p.dueText && 'до ' + p.dueText], ['Описание', p.about], ['Оборудование', p.gear], ['Контакт', p.who], ['Телефон', p.phone]] : null;
  const miss = f && f.filter(x => !x[1] && !['Контакт', 'Оборудование'].includes(x[0])).map(x => x[0].toLowerCase());
  const par = f ? `<div class="note plain"><b>Разобрано так</b>${f.filter(x => x[1]).map(x => `<p class="f"><span>${x[0]}:</span> ${esc(x[1])}</p>`).join('')}</div>${miss.length ? `<p class="hint">⚠️ Не нашлось: ${miss.join(', ')}</p>` : ''}` : '';
  if ($('xpar')._h !== par) { $('xpar')._h = par; $('xpar').innerHTML = par; }
  $('xsave').disabled = !!busy || !c || !(p ? p.about : text.trim()); $('xsave').textContent = busy ? 'Создаю…' : 'Создать заявку';
}

async function create(o, reg) {
  op = op || newOp(); // повтор после обрыва связи не создаст вторую заявку
  busy = 'new'; $('xerr').textContent = ''; refresh();
  const r = await call({ app: 'dcreate', op, ...o });
  busy = '';
  if (!r.ok) { if ($('xerr')) $('xerr').textContent = 'Не создано: ' + r.error; else toast('Не создано: ' + r.error); return refresh(); }
  form = {}; op = ''; shut(); App.kick();
  V = { nav: 'all', reg, seg: 'open' }; term = cli = ''; q = null; keep();
  if (r.num) { open = jump = r.num; look(r.num); }
  toast(r.num ? `Заявка ${r.num} создана. Теперь назначьте инженера.` : 'Заявка создана');
  refresh();
}
function saveFn() {
  const shop = $('xshop').value.replace(/\D/g, '').replace(/^0+/, ''), address = $('xaddr').value.trim(), v = $('xdue').value, d = v.split('-').map(Number);
  const bad = (id, text) => { $('xerr').textContent = text; $(id).focus(); };
  if (!shop) return bad('xshop', 'Впишите номер магазина');
  if (!address) return bad('xaddr', 'Впишите адрес');
  if (d.length < 3 || v < $('xdue').min) return bad('xdue', 'Выберите, до какого числа заменить. Прошедшая дата не подойдёт');
  create({ reg: 'msk', client: 'Замена ФН', about: 'Заменить ФН в магазине ' + shop, address, ext: { shop: 'Магазин ' + shop, due: Date.UTC(d[0], d[1] - 1, d[2], 20, 59) } }, '');
}
function saveCli() {
  const c = form.client, parse = parserOf(c), p = parse && parse($('xabout').value);
  create(p ? { client: c, address: p.address, about: p.about, ext: { num: p.num, shop: p.shop, who: p.who, phone: p.phone, mail: p.mail, due: p.due, gear: p.gear, service: p.service } } : { client: c, address: $('xaddr2').value.trim(), about: $('xabout').value.trim() }, 'yar');
}

// ── нажатия ──
const keep = () => mem.set('dv', JSON.stringify(V));
function put(text) { // буфер обмена: внутри приложения обычный способ недоступен
  const a = document.createElement('textarea'); a.value = text; a.readOnly = true; a.style.cssText = 'position:fixed;top:0;left:0;opacity:0;min-height:0;height:1px'; document.body.append(a); a.select(); a.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch (e) { /* не вышло */ } a.remove();
  toast(ok ? 'Скопировано' : 'Не удалось скопировать');
}
function click(e) {
  const q1 = a => { const x = e.target.closest('[data-' + a + ']'); return x && !x.disabled ? x : null; }, up = () => { refresh(); $('list').scrollTop = 0; };
  let x;
  if (e.target.closest('#find')) { q = q == null ? '' : null; open = ''; refresh(); return true; }
  if (e.target.closest('#plus')) { show({ kind: 'x-new' }); return true; }
  if ((x = q1('dn'))) { V.nav = x.dataset.dn; q = null; open = ''; keep(); up(); return true; }
  if ((x = q1('dreg'))) { V.reg = x.dataset.dreg; term = cli = ''; keep(); up(); return true; }
  if ((x = q1('dseg'))) { V.seg = x.dataset.dseg; term = cli = ''; keep(); up(); return true; }
  if ((x = q1('dterm'))) { term = term === x.dataset.dterm ? '' : x.dataset.dterm; up(); return true; }
  if ((x = q1('dcli'))) { cli = x.dataset.dcli; up(); return true; }
  if (q1('dseen')) { data().all.forEach(t => seenSet.add(t.num)); keepSeen(); refresh(); return true; }
  if ((x = q1('open'))) { const n = x.dataset.open; open = open === n ? '' : n; look(n); refresh(); return true; }
  if ((x = q1('deng'))) { pick = ''; show({ kind: 'x-eng', num: x.dataset.deng, was: (find(x.dataset.deng) || {}).eng || '' }); return true; }
  if ((x = q1('dpick'))) { pick = x.dataset.dpick; refresh(); return true; }
  if ((x = q1('dsend'))) { const n = x.dataset.dsend, who = pick; go('dassign', n, { engineer: who, was: kit.sheet().was }, () => 'Отправлено на выезд: ' + who).then(r => { const s = kit.sheet(); if (r && s && s.num === n) shut(); }); return true; }
  if ((x = q1('dask'))) { show({ kind: 'x-' + x.dataset.dask, num: x.dataset.num }); return true; }
  if ((x = q1('dgo'))) { if (kit.sheet()) shut(); act(x.dataset.dgo, x.dataset.num); return true; }
  if ((x = q1('dcp'))) { put(x.dataset.dcp); return true; }
  if ((x = q1('dform'))) { show({ kind: 'x-' + x.dataset.dform }); return true; }
  if ((x = q1('dclient'))) { form.client = x.dataset.dclient; sheet({ kind: 'x-cli' }, false); return true; }
  if (q1('dsave-fn')) { saveFn(); return true; }
  if (q1('dsave-cli')) { saveCli(); return true; }
  if ((x = q1('dshot'))) { view = { num: x.dataset.num, i: +x.dataset.dshot }; drawView(); return true; }
  if (view) {
    if (q1('dclose')) { view = null; drawView(); } else if ((x = q1('dstep'))) step(+x.dataset.dstep);
    else if (q1('dzoom')) { view.zoom = !view.zoom; drawView(); }
    else if (q1('dsave')) { const f = shots.get(`${view.num}/${view.i}/f`), m = f.slice(5, f.indexOf(';')); App.save(`${view.num}_${view.i + 1}.${{ 'image/png': 'png', 'image/webp': 'webp', 'video/mp4': 'mp4', 'application/pdf': 'pdf' }[m] || 'jpg'}`, m, f.slice(f.indexOf(',') + 1)); }
    return !!e.target.closest('#view');
  }
  return false;
}
function input(e) {
  const s = kit.sheet();
  if (e.target.id === 'dq') { q = e.target.value; refresh(); $('list').scrollTop = 0; return true; }
  if (!s || !s.kind.startsWith('x-')) return false;
  if (e.target.id === 'xq') { s.q = e.target.value; sheet(s, false); return true; }
  form[e.target.id] = e.target.value;
  if ($('xerr')) $('xerr').textContent = '';
  if (e.target.id === 'xabout' && !form.client) form.client = guessClient(e.target.value, clientsOf());
  if (s.kind === 'x-cli') sheet(s, false);
  return true;
}
function back() {
  if (view) { view = null; drawView(); return true; }
  if (kit.sheet()) return false;
  if (open) { open = ''; refresh(); return true; }
  if (q != null) { q = null; refresh(); return true; }
  return false;
}
function goTo(num) {
  const t = find(num); if (!t) return;
  V = { nav: 'all', reg: '', seg: t.closed ? 'closed' : 'open' }; term = cli = ''; q = null; open = num; look(num); refresh();
  const el = document.querySelector(`[data-open="${num}"]`); if (el) el.scrollIntoView({ block: 'start' });
}
function reset() { shownTop = shownNav = shownList = ''; seenSet = null; open = ''; q = null; view = null; drawView(); $('dtop').innerHTML = ''; }
return { call, wait, render, click, input, back, sheet, goTo, reset };
};
