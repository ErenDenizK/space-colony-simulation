/** A small server for a build, which sends files as a plain static host does, and counts them. */

import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { gzipSync } from 'node:zlib';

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

/** Serves a folder on a free port of this computer only. */
export async function serveBuild(folder: string, road?: Road): Promise<Served> {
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
      const name = normalize(decodeURIComponent(pathname)).replace(/[/\\]$/, `${sep}index.html`);
      const path = join(folder, name);
      if (name.includes('..') || !existsSync(path) || !statSync(path).isFile()) {
        if (!name.endsWith('favicon.ico')) sent.missing.push(name);
        response.writeHead(404).end();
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
        const small = packed.get(path) ?? gzipSync(readFileSync(path));
        packed.set(path, small);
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
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}/`,
    sent,
    close: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}
