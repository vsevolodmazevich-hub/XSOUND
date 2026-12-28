// main.js — главный процесс XSOUND.
// Поднимает локальный HTTP-сервер на 127.0.0.1:47831 и открывает его в окне Electron.

const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { app, BrowserWindow, ipcMain, screen } = require('electron');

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
  '.mp3': 'audio/mpeg',
};

// Из /assets/ отдаются только эти файлы; любой другой путь — 403.
const ASSETS_ALLOWED = new Set(['/assets/manta.png', '/assets/manta.mp3']);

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
    if (requestUrl.pathname.startsWith('/assets/') && !ASSETS_ALLOWED.has(requestUrl.pathname)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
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

// ---------- «Манта»: боковые копии главного окна ----------
// Кнопка «Манта» (preload.js → ipcRenderer → 'manta:toggle') показывает
// слева и справа от главного два безрамочных окна-копии с синим оттенком.
// Копии не активируются и игнорируют клики; кадры берутся из
// mainWindow.webContents.capturePage() 5 раз в секунду.

let mainWindow = null;
let mantaCopies = [];
let mantaTimer = null;
let mantaAutoClose = null;
let mantaSaved = null; // { bounds, wasFullscreen } — размер главного до копий

const MANTA_COPY_WIDTH = 280; // px, ширина каждой боковой копии
const MANTA_INTERVAL_MS = 200; // 5 кадров в секунду
const MANTA_DURATION_MS = 20000; // автоскрытие через 20 секунд

function mantaActive() {
  return mantaTimer !== null;
}

function stopManta(restore) {
  if (mantaTimer !== null) { clearInterval(mantaTimer); mantaTimer = null; }
  if (mantaAutoClose !== null) { clearTimeout(mantaAutoClose); mantaAutoClose = null; }
  for (const copy of mantaCopies) {
    if (!copy.isDestroyed()) copy.close();
  }
  mantaCopies = [];
  if (restore && mantaSaved && mainWindow && !mainWindow.isDestroyed()) {
    if (mantaSaved.wasFullscreen) mainWindow.setFullScreen(true);
    else mainWindow.setBounds(mantaSaved.bounds);
  }
  mantaSaved = null;
}

function startManta() {
  if (!mainWindow || mainWindow.isDestroyed() || mantaActive()) return;

  const display = screen.getDisplayMatching(mainWindow.getBounds());
  const work = display.workArea;
  mantaSaved = { bounds: mainWindow.getBounds(), wasFullscreen: mainWindow.isFullScreen() };

  // Если по бокам нет места — выходим из полного экрана и уменьшаем
  // главное окно так, чтобы главное + две копии поместились.
  const bounds = mainWindow.getBounds();
  if (bounds.width + 2 * MANTA_COPY_WIDTH > work.width) {
    if (mainWindow.isFullScreen()) mainWindow.setFullScreen(false);
    const width = Math.max(400, work.width - 2 * MANTA_COPY_WIDTH);
    mainWindow.setBounds({
      x: work.x + MANTA_COPY_WIDTH,
      y: work.y,
      width,
      height: Math.min(bounds.height, work.height),
    });
  }

  const mb = mainWindow.getBounds();
  const copyHeight = mb.height;
  for (const x of [mb.x - MANTA_COPY_WIDTH, mb.x + mb.width]) {
    const copy = new BrowserWindow({
      x, y: mb.y,
      width: MANTA_COPY_WIDTH, height: copyHeight,
      frame: false,
      focusable: false,        // не активируется
      resizable: false,
      skipTaskbar: true,
      backgroundColor: '#101014',
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    copy.setIgnoreMouseEvents(true); // клики проходят насквозь
    copy.loadURL(`http://${HOST}:${PORT}/manta-copy.html`);
    mantaCopies.push(copy);
  }

  // Кадры главного окна → копии (5 раз в секунду) + держим копии рядом.
  mantaTimer = setInterval(() => {
    if (!mainWindow || mainWindow.isDestroyed()) { stopManta(true); return; }
    const cb = mainWindow.getBounds();
    for (let i = 0; i < mantaCopies.length; i++) {
      const copy = mantaCopies[i];
      if (copy.isDestroyed()) continue;
      const x = i === 0 ? cb.x - MANTA_COPY_WIDTH : cb.x + cb.width;
      copy.setBounds({ x, y: cb.y, width: MANTA_COPY_WIDTH, height: cb.height });
    }
    mainWindow.webContents.capturePage().then((image) => {
      const dataUrl = image.toDataURL();
      const script = `window.__mantaFrame && window.__mantaFrame(${JSON.stringify(dataUrl)})`;
      for (const copy of mantaCopies) {
        if (!copy.isDestroyed()) copy.webContents.executeJavaScript(script);
      }
    }).catch(() => { /* окно закрывается — игнорируем */ });
  }, MANTA_INTERVAL_MS);

  // Автоскрытие через 20 секунд.
  mantaAutoClose = setTimeout(() => stopManta(true), MANTA_DURATION_MS);
}

function toggleManta() {
  if (mantaActive()) stopManta(true);
  else startManta();
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1000,
    height: 700,
    title: 'XSOUND',
    backgroundColor: '#101014',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow = win;
  // Копии закрываются вместе с главным окном.
  win.on('closed', () => { mainWindow = null; stopManta(false); });

  win.loadURL(`http://${HOST}:${PORT}/`);
}

app.whenReady().then(() => {
  ipcMain.on('manta:toggle', toggleManta);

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