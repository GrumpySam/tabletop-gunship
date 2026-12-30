// The iPhone viewer keeps its screen upright however the phone is held. The AR picture is right either way, because it follows the phone
// itself, so only the controls need turning. Which way the phone is held shows in how far its picture leans against gravity.
// way: 0 upright, 1 on its side with the phone's top to the player's left, -1 with the top to the right.
// right, up: how far the picture's right and top edges point at the sky, -1 to 1. Both are near 0 when looking straight down,
// where nothing can be told, so the controls stay as they are. firm: only turn when it is quite clear.
export function leaning(right, up, way = 0, firm = false) {
  const side = Math.abs(right), tall = Math.abs(up); if (Math.hypot(side, tall) < (way ? 0.5 : firm ? 0.25 : 0.15)) return way;
  if (side > tall * (way ? 0.6 : 1.3)) return Math.sign(right);
  return up > 0 ? 0 : way;
}
export class Turned {
  constructor() { this.way = 0; this.next = 0; this.held = 0; this.hand = false; this.turns = 0; this.last = 1; }
  update(dt, right, up, firm) {
    this.right = right; this.up = up; if (Math.abs(right) > 0.1) this.last = Math.sign(right); const wide = innerWidth > innerHeight; if (this.way && this.size !== `${innerWidth}x${innerHeight}`) this.lay(); if (this.hand && !wide) return;
    const to = wide ? 0 : leaning(right, up, this.way, firm); if (to !== this.next) { this.next = to; this.held = 0; }
    if (to === this.way) return; this.held += dt; if (wide || this.held > (this.way || firm ? 0.6 : 0.3)) this.set(to);
  }
  // For when the lean gives the wrong answer: one side, the other, upright. The game then leaves it alone until it is left.
  byHand() { this.hand = true; this.set(this.way === 0 ? this.last : this.way === this.last ? -this.last : 0); }
  reset() { this.hand = false; this.set(0); }
  // Turns everything on the page but the AR picture. Written on the element itself, so that it cannot go missing with an old layout file.
  lay() {
    const way = this.way, page = document.documentElement, app = document.getElementById('app').style; this.size = `${innerWidth}x${innerHeight}`;
    page.classList.toggle('side-l', way === 1); page.classList.toggle('side-r', way === -1); if (way) page.style.setProperty('--vw', `${innerHeight / 100}px`); else page.style.removeProperty('--vw');
    const how = { left: '50%', top: '50%', right: 'auto', bottom: 'auto', width: `${innerHeight}px`, height: `${innerWidth}px`, transform: `translate(-50%, -50%) rotate(${way * 90}deg)` }; for (const k in how) app[k] = way ? how[k] : '';
  }
  set(way) {
    this.next = way; this.held = 0; if (way === this.way) return; this.way = way; this.turns++; this.lay();
    // The screen still calls itself upright, so the landscape layout has to be switched on by hand.
    this.rules ??= [...document.styleSheets].filter((s) => s.href?.startsWith(location.origin)).flatMap((s) => [...s.cssRules]).filter((r) => r.media?.mediaText.includes('orientation: landscape')).map((r) => [r, r.media.mediaText]);
    for (const [r, was] of this.rules) r.media.mediaText = way ? 'all' : was;
  }
  report() { return `${this.way ? 'sideways, buttons turned' : innerWidth > innerHeight ? 'sideways' : 'upright'}${this.hand ? ' by hand' : ''}, turned ${this.turns}, lean ${(this.right ?? 0).toFixed(2)} ${(this.up ?? 0).toFixed(2)}, page ${innerWidth}x${innerHeight}`; }
}
