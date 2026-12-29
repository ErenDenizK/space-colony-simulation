import { Studio } from './studio';

/** A film: what stands in the studio, and where everything is at each moment. */
export interface Film {
  seconds: number;
  /** Returns what moves everything to a moment. It must depend on nothing but the time. */
  build: (studio: Studio, query: URLSearchParams) => Promise<(timeSeconds: number) => void>;
}

declare global {
  interface Window {
    film?: { seconds: number; draw: (timeSeconds: number) => string; error?: string };
  }
}

/** Every file in `films/` is a film, called by its name. */
const films = import.meta.glob<{ film: Film }>('./films/*.ts');

async function start(): Promise<void> {
  const query = new URLSearchParams(window.location.search);
  const name = query.get('film') ?? '';
  const load = films[`./films/${name}.ts`];
  if (!load) throw new Error(`Unknown film "${name}". Known: ${Object.keys(films).join(', ')}`);
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const [width = 1280, height = 720] = (query.get('size') ?? '').split('x').map(Number);
  const studio = new Studio(canvas, width, height);
  const { film } = await load();
  const move = await film.build(studio, query);
  const draw = (timeSeconds: number): string => {
    move(timeSeconds);
    studio.render();
    return canvas.toDataURL('image/jpeg', 0.93);
  };
  window.film = { seconds: film.seconds, draw };
  if (query.get('play') === '1')
    studio.renderer.setAnimationLoop((ms) => {
      move((ms / 1000) % film.seconds);
      studio.render();
    });
}

start().catch((error: unknown) => {
  const text = error instanceof Error ? (error.stack ?? error.message) : String(error);
  window.film = { seconds: 0, draw: () => '', error: text };
});
