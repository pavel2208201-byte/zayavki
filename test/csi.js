// Разбор заявки CSI-support: диспетчер вставляет текст целиком, поля находим сами
const isCsi = c => /csi/i.test(c || '');
function parseCsi(raw) {
  const o = { num: '', shop: '', address: '', about: '', who: '', phone: '', mail: '', due: 0, dueText: '' };
  const URL = /\(?\s*https?:\/\/[^\s)]+\)?/g;
  let text = String(raw || '').replace(/\r/g, '').replace(/[\t\u00a0]/g, ' ').replace(/\\([!.,()#*_\-+[\]])/g, '$1');
  const id = text.match(/Claim\.aspx\?id=(\d+)/i) || text.match(/^\s*(?:заявка)?\s*[№#]?\s*(\d{5,})\b/i);
  if (id) o.num = id[1];
  // срок — дата в самом конце
  const d = text.match(/(\d{2})\.(\d{2})\.(\d{4})\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*$/);
  if (d) { o.due = Date.UTC(+d[3], d[2] - 1, +d[1], +d[4] - 3, +d[5]); o.dueText = `${d[1]}.${d[2]}.${d[3]} ${d[4]}:${d[5]}`; text = text.slice(0, d.index); }
  let lines = text.replace(URL, ' ').split('\n').map(l => l.replace(/ {2,}/g, ' ').trim()).filter(Boolean);
  if (lines.length && o.num && lines[0].replace(/\D/g, '') === o.num && lines[0].length < o.num.length + 12) lines.shift();
  // строка магазина: «Название (адрес)»
  const isAddr = s => /(^|[\s,.(])(г|гор|ул|д|дом|обл|пр-?т|пр|пер|ш|наб|пл|пос|с|мкр|б-р|проспект|улица|город)[.,\s]/i.test(s) && s.includes(',');
  const at = lines.findIndex(l => { const m = l.match(/^(.+?)\s*\((.+)\)\s*$/); return m && m[1].length < 120 && isAddr(m[2]); });
  if (at >= 0) {
    const m = lines[at].match(/^(.+?)\s*\((.+)\)\s*$/);
    o.shop = m[1].split(' / ').pop().trim();
    o.address = m[2].replace(/,(?=\S)/g, ', ').replace(/^ЯО,/, 'Ярославская обл.,').trim();
    lines = lines.slice(at + 1);
    if (lines.length > 1 && lines[0].length < 60 && !/[.!?]$/.test(lines[0])) lines.shift(); // кто завёл: «Диспетчер ЦТО Мск»
  } else lines = lines.filter(l => !/^(зарегистрирована|обслуживание|в работе|назначена|диспетчер .{0,40})$/i.test(l));
  let about = lines.join('\n');
  const c = about.match(/\s*Контактн(?:ое|ые) лиц[оа](?: для связи)?\s*:?\s*([\s\S]*)$/i);
  if (c) {
    const mail = c[1].match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/), tel = c[1].match(/(?:\+7|\b[78])[\s(-]*\d{3}[\s)-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/);
    if (mail) o.mail = mail[0];
    if (tel) o.phone = tel[0].trim();
    o.who = c[1].split(/,?\s*(?:тел|моб|email|e-mail|почта)[.:\s]|\n/i)[0].replace(/[\s,;]+$/, '').trim();
    if (o.who.length > 120 || /\d{5}/.test(o.who)) o.who = '';
    if (o.phone || o.who) about = about.slice(0, c.index); // контакт разобран, в описании он больше не нужен
  }
  o.about = about.trim();
  return o;
}

// Заявка РБС: письмо с подписанными полями («Заявка №:», «Клиент:», «Описание заявки:»…)
const isRbs = c => /^\s*рбс/i.test(c || '');
function parseRbs(raw) {
  const o = { num: '', shop: '', address: '', about: '', gear: '', service: '', who: '', phone: '', mail: '', due: 0, dueText: '' };
  const lines = String(raw || '').replace(/\r/g, '').replace(/[\t\u00a0\u200b]/g, ' ').split('\n').map(l => l.replace(/ {2,}/g, ' ').trim()).filter(Boolean);
  const LABELS = [['num', /^заявка\s*№\s*:?/i], ['client', /^клиент\s*:/i], ['addr', /^адрес(?: объекта)?\s*:/i], ['service', /^услуга\s*:/i], ['parts', /^состав услуги\s*:/i], ['text', /^описание заявки\s*:/i], ['due', /^крайняя дата[^:]*:?/i]];
  const sec = { start: [] };
  let cur = 'start';
  for (const l of lines) {
    const x = LABELS.find(([k, re]) => re.test(l) && !sec[k]);
    if (x) { cur = x[0]; sec[cur] = []; const rest = l.replace(x[1], '').trim(); if (rest) sec[cur].push(rest); } else sec[cur].push(l);
  }
  const get = k => (sec[k] || []).join(' ').trim();
  o.num = (get('num').match(/\d{4,}/) || [''])[0];
  // «ЛЕНТА - 118, Ярославль Тутаевское»: адрес отдельно часто не заполнен, тогда берём его отсюда
  const client = get('client'), i = client.indexOf(',');
  o.shop = (i > 0 ? client.slice(0, i) : client).trim();
  o.address = get('addr') || (i > 0 ? client.slice(i + 1).trim() : '');
  o.service = get('parts') || get('service');
  const d = get('due').match(/(\d{2})\.(\d{2})\.(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (d) { o.due = Date.UTC(+d[3], d[2] - 1, +d[1], +(d[4] || 23) - 3, +(d[5] || (d[4] ? 0 : 59))); o.dueText = `${d[1]}.${d[2]}.${d[3]}${d[4] ? ` ${d[4]}:${d[5]}` : ''}`; }
  let body = sec.text || (sec.num || sec.client ? [] : sec.start);
  const k = body.findIndex(l => /^описание\s*:/i.test(l));
  if (k >= 0) {
    o.gear = body.slice(0, k).filter(l => !/^модель(?:[\s,/]+(?:и\s+)?серийн\S*(?: номер)?)?\s*:?$/i.test(l)).join('; ');
    body = [body[k].replace(/^описание\s*:/i, '').trim(), ...body.slice(k + 1)].filter(Boolean);
  }
  // подпись в конце: ФИО, почта, телефон, должность
  const isMail = l => /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(l), isTel = l => /^(?:тел\.?:?\s*)?[+\d][\d\s()-]+$/i.test(l) && l.replace(/\D/g, '').length >= 10 && l.replace(/\D/g, '').length <= 11;
  const isFio = l => /^[А-ЯЁ][а-яё-]+(?:\s+[А-ЯЁ](?:[а-яё-]+|\.)){1,3}(?:\s*[А-ЯЁ]\.)?$/.test(l);
  let c = body.findIndex(l => isMail(l) || isTel(l));
  if (c >= 0) {
    if (c > 0 && isFio(body[c - 1])) c--;
    const sign = body.slice(c), job = sign.filter(l => !isMail(l) && !isTel(l) && !isFio(l));
    o.mail = sign.find(isMail) || '';
    o.phone = (sign.find(isTel) || '').replace(/^тел\.?:?\s*/i, '');
    if (job.every(l => l.length < 80)) { o.who = [sign.find(isFio), ...job].filter(Boolean).join(', '); body = body.slice(0, c); } else { o.who = sign.find(isFio) || ''; body = [...body.slice(0, c), ...job]; }
  }
  o.about = body.join('\n').trim();
  return o;
}

// Клиенты, чьи заявки вставляют целиком
const parserOf = c => isCsi(c) ? parseCsi : isRbs(c) ? parseRbs : null;
const guessClient = (text, list) => (/support\.crystals\.ru/i.test(text) ? list.find(isCsi) : /ответственным за выполнение заявки|крайняя дата выполнения/i.test(text) ? list.find(isRbs) : '') || '';
