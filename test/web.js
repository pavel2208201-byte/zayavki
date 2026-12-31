// То, что в приложении для Android делает сам телефон: память, очередь отправки, камера. Экраны рисует app.js
'use strict';
(() => {
const VERSION = '2.3', LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const URL_ = LOCAL && new URLSearchParams(location.search).get('api') || 'https://script.google.com/macros/s/AKfycbz0_2oh0vH168yHJ4vGw4oXnWgwKB0abm5weFyZe9D9LkFcyOBKEe7pE2sv3rS4Daj-8w/exec';
const $ = id => document.getElementById(id);
const parse = (s, d) => { try { return JSON.parse(s); } catch (e) { return d; } };
const dup = o => JSON.parse(JSON.stringify(o));

// ── память телефона ──
let base = null;
const open = () => new Promise((ok, no) => { const r = indexedDB.open('zayavki', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = (mode, f) => new Promise((ok, no) => { if (!base) return no(new Error('память недоступна')); const t = base.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r && r.result); t.onerror = t.onabort = () => no(t.error); });
const put = (k, v) => tx('readwrite', s => s.put(v, k));
const del = (...ks) => tx('readwrite', s => { ks.forEach(k => s.delete(k)); });
const soft = p => p.catch(e => { problem = String(e && e.message || e); }); // без записи в память работаем дальше, пока страница открыта

let code = '', state = {}, notes = [], known = [], queue = [], small = {}; // small: номер → [{id, off, src}]
let online = true, problem = '', kicked = '', sending = '', fullAt = 0, busy = false, again = false;

async function load() {
  base = await open();
  const all = {};
  await tx("readonly", s => { s.openCursor().onsuccess = e => { const c = e.target.result; if (c) { all[c.key] = c.value; c.continue(); } }; });
  code = all.code || ''; state = all.state || {}; notes = all.notes || []; known = all.known || []; small = all.small || {};
  queue = Object.keys(all).filter(k => k.startsWith('q:')).sort().map(k => all[k]);

}
const key = o => 'q:' + String(o.n).padStart(12, '0');

// ── обмен с сервером ──
async function post(b, ms) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(URL_, { method: 'POST', body: JSON.stringify(b), credentials: 'omit', signal: c.signal });
    if (!r.ok) throw new Error('сервер ответил ошибкой ' + r.status);
    return JSON.parse(await r.text());
  } finally { clearTimeout(t); }
}
class NoCode extends Error {}
const allowed = r => { if (r.auth === false) throw new NoCode(r.error); };

function overlay(all, mine, o) {
  const t = (o.app === 'ask' ? all : mine).find(x => x.num === o.num);
  if (!t) return;
  if (o.app === 'ask') t.asked = !o.off;
  if (o.app === 'photo') { if (o.off) t.offs = (t.offs || 0) + 1; else { t.photos = (t.photos || 0) + 1; t.noact = ''; } }
  if (o.app === 'stage') { const b = o.stage === 'back'; t.stage = b ? 'here' : o.stage; t.stageAt = o.at; if (b) t.result = t.noact = ''; }
  if (o.app === 'done') { if (t.stage !== 'done') t.stageAt = o.at; t.stage = 'done'; t.result = o.text || ''; if (!t.photos) t.noact = o.noact || ''; }
  if (o.app === 'check') { t.want = o.off ? '' : o.text; t.wantNo = false; }
}
function add(o) {
  o = { ...o, op: crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2), at: Date.now(), n: Math.max(0, ...queue.map(x => x.n)) + 1 };
  queue.push(o); soft(put(key(o), o));
  return o;
}
const drop = o => { queue = queue.filter(x => x !== o); return soft(del(key(o))); };

async function flush() {
  const stuck = new Set(); // по этим заявкам что-то не прошло: следующие их действия ждут, порядок важен
  for (const o of queue.slice()) {
    if (!queue.includes(o) || stuck.has(o.num)) continue;
    sending = o.op;
    try {
      const { n, ...b } = o, r = await post({ ...b, code }, o.app === 'photo' ? 150000 : 60000);
      allowed(r);
      if (r.ok) { await drop(o); overlay(state.all || [], state.mine || [], o); state.rev = ''; soft(put('state', state)); }
      else if (r.fatal) {
        await drop(o);
        if (small[o.num]) { small[o.num] = small[o.num].filter(p => p.id !== o.op); soft(put('small', small)); }
        notes.push({ num: o.num, app: o.app, why: r.error || '', text: o.text || '' }); soft(put('notes', notes));
      } else stuck.add(o.num);
    } finally { sending = ''; }
    changed();
  }
}
function accept(r) {
  const was = state.mine || [], all = state.all || [];
  state = r; state.synced = Date.now(); fullAt = Date.now();
  const mine = r.mine || [], nums = mine.map(t => t.num);
  const keep = new Set([...nums, ...queue.map(o => o.num)]);
  if (Object.keys(small).some(n => !keep.has(n))) { Object.keys(small).forEach(n => { if (!keep.has(n)) delete small[n]; }); soft(put('small', small)); }
  const fresh = mine.filter(t => !known.includes(t.num)), say = [];
  fresh.forEach(t => say.push('🆕 Вам назначена заявка\n' + (t.title || t.num).replace(/^Тема:\s*/i, '')));
  mine.forEach(t => { const o = was.find(x => x.num === t.num); if (o && t.check && t.check + t.comment !== o.check + o.comment) say.push({ remote: 'Проверка: решено удалённо', visit: 'Проверка: нужен выезд' }[t.check] || 'Ответ с удалённой проверки'); });
  // диспетчеру, пока страница открыта: новая заявка, просьба, ответ с проверки, выполнено
  if (r.role === 'disp' && all.length) r.all.forEach(t => {
    const o = all.find(x => x.num === t.num), tell = s => say.push(s + '\n' + (t.title || '').replace(/^Тема:\s*/i, '') + '\n' + t.shop);
    if (!o) return t.man ? 0 : tell('🆕 Новая заявка');
    if (t.self && !o.eng && t.eng) tell('🙋 ' + t.eng + ' взял заявку на себя');
    if (t.want && (o.want || {}).at !== t.want.at) tell('🔍 ' + t.eng + ' просит проверить удалённо');
    if (t.stage === 'done' && o.stage !== 'done') tell('✅ ' + t.eng + ' выполнил заявку');
    if (t.check && t.check + t.comment !== o.check + o.comment) tell({ remote: 'Проверка: решено удалённо', visit: 'Проверка: нужен выезд' }[t.check] || 'Ответ с удалённой проверки');
  });
  if (say.length > 3) say.splice(3, say.length, 'И ещё: ' + (say.length - 3));
  known = nums; soft(put('known', known)); soft(put('state', state));
  return say;
}
async function once() {
  if (!code) return;
  try {
    await flush();
    const r = await post({ app: 'sync', d: 1, code, rev: Date.now() - fullAt > 600000 ? '' : state.rev || '' }, 40000);
    allowed(r);
    if (!r.ok) throw new Error(r.error || 'сервер не ответил');
    if (!code) return; // успели выйти
    let say = [];
    if (r.same) { state.at = r.at; state.synced = Date.now(); } else say = accept(r);
    online = true; problem = ''; changed();
    if (say.length) window.toast(say.join('\n\n'));
  } catch (e) {
    if (e instanceof NoCode) { kicked = e.message; code = ''; soft(del('code')); } else { online = false; problem = e.message; }
    changed();
  }
}
let timer = 0, fails = 0;
async function kick() {
  clearTimeout(timer);
  if (busy) { again = true; return; }
  busy = true;
  try { do { again = false; await once(); } while (again && code && online); } finally { busy = false; }
  fails = online ? 0 : fails + 1;
  // свёрнутая страница не работает, поэтому и сервер зря не спрашиваем
  if (!document.hidden && code) timer = setTimeout(kick, queue.length ? Math.min(20000, 10000 * Math.max(1, fails)) : 30000);
}
const changed = () => window.refresh && window.refresh();

// ── фото ──
let shotFor = '';
const size = (img, max, q) => { const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height); const d = c.toDataURL('image/jpeg', q); c.width = c.height = 0; return d; };
const image = f => new Promise((ok, no) => { const r = new FileReader(); r.onerror = () => no(r.error); r.onload = () => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('не картинка')); i.src = r.result; }; r.readAsDataURL(f); });
async function photos(files) {
  const off = shotFor.endsWith('|off'), num = shotFor.replace(/\|off$/, '');
  let bad = 0, good = 0;
  for (const f of files) {
    try {
      const i = await image(f), big = size(i, 2000, 0.85), o = add({ app: 'photo', num, ...(off ? { off: true } : {}), data: big.slice(big.indexOf(',') + 1) });
      (small[num] = small[num] || []).push({ id: o.op, off, src: size(i, 240, 0.7) }); soft(put('small', small));
      good++; changed();
    } catch (e) { bad++; }
  }
  if (good) { window.toast(online ? (good > 1 ? 'Отправляю фото: ' + good : 'Отправляю фото') : 'Фото сохранено, уйдёт при появлении связи'); kick(); }
  if (bad) window.toast('Не удалось прочитать фото: ' + bad);
}
for (const id of ['shot', 'pick']) $(id).addEventListener('change', async e => { const l = [...e.target.files]; if (l.length) await photos(l); e.target.value = ''; });
const choose = (id, num) => { shotFor = num; $(id).click(); };
const go = (href, tab) => { const a = document.createElement('a'); a.href = href; if (tab) { a.target = '_blank'; a.rel = 'noopener'; } a.click(); };

// ── то, что зовёт app.js ──
const dark = matchMedia('(prefers-color-scheme:dark)');
window.App = {
  state() {
    const v = dup({ ...state, all: state.all || [], mine: state.mine || [] }), wait = {};
    queue.forEach(o => { wait[o.num] = (wait[o.num] || 0) + 1; overlay(v.all, v.mine, o); });
    v.mine.forEach(t => { t.pics = (small[t.num] || []).map(p => ({ ...p, wait: queue.some(o => o.op === p.id) })); });
    return JSON.stringify({ ...v, ready: !!code, online, problem, synced: state.synced || 0, wait, queue: queue.length, notes, dark: dark.matches, version: VERSION + ' для браузера', kicked, upd: '', battery: true, notify: true, web: true });
  },
  opened: () => '',
  async login(c) {
    let err = '';
    try {
      const r = await post({ app: 'sync', d: 1, code: c }, 40000);
      if (!r.ok) err = r.error || 'Сервер не ответил, попробуйте ещё раз';
      else { code = c; kicked = ''; online = true; known = (r.mine || []).map(t => t.num); await soft(put('code', code)); accept(r); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); }
    } catch (e) { err = 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'; }
    window.loggedIn(err); if (!err) kick();
  },
  logout() { code = ''; state = {}; notes = []; known = []; queue = []; small = {}; kicked = ''; clearTimeout(timer); soft(tx('readwrite', s => s.clear())); changed(); hint(); },
  act(json) { add(JSON.parse(json)); kick(); return ''; },
  camera: n => choose('shot', n),
  gallery: n => choose('pick', n),
  dropPhoto(id) {
    const o = queue.find(x => x.op === id);
    if (!o || sending === id) return false;
    drop(o); small[o.num] = (small[o.num] || []).filter(p => p.id !== id); soft(put('small', small));
    return true;
  },
  clearNotes() { notes = []; soft(del('notes')); },
  async call(id, json) { let r; try { r = await post({ ...JSON.parse(json), d: 1, code }, 150000); } catch (e) { r = { ok: false, error: 'нет связи с сервером. Проверьте интернет и повторите' }; } window.got(id, r); },
  kick: () => kick(),
  // карта: точку адреса ищет сам телефон, место спрашиваем только по кнопке «Маршрут»
  async geo(id, q) {
    let r; try { const a = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=ru&accept-language=ru&q=' + encodeURIComponent(q)); r = a.ok ? await a.json() : { ok: false }; } catch (e) { r = { ok: false }; }
    window.got(id, r);
  },
  where(id) {
    if (!navigator.geolocation) return window.got(id, { ok: false });
    navigator.geolocation.getCurrentPosition(p => window.got(id, { lat: p.coords.latitude, lon: p.coords.longitude }), () => window.got(id, { ok: false }), { timeout: 15000, maximumAge: 300000 });
  },
  route: u => go(u, true),
  async save(name, mime, data) {
    const f = new File([Uint8Array.from(atob(data), c => c.charCodeAt(0))], name, { type: mime });
    try { if (navigator.canShare && navigator.canShare({ files: [f] })) return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; }
    const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  },
  update() { fullAt = 0; kick(); newer(true); },
  install() {}, battery() {}, notifySettings() {},
  dial: n => go('tel:' + n.replace(/[^\d+]/g, '')),
  map: a => go('https://yandex.ru/maps/?text=' + encodeURIComponent(a), true)
};

// ── экран «Домой»: у иконки своя память, поэтому код вводят уже в ней ──
const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), icon = navigator.standalone || matchMedia('(display-mode:standalone)').matches;
function hint() {
  const safari = ios && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|YaBrowser|YaApp|GSA/.test(ua);
  $('home').hidden = !ios || icon;
  $('home').innerHTML = safari ? '<b>Сначала поставьте «Заявки» на экран</b><ol><li>Нажмите «Поделиться» (квадрат со стрелкой вверх).</li><li>Выберите «На экран „Домой“».</li><li>Откройте «Заявки» с экрана и введите код там.</li></ol><p>В иконке код запомнится. Здесь айфон может его забыть.</p>'
    : '<b>Откройте эту страницу в Safari</b><p>Тогда «Заявки» можно поставить на экран телефона, и код запомнится.</p>';
}

// ── новая версия страницы: перезагружаем, когда ничего не заполняют и не отправляют ──
let askedAt = Date.now();
async function newer(now) {
  if (!now && Date.now() - askedAt < 30 * 60000) return;
  askedAt = Date.now();
  try {
    const v = (await (await fetch('version.txt?' + askedAt, { cache: 'no-store' })).text()).trim();
    if (/^\d+\.\d+$/.test(v) && v !== VERSION && !busy && $('sheet').hidden && sessionStorage.getItem('was') !== v) { sessionStorage.setItem('was', v); location.reload(); }
  } catch (e) { /* нет связи */ }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else { changed(); kick(); newer(); } });
addEventListener('online', () => kick());
addEventListener('pageshow', e => { if (e.persisted) kick(); });
dark.addEventListener ? dark.addEventListener('change', changed) : dark.addListener(changed);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

load().catch(e => { problem = String(e && e.message || e); }).then(() => {
  hint();
  const s = document.createElement('script');
  s.src = 'app.js'; s.onload = () => kick();
  document.body.append(s);
});
})();
