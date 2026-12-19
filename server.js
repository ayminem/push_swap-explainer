// push_swap explainer: a small Node server with no dependencies.
// It serves the explainer site from ./public and lets the page read the
// real C sources of the project (read-only) so the code shown is never stale.
//
// Run:  node server.js            (then open http://localhost:4242)
//       PORT=8080 node server.js
//       PROJECT=path/to/push_swap node server.js

const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 4242;
const PUBLIC_DIR = path.join(__dirname, 'public');
const PROJECT_DIR = path.resolve(process.env.PROJECT || path.join(__dirname, '..', 'push_swap'));

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

// Only these kinds of project files are shown, and never anything outside
// the project folder or inside .git / obj.
const SOURCE_EXT = new Set(['.c', '.h', '.md']);
const SKIP_DIRS = new Set(['.git', 'obj', 'node_modules']);

function send(res, status, body, type) {
  res.writeHead(status, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendJson(res, status, data) {
  send(res, status, JSON.stringify(data), TYPES['.json']);
}

// Resolve a path inside a root folder; returns null if it escapes the root.
function safeJoin(root, rel) {
  const full = path.resolve(root, '.' + path.sep + rel);
  if (full !== root && !full.startsWith(root + path.sep)) return null;
  return full;
}

function listSources(dir, base, out) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const rel = base ? base + '/' + e.name : e.name;
    if (e.isDirectory()) {
      if (!SKIP_DIRS.has(e.name)) listSources(path.join(dir, e.name), rel, out);
    } else if (SOURCE_EXT.has(path.extname(e.name)) || e.name === 'Makefile') {
      out.push(rel);
    }
  }
  return out;
}

function handleApi(req, res, url) {
  if (url.pathname === '/api/files') {
    if (!fs.existsSync(PROJECT_DIR)) {
      return sendJson(res, 404, { error: 'Project folder not found: ' + PROJECT_DIR });
    }
    return sendJson(res, 200, { project: path.basename(PROJECT_DIR), files: listSources(PROJECT_DIR, '', []) });
  }
  if (url.pathname === '/api/file') {
    const rel = url.searchParams.get('path') || '';
    const ext = path.extname(rel);
    const name = path.basename(rel);
    if (!rel || (!SOURCE_EXT.has(ext) && name !== 'Makefile') || rel.split('/').some((p) => SKIP_DIRS.has(p))) {
      return sendJson(res, 400, { error: 'Not a source file' });
    }
    const full = safeJoin(PROJECT_DIR, rel);
    if (!full) return sendJson(res, 400, { error: 'Bad path' });
    fs.readFile(full, 'utf8', (err, text) => {
      if (err) return sendJson(res, 404, { error: 'File not found' });
      sendJson(res, 200, { path: rel, text: text.replace(/\r\n/g, '\n') });
    });
    return;
  }
  sendJson(res, 404, { error: 'Unknown API route' });
}

function handleStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname);
  if (rel === '/') rel = '/index.html';
  const full = safeJoin(PUBLIC_DIR, rel);
  if (!full) return send(res, 400, 'Bad path');
  fs.readFile(full, (err, data) => {
    if (err) return send(res, 404, 'Not found');
    send(res, 200, data, TYPES[path.extname(full)] || 'application/octet-stream');
  });
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  return handleStatic(req, res, url);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log('push_swap explainer running at http://localhost:' + PORT);
  console.log('Reading sources from ' + PROJECT_DIR);
});
