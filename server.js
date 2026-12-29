// Сервер сайту «Центр покрівлі»: віддає сторінку й приймає заявки (POST /api/zayavka).
// Запуск: npm install, npm start, далі відкрити http://localhost:3000
// Секрети тільки зі змінних оточення: DATABASE_URL, TELEGRAM_BOT_TOKEN, OWNER_TELEGRAM_ID.
// Імена й телефони клієнтів у логи не пишемо.

import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import pg from 'pg';

const PORT = Number(process.env.PORT) || 3000;

// Назовні йдуть тільки ці файли. Нову картинку чи сторінку треба дописати сюди.
const FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/index.html': ['index.html', 'text/html; charset=utf-8'],
  '/logo.webp': ['logo.webp', 'image/webp'],
  '/favicon-32.png': ['favicon-32.png', 'image/png'],
  '/apple-touch-icon.png': ['apple-touch-icon.png', 'image/png'],
  '/icon-512.png': ['icon-512.png', 'image/png'],
  '/og-image.png': ['og-image.png', 'image/png'],
};

// Файли читаємо один раз під час запуску: якщо якогось бракує, сервер одразу впаде з помилкою.
const pages = new Map(Object.entries(FILES).map(([url, [name, type]]) => {
  const body = readFileSync(new URL('./' + name, import.meta.url));
  return [url, {
    type,
    body,
    gzip: type.startsWith('text/') ? gzipSync(body) : null,
    etag: 'W/"' + createHash('sha256').update(body).digest('hex').slice(0, 16) + '"',
  }];
}));

// Список послуг один: той, що у формі на сторінці
const serviceSelect = pages.get('/').body.toString('utf8').match(/<select id="srv"[^>]*>([\s\S]*?)<\/select>/);
const SERVICES = new Set([...(serviceSelect?.[1] ?? '').matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]));
if (!SERVICES.size) throw new Error('В index.html не знайдено список послуг <select id="srv">');

// ---------- База ----------

const pool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, connectionTimeoutMillis: 5000, query_timeout: 5000 })
  : null;
// Без цього обробника обрив зв'язку з базою зупинив би весь сервер
pool?.on('error', (e) => logError('База, обрив зв\'язку', e));

function logError(where, e) {
  console.error(where + ': ' + (e.code || e.message || 'невідома помилка'));
}

// Дату «на коли потрібно» додаємо до наявної таблиці, самі заявки не зачіпаємо
let columnReady = null;
function prepareTable() {
  columnReady ??= pool.query('ALTER TABLE leads ADD COLUMN IF NOT EXISTS needed_on DATE')
    .then(() => console.log('База готова'))
    .catch((e) => { columnReady = null; throw e; });
  return columnReady;
}

async function saveLead(lead) {
  if (!pool) throw new Error('немає DATABASE_URL');
  await prepareTable();
  const { rows } = await pool.query(
    `INSERT INTO leads (name, phone, service, needed_on, comment, source, status)
     VALUES ($1, $2, $3, $4, $5, 'сайт', 'нова') RETURNING id`,
    [lead.name, lead.phone, lead.service, lead.date, lead.comment || null],
  );
  return rows[0].id;
}

// ---------- Telegram ----------

async function notifyOwner(lead, id) {
  const token = process.env.TELEGRAM_BOT_TOKEN, owner = process.env.OWNER_TELEGRAM_ID;
  if (!token || !owner) throw new Error('немає TELEGRAM_BOT_TOKEN або OWNER_TELEGRAM_ID');
  const day = new Date(lead.date + 'T12:00:00Z').toLocaleDateString('uk-UA', { timeZone: 'UTC', weekday: 'long' });
  const text = [
    id ? 'Нова заявка № ' + id + ' із сайту' : 'Нова заявка із сайту',
    '',
    "Ім'я: " + lead.name,
    (lead.phone.startsWith('@') ? 'Telegram: ' : 'Телефон: ') + lead.phone,
    'Послуга: ' + lead.service,
    'На коли: ' + lead.date.split('-').reverse().join('.') + ', ' + day,
    ...(lead.comment ? ['Коментар: ' + lead.comment] : []),
    ...(id ? [] : ['', 'Увага: у базу ця заявка не записалася, збережіть її.']),
  ].join('\n');
  // Без parse_mode: текст клієнта Telegram покаже як є
  const res = await fetch('https://api.telegram.org/bot' + token + '/sendMessage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: owner, text, link_preview_options: { is_disabled: true } }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error('Telegram відповів ' + res.status);
}

// ---------- Перевірка полів. Ті самі правила є на сторінці, але покладаємося на ці ----------

const kyivToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Kyiv' }).format(new Date());

function readContact(raw) {
  if (/^@?[a-z][a-z0-9_]{4,31}$/i.test(raw)) return '@' + raw.replace('@', '');
  if (!/^\+?[\d\s()\-.]+$/.test(raw)) return null;
  const d = raw.replace(/\D/g, '');
  if (/^0\d{9}$/.test(d)) return '+38' + d;
  if (/^380\d{9}$/.test(d)) return '+' + d;
  return null;
}

function checkLead(data) {
  const str = (v) => (typeof v === 'string' ? v : '');
  const line = (v) => str(v).replace(/[\p{Cc}\s]+/gu, ' ').trim();
  const errors = {};

  const name = line(data.name);
  if (name.length < 2 || name.length > 80 || !/\p{L}/u.test(name)) errors.name = "Впишіть ім'я, від 2 до 80 символів.";

  const phone = readContact(line(data.phone));
  if (!phone) errors.phone = 'Впишіть номер, наприклад 066 123 45 67, або нік у Telegram, наприклад @ivan_dakh.';

  const service = str(data.service);
  if (!SERVICES.has(service)) errors.service = 'Виберіть зі списку, що потрібно.';

  const date = str(data.date), today = kyivToday(), lastDay = Number(today.slice(0, 4)) + 1 + today.slice(4);
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(date + 'T12:00:00Z') : null;
  if (!parsed || Number.isNaN(+parsed) || parsed.toISOString().slice(0, 10) !== date) errors.date = 'Виберіть дату, на коли потрібно.';
  else if (date < today) errors.date = 'Ця дата вже минула. Виберіть іншу.';
  else if (date > lastDay) errors.date = 'Виберіть дату в межах року.';
  else if (parsed.getUTCDay() === 0) errors.date = 'У неділю ми не працюємо. Виберіть інший день.';

  const comment = str(data.comment).replace(/\r\n?/g, '\n').replace(/[^\P{Cc}\n]/gu, ' ').trim();
  if (comment.length > 1000) errors.comment = 'Скоротіть коментар до 1000 символів.';

  return { errors, lead: { name, phone, service, date, comment } };
}

// ---------- Прийом заявки ----------

const MAX_BODY = 10 * 1024;
const LIMIT = 5, WINDOW = 10 * 60 * 1000;
const recent = new Map(); // адреса відвідувача → час останніх заявок

function tooMany(ip) {
  const from = Date.now() - WINDOW;
  for (const [key, times] of recent) {
    const fresh = times.filter((t) => t > from);
    if (fresh.length) recent.set(key, fresh); else recent.delete(key);
  }
  const times = recent.get(ip) ?? [];
  if (times.length >= LIMIT) return true;
  recent.set(ip, [...times, Date.now()]);
  return false;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size <= MAX_BODY) chunks.push(chunk); // зайве дочитуємо, але не зберігаємо
    else if (size > MAX_BODY * 20) break;
  }
  return size > MAX_BODY ? null : Buffer.concat(chunks).toString('utf8');
}

function sendJson(res, status, data, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
}

async function handleLead(req, res) {
  if (req.method !== 'POST') return sendJson(res, 405, { ok: false }, { Allow: 'POST' });
  if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) return sendJson(res, 400, { ok: false });

  const body = await readBody(req);
  if (body === null) return sendJson(res, 413, { ok: false }, { Connection: 'close' });
  let data;
  try { data = JSON.parse(body); } catch { return sendJson(res, 400, { ok: false }); }
  if (!data || typeof data !== 'object') return sendJson(res, 400, { ok: false });

  // Поле-пастка: людина його не бачить, заповнюють лише спам-програми
  if (data.website) return sendJson(res, 400, { ok: false });

  const { errors, lead } = checkLead(data);
  if (Object.keys(errors).length) return sendJson(res, 400, { ok: false, errors });

  // X-Real-IP виставляє Railway
  if (tooMany(req.headers['x-real-ip'] || req.socket.remoteAddress)) return sendJson(res, 429, { ok: false });

  let id = null, notified = false;
  try { id = await saveLead(lead); } catch (e) { logError('Заявка не записалася в базу', e); }
  try { await notifyOwner(lead, id); notified = true; } catch (e) { logError('Сповіщення в Telegram не надіслано', e); }
  console.log('Заявка: база ' + (id ? 'так, № ' + id : 'ні') + ', Telegram ' + (notified ? 'так' : 'ні'));

  // Дякуємо, лише коли власник справді отримав заявку
  if (notified) return sendJson(res, 200, { ok: true });
  return sendJson(res, 502, { ok: false, saved: id !== null });
}

function sendText(res, status, text, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = req.url.split('?')[0];

  // Перевірка для Railway: чи сервер живий
  if (path === '/health') return sendText(res, 200, 'ok');

  if (path === '/api/zayavka') {
    return handleLead(req, res).catch((e) => {
      logError('Заявка, збій', e);
      if (!res.headersSent) sendJson(res, 500, { ok: false }); else res.destroy();
    });
  }

  const page = pages.get(path);
  if (!page) return sendText(res, 404, 'Такої сторінки немає');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return sendText(res, 405, 'Метод не підтримується', { Allow: 'GET, HEAD' });
  }

  // no-cache: браузер щоразу питає, чи змінився файл, тож нова версія сайту видна одразу
  const headers = { 'Content-Type': page.type, 'Cache-Control': 'no-cache', ETag: page.etag };
  if (page.gzip) headers.Vary = 'Accept-Encoding';
  if (req.headers['if-none-match'] === page.etag) {
    res.writeHead(304, headers);
    return res.end();
  }

  let body = page.body;
  if (page.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
    body = page.gzip;
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
});

server.listen(PORT, '0.0.0.0', () => console.log('Сайт працює на порту ' + PORT));
// Якщо база зараз недоступна, сторінка працює, а колонку додамо перед першою заявкою
if (pool) prepareTable().catch((e) => logError('База поки недоступна', e));

// Railway просить старий сервер зупинитися, коли готова нова збірка
process.on('SIGTERM', () => {
  server.close(async () => { await pool?.end().catch(() => {}); process.exit(0); });
  server.closeIdleConnections();
});
