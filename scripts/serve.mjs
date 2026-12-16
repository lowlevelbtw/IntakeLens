// @ts-check
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @type {Record<string, string>} */
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none';",
  'Cache-Control': 'no-store',
};

/**
 * Start a read-only static HTTP server bound to loopback.
 * Rejects non-GET/HEAD requests, dotfiles, null bytes, malformed URIs, and symlink escapes.
 *
 * @param {{ rootDir?: string, host?: string, port?: number }} [options]
 * @returns {Promise<{ server: http.Server, url: string, port: number }>}
 */
export function startStaticServer(options = {}) {
  const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const serveRoot = fs.realpathSync(path.resolve(options.rootDir || defaultRoot));
  const requestedPort = options.port ?? Number(process.env.PORT || 4173);

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, {
        'Content-Type': 'text/plain; charset=utf-8',
        Allow: 'GET, HEAD',
        ...SECURITY_HEADERS,
      });
      res.end('Method Not Allowed');
      return;
    }

    if ((req.url || '').length > 2048) {
      res.writeHead(414, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('URI Too Long');
      return;
    }

    let relPath;
    try {
      const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
      relPath = decodeURIComponent(reqUrl.pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Bad Request');
      return;
    }

    if (relPath.includes('\0')) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Bad Request');
      return;
    }

    if (relPath === '/') relPath = '/index.html';

    // Block dotfiles and hidden directories (.git, .env, .github, etc.)
    const segments = relPath.split('/').filter(Boolean);
    if (segments.some((seg) => seg.startsWith('.'))) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Forbidden');
      return;
    }

    const candidate = path.resolve(serveRoot, `.${relPath}`);
    if (!candidate.startsWith(serveRoot + path.sep) && candidate !== serveRoot) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Forbidden');
      return;
    }

    if (!fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Not Found');
      return;
    }

    let resolved;
    try {
      resolved = fs.realpathSync(candidate);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Not Found');
      return;
    }
    if (!resolved.startsWith(serveRoot + path.sep) && resolved !== serveRoot) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
      res.end('Forbidden');
      return;
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = Object.prototype.hasOwnProperty.call(MIME_TYPES, ext)
      ? MIME_TYPES[ext]
      : 'application/octet-stream';

    res.writeHead(200, {
      'Content-Type': contentType,
      ...SECURITY_HEADERS,
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(resolved);
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY_HEADERS });
        res.end('Internal Server Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    const host = options.host || process.env.HOST || '127.0.0.1';
    server.listen(requestedPort, host, () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : requestedPort;
      resolve({ server, url: `http://${host}:${port}`, port });
    });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { url } = await startStaticServer();
  console.log(`IntakeLens static server listening at ${url}`);
}
