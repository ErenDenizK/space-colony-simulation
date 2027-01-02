/**
 * Writes the first picture and the first words into the page file itself, so that they are there before
 * any script has come. The picture of the first world stands in the file, and the others lie beside it.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build, type Plugin } from 'vite';
import type { Made, Still } from '../../src/app/arrival/stills.ts';
import { FIRST_WORLD } from '../../src/core/planet/presets.ts';

const HERE = fileURLToPath(new URL('../../src/app/arrival/', import.meta.url));
const PLACE = '<!-- arrival -->';

/** The part of a finished bundle that matters here. */
type Bundle = Record<
  string,
  { fileName: string; facadeModuleId?: string | null; imports?: string[] }
>;

const read = (name: string): Buffer => readFileSync(`${HERE}${name}`);

function madeStills(): [id: string, made: Made, picture: Buffer][] {
  const list = JSON.parse(read('stills/stills.json').toString()) as Record<string, Made>;
  return Object.entries(list).map(([id, made]) => [id, made, read(`stills/${id}.webp`)]);
}

function fileFor(id: string, picture: Buffer): string {
  return `assets/still-${id}-${createHash('sha256').update(picture).digest('hex').slice(0, 8)}.webp`;
}

/**
 * Asks for the picture of the world in the address. It stands at the very top of the file, because on a slow
 * line the first question gets the first answer, and the scripts are forty times as large.
 */
function askFirst(): string {
  const files = Object.fromEntries(
    madeStills()
      .filter(([id]) => id !== FIRST_WORLD)
      .map(([id, , picture]) => [id, `./${fileFor(id, picture)}`]),
  );
  return `{
    const file = ${JSON.stringify(files)}[new URLSearchParams(location.search).get('planet')];
    if (file) {
      const link = document.createElement('link');
      Object.assign(link, { rel: 'preload', as: 'image', href: file, fetchPriority: 'high' });
      document.head.append(link);
    }
  }`.replaceAll(/\n\s*/g, ' ');
}

/** The script in one piece. */
async function earlyScript(ahead: Record<string, string[]>, isBuilt: boolean): Promise<string> {
  const stills: Record<string, Still> = {};
  for (const [id, { name, rising }, picture] of madeStills()) {
    const inside = `data:image/webp;base64,${picture.toString('base64')}`;
    const beside = isBuilt ? `./${fileFor(id, picture)}` : `/src/app/arrival/stills/${id}.webp`;
    stills[id] = { name, rising, url: id === FIRST_WORLD ? inside : beside };
  }
  const made = await build({
    configFile: false,
    logLevel: 'error',
    define: {
      STILLS: JSON.stringify(stills),
      FIRST: JSON.stringify(FIRST_WORLD),
      AHEAD: JSON.stringify(ahead),
    },
    build: {
      write: false,
      emptyOutDir: false,
      target: 'es2022',
      lib: { entry: `${HERE}early.ts`, formats: ['iife'], name: 'early' },
    },
  });
  const [{ output }] = [made].flat() as unknown as [{ output: { code: string }[] }];
  return output[0]!.code;
}

/** What each face and the worker need, so that the browser asks for it before the main script does. */
function filesAhead(bundle: Bundle, common: readonly string[]): Record<string, string[]> {
  const chunks = Object.values(bundle);
  const worker = chunks.filter(({ fileName }) => /worker-[^/]*\.js$/.test(fileName));
  const face = (path: string): string[] => {
    const own = chunks.find((one) => one.facadeModuleId?.endsWith(path));
    return own ? [own.fileName, ...(own.imports ?? [])] : [];
  };
  const files = (path: string): string[] => [
    ...new Set([
      ...common,
      ...[...face(path), ...worker.map(({ fileName }) => fileName)].map((name) => `./${name}`),
    ]),
  ];
  return {
    old: files('/app/sheet.ts'),
    edges: files('/app/edges/face.ts'),
    others: [...common],
  };
}

export function arrivalPlugin(): Plugin {
  let isBuilt = false;
  return {
    name: 'colony-arrival',
    configResolved(config) {
      isBuilt = config.command === 'build';
    },
    generateBundle() {
      if (this.environment.name !== 'client') return;
      for (const [id, , picture] of madeStills())
        if (id !== FIRST_WORLD)
          this.emitFile({ type: 'asset', fileName: fileFor(id, picture), source: picture });
    },
    transformIndexHtml: {
      order: 'post',
      async handler(page, { bundle }) {
        if (!page.includes(PLACE)) return page;
        // The browser would ask for these before it has read the first line that belongs to the picture.
        const common: string[] = [];
        const html = page.replaceAll(
          /\s*<link rel="modulepreload"[^>]* href="([^"]+)">/g,
          (_, file: string) => {
            common.push(file);
            return '';
          },
        );
        const ahead = bundle ? filesAhead(bundle as Bundle, common) : {};
        const script = await earlyScript(ahead, isBuilt);
        const style = read('early.css')
          .toString()
          .replaceAll(/\/\*[\s\S]*?\*\/|\n\s*/g, ' ');
        // Replaced by a function, or a dollar sign in the script would mean something.
        return html
          .replace(/<meta charset[^>]*>/, (meta) =>
            isBuilt ? `${meta}\n    <script>${askFirst()}</script>` : meta,
          )
          .replace('</head>', () => `<style>${style}</style>\n  </head>`)
          .replace(PLACE, () => `<script>${script.trim()}</script>`);
      },
    },
  };
}
