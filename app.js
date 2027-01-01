'use strict';
(() => {
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mem = { get: k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (e) { /* не критично */ } } };
const NAV = document.querySelector('nav').innerHTML;
let wasBoss = false, S = {}, tab = 'mine', open = { all: '', mine: '' }, sheet = null, shown = '';

const STAGE = { go: ['go', '🚗 Еду'], here: ['go', '📍 На месте'], done: ['good', '✅ Выполнено'] };
const hhmm = ms => new Date(ms).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const when = ms => new Date(ms).toDateString() === new Date().toDateString() ? hhmm(ms) : new Date(ms).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }) + ', ' + hhmm(ms);
const isFn = num => /^МСК-/.test(num); // замена ФН: прикладывают чеки и акты
const ZONE = { ver: ['Москва', 'Москве'], vost: ['Москва Восток', 'Москве Восток'], mo: ['Московская область', 'Московской области'] }, zone = i => (ZONE[S.area] || ['Ярославль', 'Ярославлю'])[i];
const isMan = t => !!t.easy; // клиент, для которого достаточно нажать «Выполнено», без актов и текста
const bare = s => String(s || '').replace(/^Тема:\s*/i, '');

function left(due) {
  if (!due) return ['', '', 'без срока'];
  const m = Math.round((due - Date.now()) / 60000), a = Math.abs(m), d = Math.floor(a / 1440), h = Math.floor(a % 1440 / 60), x = a % 60;
  const t = d ? d + ' д ' + h + ' ч' : h ? h + ' ч ' + x + ' м' : x + ' м';
  return [m < 60 ? 'hot' : m < 120 ? 'warm' : '', m < 60 ? '🔥 ' : m < 120 ? '⏳ ' : '', m < 0 ? 'Просрочена на ' + t : 'Осталось ' + t];
}

// Общее: шапка карточки и описание заявки
function top(t, x, tags, on = open[tab] === t.num, no = '') {
  const l = left(x.due);
  return `<button class="top" data-open="${t.num}" aria-expanded="${on}"><span class="ic">${gear.img(x.title || t.title, x.about, x.diag)}</span><span><span class="t">${esc(bare(x.title || t.title))}</span>${no ? `<span class="no">${esc(no)}</span>` : ''}<span class="m">${esc([x.shop, x.street, x.city].filter(Boolean).join(', '))}</span>
    <span class="tags">${tags.map(g => `<span class="tag ${g[0]}">${esc(g[1])}</span>`).join('')}${x.due && t.stage !== 'done' ? `<span class="tag ${l[0]}">${l[1] + l[2]}</span>` : ''}</span></span></button>`;
}
function about(t, x) {
  const addr = [x.city, x.street].filter(Boolean).join(', '), same = bare(x.about).replace(/[.\s]+$/, '').toLowerCase() === bare(x.title).replace(/[.\s]+$/, '').toLowerCase();
  let h = `<h3>Заявка</h3><p>№ ${esc(t.num)}${x.due ? ', решить до ' + when(x.due) : ''}</p>`;
  if (x.about && !same) h += `<h3>Описание</h3><p class="say">${esc(x.about)}</p>`;
  (x.fields || []).forEach(f => { h += `<p class="f"><span>${esc(f[0])}:</span> ${esc(f[1])}</p>`; });
  if (x.diag || x.note) h += `<h3>Диагноз техподдержки</h3><p class="say">${esc([x.diag, x.note].filter(Boolean).join('\n'))}</p>`;
  if (!x.title && t.text) h += `<p class="say">${esc(t.text)}</p>`; // подробностей с компьютера диспетчера нет: показываем текст, с которым назначили
  if (x.who) h += `<h3>Контакт</h3><p>${esc(x.who)}</p>`;
  if (x.phone || addr) h += `<div class="two">${x.phone ? `<button class="btn" data-dial="${esc(x.phone)}">📞 Позвонить</button>` : ''}${addr ? `<button class="btn" data-map="${esc(addr)}">🗺️ Маршрут</button>` : ''}</div>`;
  return h;
}

function cardAll(t) {
  const on = open.all === t.num, me = t.eng && t.eng === S.me, tags = [];
  if (me) tags.push(['good', '🧰 На мне']); else if (t.eng) tags.push(['', (t.stage === 'done' ? '✅ ' : '👷 ') + t.eng]);
  else if (t.asked) tags.push(['go', '⏳ Назначаю на вас']);
  if (t.check === 'wait') tags.push(['', '🔍 На удалённой проверке']); else if (t.check === 'remote') tags.push(['good', '✅ Решена удалённо']);
  if (t.reg === 'msk' && t.z === '') tags.push(['warm', '❓ Магазин не распределён']);
  let act = '';
  if (on) {
    if (me) act = `<button class="btn main" data-tomine="${t.num}">Открыть в «Заявки на мне»</button>`;
    else if (t.eng) act = `<p class="hint">Заявка уже назначена: ${esc(t.eng)}.</p>`;
    else if (t.check === 'remote') act = '<p class="hint">Заявку решили удалённо, выезд не нужен.</p>';
    else if (t.asked) act = `<div class="note"><b>⏳ Назначаю заявку на вас</b>${S.online ? 'Сейчас она появится в «Заявки на мне».' : 'Нет связи. Как только она появится, заявка назначится на вас, если её не возьмёт другой.'}</div>`;
    else act = `<button class="btn main" data-ask="${t.num}">🙋 Назначить на меня</button>`;
  }
  return `<article class="card ${t.eng ? '' : left(t.due)[0]}">${top(t, t, tags)}${on ? `<div class="body">${about(t, t)}<div class="acts">${act}</div></div>` : ''}</article>`;
}

function cardMine(t) {
  const x = t.info || {}, on = open.mine === t.num, g = isMan(t) && t.stage !== 'done' ? null : STAGE[t.stage], tags = [g ? [g[0], g[1] + (t.stageAt ? ' с ' + hhmm(t.stageAt) : '').replace(' с ', t.stage === 'done' ? ' в ' : ' с ')] : isMan(t) ? ['go', '🧰 В работе'] : ['warm', '🆕 Новая']];
  if (t.photos) tags.push(['', '📎 ' + t.photos]);
  if (t.offs) tags.push(['', (isFn(t.num) ? '📎 Чеки и акты: ' : '📄 Акт замены: ') + t.offs]);
  if (t.want) tags.push(['warm', '🙋 Просьба проверить']); else if (t.onCheck) tags.push(['', '🔍 На удалённой проверке']);
  if ((S.wait || {})[t.num]) tags.push(['warm', '⏱ Ждёт отправки']);
  if (!on) return `<article class="card ${t.stage === 'done' ? '' : left(x.due)[0]}">${top(t, x, tags)}</article>`;
  let a = '';
  if (t.comment) a += `<div class="note"><b>${{ remote: '✅ Решено удалённо', visit: '🧰 Нужен выезд' }[t.check] || '🔍 Удалённый специалист'}</b>${esc(t.comment)}${t.checker ? `<br><small>${esc(t.checker)}</small>` : ''}</div>`;
  if (t.want) a += `<div class="note"><b>🙋 Вы попросили проверить удалённо</b>${esc(t.want)}</div>`;
  else if (t.onCheck) a += `<div class="note"><b>🔍 На удалённой проверке</b>${t.checker ? 'Проверяет ' + esc(t.checker) + '. ' : ''}Ответ появится здесь.</div>`;
  else if (t.wantNo && t.stage !== 'done') a += '<div class="note"><b>Проверка не нужна</b>Так решил диспетчер.</div>';
  if (t.stage === 'done' && t.result) a += `<div class="note"><b>💬 Что сделано</b>${esc(t.result)}</div>`;
  if (t.noact) a += `<div class="note warm"><b>⚠️ Без акта</b>${esc(t.noact)}</div>`;
  if ((t.pics || []).length) a += `<div class="pics">${t.pics.map(p => `<div class="pic ${p.wait ? 'wait' : ''}"><img src="${esc(p.src)}" alt="${p.off ? 'Акт замены' : 'Фото'}"><em>${p.wait ? 'ждёт' : p.off && !isFn(t.num) ? 'акт замены' : 'отправлено'}</em>${p.wait ? `<button data-drop="${esc(p.id)}" aria-label="Убрать фото">×</button>` : ''}</div>`).join('')}</div>`;
  const seen = (t.pics || []).length, rest = t.photos + (t.offs || 0) - seen;
  if (rest > 0) a += `<p class="hint">${seen ? 'Ещё фото отправлено раньше: ' : 'Фото уже отправлено: '}${rest}</p>`;
  const pics = `<button class="btn" data-pics="${t.num}">📷 ${t.photos ? 'Добавить фото' : 'Приложить фото и акты'}</button>`;
  // акт замены — по желанию, у клиентов без обязательных актов
  const off = isMan(t) ? `<button class="btn" data-offs="${t.num}">${isFn(t.num) ? '📷 ' + (t.offs ? 'Добавить чеки и акты' : 'Приложить чеки и акты') : '📄 ' + (t.offs ? 'Добавить акт замены' : 'Акт замены оборудования')}</button>` : '';
  a += '<div class="acts">';
  if (isMan(t)) a += t.stage === 'done' ? `<p class="hint">Диспетчер видит, что заявка выполнена. Больше ничего не нужно.</p>${off}<button class="link" data-stage="back" data-num="${t.num}">Вернуть в работу</button>`
    : `<button class="btn main" data-finish="${t.num}">✅ Выполнено</button>${off}`;
  else if (t.stage === 'done') a += pics + off + `<button class="btn" data-done="${t.num}">✏️ Изменить текст</button><button class="link" data-stage="back" data-num="${t.num}">Вернуть в работу</button>`;
  else {
    if (!t.stage) a += `<button class="btn main" data-stage="go" data-num="${t.num}">🚗 Еду</button>`;
    if (t.stage !== 'here') a += `<button class="btn ${t.stage === 'go' ? 'main' : ''}" data-stage="here" data-num="${t.num}">📍 На месте</button>`;
    a += pics + off + `<button class="btn ${t.stage === 'here' ? 'main' : ''}" data-done="${t.num}">✅ Выполнено</button>`;
  }
  if (t.stage !== 'done' && !t.onCheck && !/^(Я|МСК|CSI|РБС)-/.test(t.num)) a += t.want ? `<button class="link" data-uncheck="${t.num}">Отозвать просьбу проверить</button>` : `<button class="btn" data-check="${t.num}">🔍 Просьба удалённо проверить</button>`;
  return `<article class="card ${t.stage === 'done' ? '' : left(x.due)[0]}">${top(t, x, tags)}<div class="body">${a}</div>${about(t, x)}</div></article>`;
}

function render() {
  document.documentElement.dataset.theme = S.dark === false ? 'light' : 'dark';
  $('login').hidden = !!S.ready; $('app').hidden = !S.ready;
  if (!S.ready) { if (S.kicked) $('why').textContent = S.kicked + ' Неотправленное сохранено и уйдёт после входа.'; $('sheet').hidden = true; sheet = null; return; }
  const boss = S.role === 'disp';
  if (boss !== wasBoss) { wasBoss = boss; disp.reset(); shown = ''; if (!boss) document.querySelector('nav').innerHTML = NAV; }
  document.body.classList.toggle('boss', boss);
  $('dtop').hidden = $('find').hidden = $('plus').hidden = !boss;
  const all = S.all || [], mine = S.mine || [], by = (a, b) => (a.due || 9e15) - (b.due || 9e15);
  if (!boss) {
  const work = mine.filter(t => t.stage !== 'done').length;
  $('title').textContent = tab === 'all' ? 'Все заявки, ' + zone(0) : 'Заявки на мне';
  $('nall').textContent = all.length || ''; $('nmine').textContent = work || ''; $('nmine').className = work ? 'hot' : '';
  document.querySelectorAll('nav button').forEach(b => { b.className = b.dataset.tab === tab ? 'on' : ''; b.setAttribute('aria-pressed', b.dataset.tab === tab); });
  }
  $('sync').className = S.online ? '' : 'bad';
  $('sync').textContent = S.online ? (S.synced ? 'Обновлено ' + when(S.synced) : 'Загружаю…') : 'Нет связи. Показано на ' + (S.synced ? when(S.synced) : '—');
  let bar = '';
  (S.notes || []).forEach(n => { bar += `<div class="msg"><b>Заявка ${esc(n.num)}: ${{ ask: 'не назначена на вас', stage: 'этап не отмечен', photo: 'фото не принято', done: 'не отмечена выполненной', check: 'просьба проверить не принята' }[n.app] || 'не принято'}</b>\n${esc(n.why)}${n.text ? '\nВаш текст: ' + esc(n.text) : ''}</div>`; });
  if (bar) bar = bar.replace(/<\/div>$/, '\n<button data-notes>Понятно</button></div>');
  if (!S.online && S.queue) bar += `<div class="msg">Ждёт отправки: ${S.queue}. ${S.web ? 'Как появится связь, откройте «Заявки»: всё уйдёт само.' : 'Уйдёт само, когда появится связь. Приложение можно закрыть.'}</div>`;
  if ((boss || tab === 'all') && S.at && Date.now() - S.at > 20 * 60000) bar += `<div class="msg">Список от ${when(S.at)}. Он обновляется, пока на компьютере диспетчера открыта программа.</div>`;
  if (S.upd) bar = `<div class="msg upd"><b>🆕 Вышла версия ${esc(S.upd)}</b>\n${S.updWhy ? esc(S.updWhy) : 'Обновление уже скачано. Код вводить снова не нужно.'}\n<button data-install>Обновить</button></div>` + bar;
  if (!S.battery && S.bg !== false && !mem.get('batt')) bar += '<div class="msg">Чтобы заявки приходили без опозданий, снимите ограничение батареи.\n<button data-batt="1">Разрешить</button><button data-batt="0">Не сейчас</button></div>';
  if (!S.notify && !mem.get('ntf')) bar += '<div class="msg">Уведомления выключены: о новой заявке телефон не сообщит.\n<button data-ntf="1">Включить</button><button data-ntf="0">Не нужно</button></div>';
  if ($('bar').innerHTML !== bar) $('bar').innerHTML = bar;
  if (boss) return disp.render(() => { if (sheet) drawSheet(false); });
  let h;
  if (tab === 'all') h = all.slice().sort((a, b) => !!a.eng - !!b.eng || by(a, b)).map(cardAll).join('') || `<p class="empty">Открытых заявок по ${zone(1)} нет</p>`;
  else h = mine.slice().sort((a, b) => (a.stage === 'done') - (b.stage === 'done') || by(a.info || {}, b.info || {})).map(cardMine).join('') || '<p class="empty">На вас заявок нет.<br>Свободные смотрите во вкладке «Все заявки»: там можно назначить заявку на себя.</p>';
  if (shown !== tab + h) { shown = tab + h; $('list').innerHTML = h; }
  if (sheet) drawSheet(false);
}

function refresh() { try { S = JSON.parse(App.state()); } catch (e) { return; } render(); map.render(); }
function act(o, ok) { const e = App.act(JSON.stringify(o)); if (e) return toast(e); if (ok) toast(ok); refresh(); }
function toast(t) { const el = $('toast'); el.textContent = t; el.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => { el.className = ''; }, 3500); }
function openMine(num) { if (S.role === 'disp') return disp.goTo(num); tab = 'mine'; if (num) open.mine = num; refresh(); $('list').scrollTop = 0; const el = document.querySelector(`[data-open="${num}"]`); if (el) el.scrollIntoView({ block: 'start' }); }

// ── нижняя панель: фото, «выполнено», меню ──
function show(s) { sheet = s; $('sheet').hidden = false; drawSheet(true); }
function shut() { sheet = null; $('sheet').hidden = true; }
const mineOf = num => (S.mine || []).find(t => t.num === num);

function drawSheet(first) {
  if (sheet.kind.startsWith('x-')) return disp.sheet(sheet, first);
  const t = sheet.num && mineOf(sheet.num);
  if (sheet.num && !t) { shut(); return toast('Эта заявка уже не на вас'); }
  let h = '';
  if (sheet.kind === 'pics') h = `<h2>Фото и акты</h2><p class="hint">Можно несколько. Они сразу уйдут диспетчеру, а без связи — когда она появится.</p><button class="btn main" data-camera="${t.num}">📷 Сфотографировать</button><button class="btn" data-gallery="${t.num}">🖼️ Выбрать из галереи</button><button class="link" data-shut>Отмена</button>`;
  if (sheet.kind === 'offs') h = `<h2>${isFn(t.num) ? 'Чеки и акты' : 'Акт замены оборудования'}</h2><p class="hint">${isFn(t.num) ? 'Можно несколько фото. Они уйдут диспетчеру и в чат замены ФН.' : 'Можно несколько фото. Диспетчер увидит, что это акт замены.'}</p><button class="btn main" data-camera="${t.num}|off">📷 Сфотографировать</button><button class="btn" data-gallery="${t.num}|off">🖼️ Выбрать из галереи</button><button class="link" data-shut>Отмена</button>`;
  if (sheet.kind === 'check') h = `<h2>Удалённая проверка</h2><p class="hint">Напишите, что нужно проверить. Диспетчер увидит просьбу и передаст её удалённому специалисту.</p><textarea id="ask" placeholder="Что проверить" aria-label="Что проверить"></textarea><button class="btn main" id="askgo" data-askgo="${t.num}">Отправить диспетчеру</button><button class="link" data-shut>Отмена</button>`;
  if (sheet.kind === 'menu') h = `<h2>${esc(S.me)}</h2><p class="hint">Версия ${esc(S.version)}</p>${S.bg == null ? '' : `<button class="sw" data-bg="${S.bg ? 0 : 1}" role="switch" aria-checked="${!!S.bg}"><span><b>Работать в фоне</b><small>${S.bg ? (S.role === 'disp' ? 'Телефон сообщит о новых заявках, сроках и ответах, даже если приложение закрыто' : 'О новой заявке телефон сообщит, даже если приложение закрыто') : S.role === 'disp' ? 'Приложение работает, только пока открыто. Закрытое оно ни о чём не сообщит' : 'Приложение работает, только пока открыто. О новых заявках напишет бот в Телеграме'}</small></span><i></i></button>`}${S.battery || S.bg === false ? '' : '<button class="btn" data-batt="1">Снять ограничение батареи</button><p class="hint">Без этого заявки могут приходить с опозданием.</p>'}${S.notify ? '' : '<button class="btn" data-ntf="1">Включить уведомления</button>'}<button class="btn" data-update>Обновить сейчас</button><button class="btn" data-exit>Выйти</button><button class="link" data-shut>Закрыть</button>`;
  if (sheet.kind === 'exit') h = `<h2>Выйти из приложения?</h2><p class="hint">${S.queue ? 'Не отправлено действий и фото: ' + S.queue + '. При выходе они пропадут.' : 'Чтобы войти снова, понадобится личный код.'}</p><button class="btn" data-exitgo>Выйти</button><button class="btn main" data-shut>Остаться</button>`;
  if (sheet.kind === 'done') {
    const need = !t.photos;
    h = `<h2>${t.stage === 'done' ? 'Изменить текст' : 'Заявка выполнена'}</h2><p class="hint">Этот текст пойдёт в закрытие заявки.</p><textarea id="txt" placeholder="Что сделано" aria-label="Что сделано"></textarea>
      ${need ? (sheet.noact ? '<textarea id="why2" placeholder="Почему акта не будет" aria-label="Почему акта не будет" style="min-height:70px"></textarea>' : `<div class="note warm"><b>📎 Нет ни одного фото</b>Приложите акт или укажите, почему его не будет.</div><div class="two" style="margin-top:12px"><button class="btn" data-camera="${t.num}">📷 Снять акт</button><button class="btn" data-noact>Акта не будет</button></div><button class="link" data-gallery="${t.num}">Выбрать из галереи</button>`) : `<p class="hint">📎 Фото приложено: ${t.photos}</p>`}
      <button class="btn main" id="send" data-send="${t.num}">${t.stage === 'done' ? 'Сохранить' : 'Отправить диспетчеру'}</button><button class="link" data-shut>Отмена</button>`;
  }
  if (!first && sheet.html === h) return; // не трогаем поле, пока в нём пишут
  const keep = { txt: $('txt') && $('txt').value, why2: $('why2') && $('why2').value, f: document.activeElement && document.activeElement.id };
  sheet.html = h; $('box').innerHTML = h;
  if (sheet.kind === 'check') { $('ask').value = mem.get('q' + t.num); $('askgo').disabled = !$('ask').value.trim(); if (first) $('ask').focus(); return; }
  if (sheet.kind !== 'done') return;
  $('txt').value = keep.txt != null && !first ? keep.txt : mem.get('d' + t.num) || t.result || '';
  if ($('why2')) $('why2').value = (!first && keep.why2) || mem.get('n' + t.num) || t.noact || '';
  if (keep.f === 'txt' || keep.f === 'why2') { if ($(keep.f)) $(keep.f).focus(); }
  check();
}
function check() { const b = $('send'); if (!b) return; const t = mineOf(sheet.num); b.disabled = !$('txt').value.trim() || !(t.photos || ($('why2') && $('why2').value.trim())); }
document.addEventListener('input', e => {
  if (S.role === 'disp' && disp.input(e)) return;
  if (!sheet || !sheet.num) { if (e.target.id === 'code') { const v = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); e.target.value = v.length > 4 ? v.slice(0, 4) + '-' + v.slice(4) : v; } return; }
  if (e.target.id === 'ask') { mem.set('q' + sheet.num, e.target.value); $('askgo').disabled = !e.target.value.trim(); return; }
  if (e.target.id === 'txt') mem.set('d' + sheet.num, e.target.value);
  if (e.target.id === 'why2') mem.set('n' + sheet.num, e.target.value);
  check();
});

function enter() {
  const c = $('code').value.trim();
  if (c.length < 9) { $('lerr').textContent = 'В коде 8 букв и цифр'; return; }
  $('lerr').textContent = ''; $('enter').disabled = true; $('enter').textContent = 'Проверяю…';
  App.login(c);
}
function loggedIn(err) {
  $('enter').disabled = false; $('enter').textContent = 'Войти'; $('lerr').textContent = err;
  if (!err) { $('code').value = ''; $('code').blur(); tab = 'mine'; refresh(); if (!(S.mine || []).length) { tab = 'all'; render(); } }
}
$('enter').addEventListener('click', enter);
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') enter(); });

document.addEventListener('click', e => {
  const q = a => { const x = e.target.closest('[data-' + a + ']'); return x && !x.disabled ? x : null; };
  let x;
  if (map.click(e)) return;
  if (S.role === 'disp' && disp.click(e)) return;
  if ((x = q('tab'))) { if (tab === x.dataset.tab) $('list').scrollTop = 0; else { tab = x.dataset.tab; render(); $('list').scrollTop = 0; } return; }
  if (e.target.closest('#menu')) return show({ kind: 'menu' });
  if ((x = q('open'))) { const n = x.dataset.open; open[tab] = open[tab] === n ? '' : n; return render(); }
  if ((x = q('ask'))) return act({ app: 'ask', num: x.dataset.ask }, S.online ? 'Берёте заявку: ' + (t => t ? [t.shop, t.street].filter(Boolean).join(', ') : x.dataset.ask)((S.all || []).find(t => t.num === x.dataset.ask)) : 'Нет связи. Назначу, когда появится');
  if ((x = q('tomine'))) return openMine(x.dataset.tomine);
  if ((x = q('stage'))) return act({ app: 'stage', num: x.dataset.num, stage: x.dataset.stage }, { go: 'Диспетчер увидит, что вы едете', here: 'Диспетчер увидит, что вы на месте', back: 'Заявка снова в работе' }[x.dataset.stage]);
  if ((x = q('check'))) return show({ kind: 'check', num: x.dataset.check });
  if ((x = q('uncheck'))) return act({ app: 'check', num: x.dataset.uncheck, off: true }, 'Просьба отозвана');
  if ((x = q('askgo'))) {
    const n = x.dataset.askgo, err = App.act(JSON.stringify({ app: 'check', num: n, text: $('ask').value.trim() }));
    if (err) return toast(err);
    mem.set('q' + n, ''); shut(); toast(S.online ? 'Просьба отправлена диспетчеру' : 'Сохранено, уйдёт при появлении связи'); return refresh();
  }
  if ((x = q('finish'))) return act({ app: 'done', num: x.dataset.finish, text: '', noact: '' }, S.online ? 'Готово, диспетчер увидит' : 'Сохранено, уйдёт при появлении связи');
  if ((x = q('pics'))) return show({ kind: 'pics', num: x.dataset.pics });
  if ((x = q('offs'))) return show({ kind: 'offs', num: x.dataset.offs });
  if ((x = q('done'))) return show({ kind: 'done', num: x.dataset.done });
  if ((x = q('camera'))) { App.camera(x.dataset.camera); if (sheet && sheet.kind !== 'done') shut(); return; }
  if ((x = q('gallery'))) { App.gallery(x.dataset.gallery); if (sheet && sheet.kind !== 'done') shut(); return; }
  if (q('noact')) { sheet.noact = true; drawSheet(false); $('why2').focus(); return; }
  if ((x = q('send'))) {
    const n = x.dataset.send, o = { app: 'done', num: n, text: $('txt').value.trim(), noact: $('why2') ? $('why2').value.trim() : '' };
    const err = App.act(JSON.stringify(o));
    if (err) return toast(err);
    mem.set('d' + n, ''); mem.set('n' + n, ''); shut(); toast(S.online ? 'Отправлено диспетчеру' : 'Сохранено, уйдёт при появлении связи'); return refresh();
  }
  if ((x = q('drop'))) { toast(App.dropPhoto(x.dataset.drop) ? 'Фото убрано' : 'Это фото уже отправляется'); return refresh(); }
  if ((x = q('dial'))) return App.dial(x.dataset.dial);
  if ((x = q('map'))) return App.map(x.dataset.map);
  if (q('notes')) { App.clearNotes(); return refresh(); }
  if ((x = q('install'))) return App.install();
  if ((x = q('bg'))) return App.background(x.dataset.bg === '1');
  if ((x = q('batt'))) { if (x.dataset.batt === '1') App.battery(); else mem.set('batt', '1'); return refresh(); }
  if ((x = q('ntf'))) { if (x.dataset.ntf === '1') App.notifySettings(); else mem.set('ntf', '1'); return refresh(); }
  if (q('update')) { App.update(); shut(); return toast('Обновляю…'); }
  if (q('exitgo')) { shut(); map.close(); return App.logout(); }
  if (q('exit')) return show({ kind: 'exit' });
  if (q('shut')) return shut();
});

// Кнопка «Назад» телефона: true — обработали сами
function back() {
  if (!sheet && map.back()) return true;
  if (S.role === 'disp' && disp.back()) return true;
  if (sheet) { shut(); return true; }
  if (S.ready && S.role !== 'disp' && open[tab]) { open[tab] = ''; render(); return true; }
  return false;
}
const disp = window.Disp({ $, esc, mem, bare, left, top, about, show, shut, toast, refresh, when, state: () => S, sheet: () => sheet });
const map = window.MapView({ $, esc, mem, about, bare, left, show, call: disp.call, wait: disp.wait, state: () => S, go: num => {
  if (S.role === 'disp') return disp.goTo(num);
  tab = (S.mine || []).some(t => t.num === num) ? 'mine' : 'all'; open[tab] = num; refresh();
  const el = document.querySelector(`[data-open="${num}"]`); if (el) el.scrollIntoView({ block: 'start' });
} });
Object.assign(window, { refresh, toast, openMine, loggedIn, back });
refresh();
{ const n = App.opened(); if (n) openMine(n); }
setInterval(() => { if (!document.hidden) render(); }, 30000); // подвигать оставшееся время
})();
