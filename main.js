// main.js — главный процесс XSOUND.
// Поднимает локальный HTTP-сервер на 127.0.0.1:47831 и открывает его в окне Electron.

const http = require('http');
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

// Простой статический сервер: отдаёт файлы из корня проекта.
function createServer() {
  return http.createServer((req, res) => {
    const requestPath = decodeURIComponent(new URL(req.url, `http://${HOST}:${PORT}`).pathname);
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