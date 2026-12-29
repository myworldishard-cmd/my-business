// Сервер сайту «Центр покрівлі». Без сторонніх бібліотек.
// Запуск: npm start, далі відкрити http://localhost:3000

import http from 'node:http';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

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

function sendText(res, status, text, headers = {}) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', ...headers });
  res.end(text);
}

const server = http.createServer((req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const path = req.url.split('?')[0];

  // Перевірка для Railway: чи сервер живий
  if (path === '/health') return sendText(res, 200, 'ok');

  // Сюди ляже форма заявки: POST /api/zayavka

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

// Railway просить старий сервер зупинитися, коли готова нова збірка
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
  server.closeIdleConnections();
});
