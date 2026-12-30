// Decides how the gunsight reaches the screen in AR.
//   With AR:  drawn once per AR update. Works everywhere, but many phones hold that to 30 a second.
//   Smooth:   drawn at the screen's own rate, with AR only tracking the phone. Needs a phone with power to spare.
// Nothing is guessed from the phone's name. It watches, tries the smooth way for a moment, and keeps it only if it really is smoother.
// The first moments of a mission are left out, and one long hitch (loading, compiling) must never decide: middle values, not averages.
const WARM = 1.5, LOOKS = 4, WATCH = 1, SETTLE = 0.5, TRY = 2.5, CHECK = 2.5;
const middle = (a, q = 0.5) => { if (!a.length) return Infinity; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; };
export class Smooth {
  // want: auto, on or off. failed: this phone could not keep up on earlier tries.
  constructor(want = 'auto', failed = false) {
    this.want = want; this.arRate = null; this.bad = 0; this.looks = 0; this.settle = WARM; this.reset();
    [this.state, this.why] = want === 'on' ? ['on', 'chosen by hand'] : want === 'off' ? ['off', 'chosen by hand'] : failed ? ['off', 'too slow on earlier tries'] : ['watch', 'still checking'];
  }
  get direct() { return this.state === 'try' || this.state === 'on'; }
  get busy() { return this.state === 'watch' || this.state === 'try'; } // picture quality should hold still while this measures
  reset() { this.arT = []; this.screenT = []; this.work = []; this.t = 0; }
  ar(dt) { if (dt > 0 && dt < 0.5) this.every = this.every ? this.every + (dt - this.every) * 0.05 : dt; if (dt > 0 && this.arT.length < 2000) this.arT.push(dt); }
  screen(dt) { if (dt > 0 && this.screenT.length < 2000) this.screenT.push(dt); }
  go(state, why) { this.state = state; this.why = why; this.bad = 0; this.reset(); return true; }
  // Once per frame of play. dt: seconds since the last one. work: milliseconds of our own code in it. Returns true when the way of drawing changes.
  step(dt, work) {
    if (this.want !== 'auto' || this.state === 'off') return false;
    dt = Math.min(dt, 0.1); this.t += dt; if (this.settle > 0) { this.settle -= dt; if (this.settle <= 0) this.reset(); return false; }
    this.work.push(work);
    if (this.state === 'watch') {
      if (this.t < WATCH || this.work.length < 10) return false; const ar = this.arRate = middle(this.arT), screen = middle(this.screenT), cost = middle(this.work);
      if (ar <= 1 / 48) return this.go('off', 'AR is already smooth');
      if (screen > ar * 0.7) return this.go('off', 'the screen gives no extra frames during AR');
      if (cost > 9 && ++this.looks < LOOKS) { this.reset(); return false; } // perhaps only a busy moment: look again
      if (cost > 9) return this.go('off', `this phone is busy enough (${cost.toFixed(0)} ms a frame)`);
      this.go('try', 'trying'); this.settle = SETTLE; return true;
    }
    if (this.t < (this.state === 'try' ? TRY : CHECK)) return false;
    const mid = middle(this.screenT), late = middle(this.screenT, 0.9), ar = middle(this.arT), fps = Math.round(1 / mid), starved = ar > this.arRate * 1.5;
    if (this.state === 'try') return mid <= 1 / 45 && late <= 1 / 24 && !starved ? this.go('on', 'this phone keeps up') : this.go('off', starved ? 'it slowed the tracking' : `only reached ${fps} fps`);
    this.bad = mid > 1 / 40 || starved ? this.bad + 1 : 0; this.reset(); // picture quality gets a chance to help before this gives up
    return this.bad >= 3 ? this.go('off', starved ? 'the tracking slowed down during play' : `dropped to ${fps} fps during play`) : false;
  }
}
