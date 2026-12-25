/** Gives the page the objects: a list to import, and their meshes to load. */

import { createReadStream, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';
import { makeObjects } from './make.ts';

const LIST = 'virtual:objects';

export function objectsPlugin(): Plugin {
  return {
    name: 'colony-objects',
    resolveId: (id) => (id === LIST ? `\0${LIST}` : null),
    async load(id) {
      if (id !== `\0${LIST}`) return null;
      const { manifest } = await makeObjects();
      return `export default ${JSON.stringify(manifest)};`;
    },
    configureServer(server) {
      server.middlewares.use('/models', (request, response, next) => {
        void makeObjects().then(({ files }) => {
          const file = files.get(path.basename(request.url ?? ''));
          if (!file) return next();
          response.setHeader('Content-Type', 'application/octet-stream');
          createReadStream(file).pipe(response);
        }, next);
      });
    },
    async generateBundle(options) {
      // Workers are built on their own and import no objects.
      if (!options.dir || this.environment.name !== 'client') return;
      const { files } = await makeObjects();
      for (const [name, file] of files)
        this.emitFile({ type: 'asset', fileName: `models/${name}`, source: readFileSync(file) });
    },
  };
}
