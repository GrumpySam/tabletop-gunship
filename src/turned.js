// Some screens stay upright however the phone is held: the iPhone viewer's always, and Chrome's on Android for as long as an AR session lasts
// that was started with the phone upright. There the game does what landscape games do: everything lies on its side, and the player turns the
// phone to match. The AR picture needs no turning, because it follows the phone itself. When the page is wider than high, all of this is off.
// way: 0 not turned, 1 with the phone's top to the player's left, -1 with the top to the right.
// right: how far the picture's right edge points at the sky, -1 to 1. Clearly the wrong way round means the player holds the phone the other way.
export const wrongWay = (right, way) => right * way < -0.5;
export class Turned {
  constructor(on) {
    Object.assign(this, { on, way: 0, last: 1, held: 0, hand: false, turns: 0, right: 0, standing: false });
    for (const e of ['resize', 'load']) addEventListener(e, () => this.fit()); this.fit();
  }
  use(on) { this.on = on; this.hand = this.standing = false; if (on) this.fit(); else this.set(0); }
  fit() { if (!this.on) return; this.wide = innerWidth; this.high = innerHeight; this.set(innerWidth > innerHeight ? 0 : this.way || this.last); this.lay(); }
  // up: the same for the picture's top edge. standing: the phone is clearly still held upright.
  update(dt, right, up) { if (this.wide !== innerWidth || this.high !== innerHeight) this.fit(); this.right = right; this.standing = !!this.way && up > 0.5 && Math.abs(right) < 0.25; this.held = !this.hand && wrongWay(right, this.way) ? this.held + dt : 0; if (this.held > 0.6) this.set(-this.way); }
  // By hand. The game then leaves it alone until the player goes back to the first screen.
  flip() { this.hand = true; if (this.way) this.set(-this.way); }
  set(way) { this.held = 0; if (way === this.way) return; this.way = way; if (way) this.last = way; this.turns++; this.lay(); }
  // Turns everything on the page but the AR picture. Written on the element itself, so that it cannot go missing with an old layout file.
  lay() {
    const way = this.way, page = document.documentElement, app = document.getElementById('app').style;
    page.classList.toggle('side-l', way === 1); page.classList.toggle('side-r', way === -1); for (const [k, size] of [['--vw', innerHeight], ['--vh', innerWidth]]) if (way) page.style.setProperty(k, `${size / 100}px`); else page.style.removeProperty(k);
    const how = { left: '50%', top: '50%', right: 'auto', bottom: 'auto', width: `${innerHeight}px`, height: `${innerWidth}px`, transform: `translate(-50%, -50%) rotate(${way * 90}deg)` }; for (const k in how) app[k] = way ? how[k] : '';
    // The screen still calls itself upright, so the landscape layout has to be switched on by hand.
    if (!this.rules?.length) this.rules = [...document.styleSheets].filter((s) => s.href?.startsWith(location.origin)).flatMap((s) => [...s.cssRules]).filter((r) => r.media?.mediaText.includes('orientation: landscape')).map((r) => [r, r.media.mediaText]);
    for (const [r, was] of this.rules) r.media.mediaText = way ? 'all' : was;
  }
  report() { return `${this.way ? `laid sideways, phone's top to the ${this.way > 0 ? 'left' : 'right'}` : 'the screen turned by itself'}${this.hand ? ', flipped by hand' : ''}, changed ${this.turns} times, lean ${this.right.toFixed(2)}, page ${innerWidth}x${innerHeight}`; }
}
