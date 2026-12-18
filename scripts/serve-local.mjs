import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const HOST = '127.0.0.1';
const BASE_PORT = 4173;
const NO_OPEN = process.argv.includes('--no-open');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.dae': 'model/vnd.collada+xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error(
    'Error: No se encontró dist/index.html. Ejecuta primero "npm.cmd run build".'
  );
  process.exit(1);
}

function openBrowser(url) {
  if (process.platform === 'win32') {
    exec(`cmd /c start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

function createStaticServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${HOST}`);
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    let filePath = path.resolve(DIST_DIR, relPath);

    // Prevent directory traversal outside dist/
    if (filePath !== DIST_DIR && !filePath.startsWith(DIST_DIR + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }

    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const headers = { 'Content-Type': contentType };

    const baseName = path.basename(filePath);
    if (baseName === 'sw.js' || baseName === 'manifest.webmanifest' || baseName === 'index.html') {
      headers['Cache-Control'] = 'public, max-age=0, must-revalidate';
    } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
    }

    res.writeHead(200, headers);
    fs.createReadStream(filePath).pipe(res);
  });
}

function startOnAvailablePort(port) {
  const server = createStaticServer();
  server.once('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < BASE_PORT + 20) {
      startOnAvailablePort(port + 1);
    } else {
      console.error('No se pudo iniciar el servidor local:', err.message);
      process.exit(1);
    }
  });

  server.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}/`;
    console.log(`DAE Metric Viewer (PWA Offline) activo en: ${url}`);
    console.log('Pulsa Ctrl+C para detener el servidor.');
    if (!NO_OPEN) {
      openBrowser(url);
    }
  });
}

startOnAvailablePort(BASE_PORT);
