// main.js — главный процесс XSOUND.
// Поднимает локальный HTTP-сервер на 127.0.0.1:47831 и открывает его в окне Electron.

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow } = require('electron');

const HOST = '127.0.0.1';
const PORT = 47831;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
};

// /meta?id=ЧИСЛО — прокси oembed SoundCloud: метаданные трека по id.
// Принимает только цифры; отвечает JSON {title, author_name, thumbnail_url}.
// 429 от SoundCloud проксируется как 429 (renderer подождёт 30 секунд).
function handleMeta(req, res, id) {
  if (!/^\d+$/.test(id)) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'bad id' }));
    return;
  }
  const url = 'https://soundcloud.com/oembed?format=json&url=' +
    encodeURIComponent('https://api.soundcloud.com/tracks/' + id);
  const upstream = https.get(url, { headers: { 'User-Agent': 'XSOUND/1.0' } }, (up) => {
    let body = '';
    up.setEncoding('utf8');
    up.on('data', (chunk) => { body += chunk; });
    up.on('end', () => {
      if (up.statusCode === 429) {
        res.writeHead(429, {
          'Content-Type': 'application/json; charset=utf-8',
          'Retry-After': '30',
        });
        res.end(JSON.stringify({ error: 'rate limited' }));
        return;
      }
      if (up.statusCode !== 200) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'upstream ' + up.statusCode }));
        return;
      }
      try {
        const data = JSON.parse(body);
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(JSON.stringify({
          title: data.title || '',
          author_name: data.author_name || '',
          thumbnail_url: data.thumbnail_url || '',
        }));
      } catch (_) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'bad json' }));
      }
    });
  });
  upstream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'network' }));
    }
  });
  upstream.setTimeout(15000, () => upstream.destroy(new Error('timeout')));
}

// Простой статический сервер: отдаёт файлы из корня проекта.
function createServer() {
  return http.createServer((req, res) => {
    const requestUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    if (requestUrl.pathname === '/meta') {
      handleMeta(req, res, requestUrl.searchParams.get('id') || '');
      return;
    }
    const requestPath = decodeURIComponent(requestUrl.pathname);
    const relativePath = requestPath === '/' ? '/index.html' : requestPath;
    const filePath = path.join(__dirname, relativePath);

    // Защита от выхода за пределы корня проекта (path traversal).
    if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.readFile(filePath, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
    });
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    title: 'XSOUND',
    backgroundColor: '#101014',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.loadURL(`http://${HOST}:${PORT}/`);
}

app.whenReady().then(() => {
  const server = createServer();

  server.on('error', (err) => {
    console.error(`Не удалось запустить сервер на ${HOST}:${PORT}: ${err.message}`);
    app.quit();
  });

  server.listen(PORT, HOST, () => {
    console.log(`XSOUND: сервер http://${HOST}:${PORT} запущен`);
    createWindow();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});