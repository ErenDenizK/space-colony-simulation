/** A small server for a build, which sends files as a plain static host does, and counts them. */

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { gzipSync } from 'node:zlib';
import type { BrowserContext } from 'playwright';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
};
/** What static hosts pack on the way. Everything else goes out as it is. */
const PACKED = new Set(['.html', '.js', '.css', '.json', '.svg']);
/** Bytes for the words around a file. */
const HEAD = 300;

/** A slower road to the page: megabits in a second for all files together, and milliseconds for a way. */
export interface Road {
  megabits: number;
  delay: number;
}

export interface Served {
  url: string;
  /** What has gone out since the start, and when the last file was through, by the clock of the computer. */
  sent: { bytes: number; requests: number; under: number; last: number; missing: string[] };
  close(): void;
}

const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

export interface Service {
  road?: Road;
  /** The path below which the folder lies, as a project does on GitHub Pages. It has a stroke at both ends. */
  path?: string;
  /** Any free one, if it is not said. */
  port?: number;
}

/** Serves a folder on this computer only. */
export async function serveBuild(
  folder: string,
  { road, path: below = '/', port: wanted = 0 }: Service = {},
): Promise<Served> {
  const sent: Served['sent'] = { bytes: 0, requests: 0, under: 0, last: Date.now(), missing: [] };
  const packed = new Map<string, Buffer>();
  /** When the road is free again. All files share it. */
  let free = 0;
  const slowed = (): Transform =>
    new Transform({
      transform(chunk: Buffer, _, done) {
        if (road) {
          const now = performance.now();
          free = Math.max(free, now) + (chunk.length * 8) / (road.megabits * 1000);
          setTimeout(() => done(null, chunk), free - now);
        } else done(null, chunk);
      },
    });
  const server = createServer((request, response) => {
    void (async () => {
      sent.requests += 1;
      sent.under += 1;
      if (road) await pause(road.delay);
      const { pathname } = new URL(request.url ?? '/', 'http://here');
      const isBelow = pathname.startsWith(below);
      const name = normalize(decodeURIComponent(pathname.slice(below.length - 1))).replace(
        /[/\\]$/,
        `${sep}index.html`,
      );
      const path = join(folder, name);
      if (!isBelow || name.includes('..') || !existsSync(path) || !statSync(path).isFile()) {
        if (!name.endsWith('favicon.ico')) sent.missing.push(name);
        const words = join(folder, '404.html');
        response.writeHead(404, { 'Content-Type': TYPES['.html'] });
        response.end(isBelow && existsSync(words) ? readFileSync(words) : undefined);
        return;
      }
      const { size, mtimeMs } = statSync(path);
      const kind = extname(path);
      const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
      // As GitHub Pages does it: ten minutes without a question, and then a short one.
      const head: Record<string, string> = { ETag: tag, 'Cache-Control': 'max-age=600' };
      sent.bytes += HEAD;
      if (request.headers['if-none-match'] === tag) {
        response.writeHead(304, head).end();
        return;
      }
      head['Content-Type'] = TYPES[kind] ?? 'application/octet-stream';
      if (PACKED.has(kind)) {
        // A file may be written anew while the server runs.
        const key = `${path} ${tag}`;
        const small = packed.get(key) ?? gzipSync(readFileSync(path));
        packed.set(key, small);
        sent.bytes += small.length;
        response.writeHead(200, {
          ...head,
          'Content-Encoding': 'gzip',
          'Content-Length': small.length,
        });
        const through = slowed();
        through.end(small);
        await pipeline(through, response);
        return;
      }
      sent.bytes += size;
      response.writeHead(200, { ...head, 'Content-Length': size });
      await pipeline(createReadStream(path), slowed(), response);
    })()
      // Whoever leaves the page breaks off what is on the way.
      .catch(() => response.destroy())
      .finally(() => {
        sent.under -= 1;
        sent.last = Date.now();
      });
  });
  await new Promise<void>((done) => server.listen(wanted, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}${below}`,
    sent,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** Counts what comes from a server that is not ours, as the browser hears of it. */
export function countAt(url: string, context: BrowserContext): Served {
  const sent: Served['sent'] = { bytes: 0, requests: 0, under: 0, last: Date.now(), missing: [] };
  context.on('request', () => {
    sent.requests += 1;
    sent.under += 1;
  });
  const isThrough = (): void => {
    sent.under -= 1;
    sent.last = Date.now();
  };
  context.on('requestfailed', isThrough);
  context.on('requestfinished', (request) => {
    isThrough();
    void request
      .response()
      .then(async (response) => {
        const name = new URL(request.url()).pathname;
        if (response && response.status() >= 400 && !name.endsWith('favicon.ico'))
          sent.missing.push(name);
        const { responseBodySize, responseHeadersSize } = await request.sizes();
        // What the browser still had goes over no net.
        if (!response?.fromServiceWorker())
          sent.bytes += Math.max(0, responseBodySize) + Math.max(0, responseHeadersSize);
      })
      // The page may be closed before anybody can ask.
      .catch(() => {});
  });
  return { url, sent, close: () => {} };
}
