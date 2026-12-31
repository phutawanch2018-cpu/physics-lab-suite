// Zero-dependency Node.js localhost server for Lab Analyzer
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3456;
const HOST = '127.0.0.1';
const ROOT = path.resolve(__dirname);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function isInsideRoot(targetPath) {
  const resolved = path.resolve(targetPath);
  return resolved === ROOT || resolved.startsWith(ROOT + path.sep);
}

function sendFile(filePath, res) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      console.error('Read error:', filePath, err.code || err.message);
      const isNotFound = err.code === 'ENOENT' || err.code === 'EISDIR' || err.code === 'ENOTDIR';
      res.writeHead(isNotFound ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(isNotFound ? 'Not found' : 'Server error');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://${HOST}:${PORT}`);
  let relPath;

  try {
    relPath = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  if (relPath === '/') relPath = '/index.html';

  let safePath = path.resolve(ROOT, '.' + relPath);
  if (!isInsideRoot(safePath)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.stat(safePath, (statErr, st) => {
    if (statErr) {
      if (relPath === '/favicon.ico') {
        res.writeHead(204);
        res.end();
        return;
      }
      console.error('Stat error:', safePath, statErr.code || statErr.message);
      const isNotFound = statErr.code === 'ENOENT' || statErr.code === 'ENOTDIR';
      res.writeHead(isNotFound ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(isNotFound ? 'Not found' : 'Server error');
      return;
    }

    if (st.isDirectory()) {
      const indexCandidate = path.join(safePath, 'index.html');
      if (!isInsideRoot(indexCandidate)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }
      safePath = indexCandidate;
    }

    sendFile(safePath, res);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`Lab Analyzer running at http://${HOST}:${PORT} (ROOT: ${ROOT})`);
});