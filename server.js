// Zero-dependency Node.js LAN + Localhost Server for Physics Lab Suite (Mobile, Tablet & Gemini AI)
const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 3456;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT = path.resolve(__dirname);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.ico': 'image/x-icon',
};

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const isV4 = net.family === 'IPv4' || net.family === 4;
      if (isV4 && !net.internal) {
        urls.push({
          iface: name,
          ip: net.address,
          url: `http://${net.address}:${PORT}`,
        });
      }
    }
  }
  return urls;
}

function readJsonBody(req, maxBytes = 15 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function callGeminiRest(apiKey, model, payload) {
  return new Promise((resolve, reject) => {
    const safeModel = String(model || 'gemini-3.5-flash-lite').replace(/[^a-zA-Z0-9._-]/g, '');
    const postData = JSON.stringify(payload);
    const req = https.request(
      {
        hostname: 'generativelanguage.googleapis.com',
        path: `/v1beta/models/${safeModel}:generateContent?key=${encodeURIComponent(apiKey)}`,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': Buffer.byteLength(postData),
        },
        timeout: 60000,
      },
      (apiRes) => {
        const resChunks = [];
        apiRes.on('data', (d) => resChunks.push(d));
        apiRes.on('end', () => {
          const text = Buffer.concat(resChunks).toString('utf8');
          try {
            const json = JSON.parse(text);
            resolve({ status: apiRes.statusCode || 500, body: json });
          } catch {
            resolve({ status: apiRes.statusCode || 500, body: { error: { message: text || 'Empty response' } } });
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('Gemini API request timed out'));
    });
    req.on('error', reject);
    req.write(postData);
    req.end();
  });
}

function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  let relPath;
  try {
    relPath = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  // API: Network info for Mobile / Tablet LAN connection
  if (req.method === 'GET' && relPath === '/api/network-info') {
    sendJson(res, 200, {
      port: PORT,
      hostname: os.hostname(),
      localhostUrl: `http://127.0.0.1:${PORT}`,
      lanUrls: getLanAddresses(),
      geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
    return;
  }

  // API: Gemini Proxy (uses server GEMINI_API_KEY or user-supplied key)
  if (req.method === 'POST' && relPath === '/api/gemini') {
    try {
      const body = await readJsonBody(req);
      const apiKey = (body.apiKey && String(body.apiKey).trim()) || process.env.GEMINI_API_KEY || '';
      if (!apiKey) {
        sendJson(res, 400, {
          error: 'MISSING_API_KEY',
          message: 'No Gemini API key provided. Enter your key in Gemini settings or set GEMINI_API_KEY on the server.',
        });
        return;
      }

      const payload = {
        contents: body.contents || [],
      };
      if (body.systemInstruction) {
        payload.systemInstruction = body.systemInstruction;
      }
      if (body.generationConfig) {
        payload.generationConfig = body.generationConfig;
      }

      const result = await callGeminiRest(apiKey, body.model || 'gemini-3.5-flash-lite', payload);
      sendJson(res, result.status, result.body);
    } catch (err) {
      sendJson(res, 500, { error: 'PROXY_ERROR', message: err.message });
    }
    return;
  }

  if (relPath === '/') relPath = '/index.html';

  let safePath = path.resolve(ROOT, '.' + relPath);
  if (safePath !== ROOT && !safePath.startsWith(ROOT + path.sep)) {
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
      res.writeHead(statErr.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(statErr.code === 'ENOENT' ? 'Not found' : 'Server error');
      return;
    }

    if (st.isDirectory()) {
      safePath = path.join(safePath, 'index.html');
    }

    fs.readFile(safePath, (err, data) => {
      if (err) {
        res.writeHead(err.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end(err.code === 'ENOENT' ? 'Not found' : 'Server error');
        return;
      }
      const ext = path.extname(safePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
      });
      res.end(data);
    });
  });
});

server.listen(PORT, HOST, () => {
  console.log('============================================================');
  console.log('  Physics Lab Suite + Gemini AI (Mobile / Tablet / Desktop)');
  console.log('============================================================');
  console.log(`  Local PC : http://127.0.0.1:${PORT}`);
  const lan = getLanAddresses();
  if (lan.length > 0) {
    console.log('  Mobile / Tablet (same Wi-Fi / LAN):');
    for (const item of lan) {
      console.log(`    -> ${item.url}  (${item.iface})`);
    }
  } else {
    console.log('  No active LAN IPv4 interface detected.');
  }
  console.log(`  Gemini Server Key: ${process.env.GEMINI_API_KEY ? 'Configured' : 'Not set (can enter in Web UI)'}`);
  console.log('============================================================');
});
