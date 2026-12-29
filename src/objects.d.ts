/** Made by `tools/objects/plugin.ts`. */
declare module 'virtual:objects' {
  const manifest: Readonly<
    Record<
      string,
      import('./view/objects/manifest.ts').ObjectEntry & {
        bulk?: string;
        outline: import('./view/objects/outline.ts').OutlineEntry;
      }
    >
  >;
  export default manifest;
}
