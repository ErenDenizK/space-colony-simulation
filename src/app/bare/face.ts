import { make } from '../dom.ts';
import { PlayFace } from '../play/play-face.ts';
import type { Visit } from '../visit.ts';

export class Bare extends PlayFace {
  private readonly text = make('pre');
  private readonly dot = make('i');
  constructor(visit: Visit) {
    super(visit);
    this.dot.style.cssText = 'position:fixed;width:8px;height:8px;background:red;border-radius:50%';
    this.text.style.cssText =
      'position:fixed;left:10px;top:10px;color:#fff;font:12px monospace;white-space:pre-wrap;width:420px;pointer-events:none';
    document.body.append(this.text, this.dot);
    document.head.append(
      make('style', {
        text: '#view{position:fixed;inset:0;width:100%;height:100%} body{margin:0;overflow:hidden;background:#000} .still{position:fixed;inset:0;opacity:0;pointer-events:none}.border[hidden]{display:none}',
      }),
    );
    (window as never as { face: Bare }).face = this;
  }
  get hands() {
    return this.play;
  }
  protected update(): void {
    const { card, commands, tools, tool } = this.play;
    this.text.textContent = JSON.stringify(
      {
        year: this.year,
        people: this.people,
        main: this.visit.mainWords,
        offers: this.visit.offers.map((o) => o.text),
        card,
        deeds: commands.map((d) => d.words),
        tools: tools.map((t) => t.name),
        tool,
        news: this.news.slice(0, 2).map((n) => n.text),
      },
      null,
      1,
    );
  }
  protected place(): void {
    const spot = this.play.spot();
    this.dot.hidden = !spot;
    if (spot) this.dot.style.transform = `translate(${spot.x - 4}px, ${spot.y - 4}px)`;
  }
}
