// The iPhone viewer keeps its screen upright however the phone is held. So inside it the game does what landscape games on iPhone do:
// everything lies on its side from the first screen on, and the player turns the phone to match. The AR picture needs no turning, because
// it follows the phone itself. Should a viewer ever turn its own screen, the page becomes wider than high and all of this switches itself off.
// way: 0 not turned, 1 with the phone's top to the player's left, -1 with the top to the right.
// right: how far the picture's right edge points at the sky, -1 to 1. Clearly the wrong way round means the player holds the phone the other way.
export const wrongWay = (right, way) => right * way < -0.5;
export class Turned {
  constructor(on) {
    Object.assign(this, { on, way: 0, last: 1, held: 0, hand: false, turns: 0, right: 0 }); if (!on) return;
    for (const e of ['resize', 'load']) addEventListener(e, () => this.fit()); this.fit();
  }
  fit() { if (!this.on) return; this.set(innerWidth > innerHeight ? 0 : this.way || this.last); this.lay(); }
  update(dt, right) { this.right = right; this.held = !this.hand && wrongWay(right, this.way) ? this.held + dt : 0; if (this.held > 0.6) this.set(-this.way); }
  // By hand. The game then leaves it alone until the player goes back to the first screen.
  flip() { this.hand = true; if (this.way) this.set(-this.way); }
  set(way) { this.held = 0; if (way === this.way) return; this.way = way; if (way) this.last = way; this.turns++; this.lay(); }
  // Turns everything on the page but the AR picture. Written on the element itself, so that it cannot go missing with an old layout file.
  lay() {
    const way = this.way, page = document.documentElement, app = document.getElementById('app').style;
    page.classList.toggle('side-l', way === 1); page.classList.toggle('side-r', way === -1); if (way) page.style.setProperty('--vw', `${innerHeight / 100}px`); else page.style.removeProperty('--vw');
    const how = { left: '50%', top: '50%', right: 'auto', bottom: 'auto', width: `${innerHeight}px`, height: `${innerWidth}px`, transform: `translate(-50%, -50%) rotate(${way * 90}deg)` }; for (const k in how) app[k] = way ? how[k] : '';
    // The screen still calls itself upright, so the landscape layout has to be switched on by hand.
    if (!this.rules?.length) this.rules = [...document.styleSheets].filter((s) => s.href?.startsWith(location.origin)).flatMap((s) => [...s.cssRules]).filter((r) => r.media?.mediaText.includes('orientation: landscape')).map((r) => [r, r.media.mediaText]);
    for (const [r, was] of this.rules) r.media.mediaText = way ? 'all' : was;
  }
  report() { return `${this.way ? `laid sideways, phone's top to the ${this.way > 0 ? 'left' : 'right'}` : 'the screen turned by itself'}${this.hand ? ', flipped by hand' : ''}, changed ${this.turns} times, lean ${this.right.toFixed(2)}, page ${innerWidth}x${innerHeight}`; }
}
