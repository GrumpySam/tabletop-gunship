// The iPhone viewer keeps its screen upright however the phone is held. The AR picture is right either way, because it follows the phone
// itself, so only the controls need turning. Which way the phone is held shows in how far its picture leans against gravity.
// way: 0 upright, 1 on its side with the phone's top to the player's left, -1 with the top to the right.
// right, up: how far the picture's right and top edges point at the sky, -1 to 1. Both are near 0 when looking straight down,
// where nothing can be told, so the controls stay as they are. firm: only turn when it is quite clear.
export function leaning(right, up, way = 0, firm = false) {
  const side = Math.abs(right), tall = Math.abs(up); if (Math.hypot(side, tall) < (way || firm ? 0.5 : 0.15)) return way;
  if (side > tall * (way ? 0.6 : 1.3)) return Math.sign(right);
  return up > 0 ? 0 : way;
}
export class Turned {
  constructor() { this.way = 0; this.next = 0; this.held = 0; }
  update(dt, right, up, firm) {
    const wide = innerWidth > innerHeight, to = wide ? 0 : leaning(right, up, this.way, firm); if (to !== this.next) { this.next = to; this.held = 0; }
    if (to === this.way) return; this.held += dt; if (wide || this.held > (this.way ? 0.6 : 0.3)) this.set(to);
  }
  set(way) {
    this.next = way; this.held = 0; if (way === this.way) return; this.way = way; const page = document.documentElement, css = page.style;
    page.classList.toggle('side-l', way === 1); page.classList.toggle('side-r', way === -1);
    for (const [k, v] of [['--long', `${innerHeight}px`], ['--short', `${innerWidth}px`], ['--vw', `${innerHeight / 100}px`]]) way ? css.setProperty(k, v) : css.removeProperty(k);
    // The screen still calls itself upright, so the landscape layout has to be switched on by hand.
    this.rules ??= [...document.styleSheets].filter((s) => s.href?.startsWith(location.origin)).flatMap((s) => [...s.cssRules]).filter((r) => r.media?.mediaText.includes('orientation: landscape')).map((r) => [r, r.media.mediaText]);
    for (const [r, was] of this.rules) r.media.mediaText = way ? 'all' : was;
  }
}
