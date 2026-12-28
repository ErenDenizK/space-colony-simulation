/** The few pages around the builds: the one that leads to the current one, and the one for whatever is gone. */

/** Keeps a page out of the results of a search. A file `robots.txt` counts only at the root of a server. */
export const UNLISTED = '<meta name="robots" content="noindex" />';

const page = (title: string, script: string, words: string): string => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    ${UNLISTED}
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="dark" />
    <title>${title}</title>
    <style>
      body { margin: 20vh auto; max-width: 30em; padding: 0 20px; background: #0c0d10; color: #ecebe7; font: 16px/1.5 system-ui, sans-serif; }
      a { color: #f3c779; }
    </style>
    <script>
${script}
    </script>
  </head>
  <body>
    ${words}
  </body>
</html>
`;

/**
 * From an address to the file of a build. Whoever brings a place along goes there, and everybody else to the
 * page where one is chosen. `yer` is the word of that page for a place.
 */
const FILE_FOR = `      const fileFor = (search) => {
        const asked = new URLSearchParams(search);
        asked.delete('numbers');
        return asked.size === 0 || asked.has('yer') ? 'start.html' : '';
      };`;

/** The page at the address of the site. */
export function leadingTo(name: string): string {
  return page(
    'Space colony simulation',
    `${FILE_FOR}
      const { search, hash } = location;
      location.replace(\`./builds/${name}/\${fileFor(search)}\${search}\${hash}\`);`,
    `<p><a href="./builds/${name}/start.html">Space colony simulation</a></p>`,
  );
}

/**
 * What the server answers for an address that leads nowhere. A build that is gone leads to the current one.
 * One that is still there has only lost a file, and leading there would go round in a circle.
 */
export function goneTo(name: string, kept: readonly string[]): string {
  return page(
    'Not here',
    `${FILE_FOR}
      const { pathname, search, hash } = location;
      const [, root, build] = /^(.*?\\/)builds\\/([^/]+)/.exec(pathname) ?? [];
      if (build && !${JSON.stringify(kept)}.includes(build))
        location.replace(\`\${root}builds/${name}/\${fileFor(search)}\${search}\${hash}\`);`,
    '<p>There is nothing at this address.</p>',
  );
}
