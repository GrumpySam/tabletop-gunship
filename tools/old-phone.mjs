// Stands in for an old phone, to catch code that is too heavy before it reaches one.
//   node tools/old-phone.mjs [--slow 8] [--level 2] [--dir other/copy] [--port 8120] [--loadout g25,r70f,m179] [--mission canyon] [--moment slide] [--only script]
// With a loadout it keeps switching between the three weapons and fires them all.
// --moment slide measures the canyon wall coming down instead of the last stand.
// Plays the last stand, firing, in a hidden Edge or Chrome made to look like a touch phone. Two measurements:
//   script    our own code and the browser's drawing calls, with the processor slowed down `slow` times
//   graphics  the same frames drawn without a graphics card, so every pixel, corner and pass costs time
// It cannot copy a real graphics chip, heat, or the camera and tracking work of AR. Script time is comparable
// with a slow phone. Graphics time is only good for comparing one version with another.
import { spawn } from 'node:child_process'; import { existsSync, mkdtempSync } from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; }, slow = Number(arg('slow', 8)), level = arg('level', '2'), port = Number(arg('port', 8120)), dir = arg('dir', fileURLToPath(new URL('..', import.meta.url)));
// Limits a frame. AR runs at 30 frames a second at best on many phones: 33 ms, of which script may use 20 and tracking needs much of the rest.
export const TARGET = { script: 20, graphics: 60, calls: 60, tris: 100000 };
const exe = [process.env.BROWSER_EXE, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && existsSync(p)); if (!exe) throw new Error('No Chrome or Edge found. Set BROWSER_EXE.');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function session(port, flags, work) {
  const server = spawn(process.execPath, ['tools/serve.mjs'], { cwd: dir, env: { ...process.env, PORT: port }, stdio: 'ignore' }), browser = spawn(exe, ['--headless=new', '--mute-audio', '--autoplay-policy=no-user-gesture-required', '--no-first-run', `--user-data-dir=${mkdtempSync(path.join(os.tmpdir(), 'old-phone-'))}`, `--remote-debugging-port=${port + 1000}`, ...flags, 'about:blank'], { stdio: 'ignore' }); let ws;
  try {
    let page; for (let i = 0; i < 60 && !page; i++) { await wait(250); try { page = (await (await fetch(`http://127.0.0.1:${port + 1000}/json`)).json()).find((x) => x.type === 'page'); } catch { /* still starting */ } }
    ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; }); let id = 0; const open = {}; ws.onmessage = (m) => { const d = JSON.parse(m.data); open[d.id]?.(d); };
    const call = (method, params = {}) => new Promise((r) => { open[++id] = r; ws.send(JSON.stringify({ id, method, params })); }), run = async (code) => { const r = await call('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{const wait=(ms)=>new Promise(r=>setTimeout(r,ms));${code}})()` }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails.exception?.description)); return r.result.result.value; };
    await call('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 2.6, mobile: true }); await call('Emulation.setTouchEmulationEnabled', { enabled: true }); await call('Page.navigate', { url: `http://localhost:${port}/?debug&seed=6&mission=${arg('mission', 'boatIn')}&quality=${level}` }); await wait(2000);
    return await work(call, run);
  } finally { try { ws?.send(JSON.stringify({ id: 1e6, method: 'Browser.close' })); } catch { /* gone */ } await wait(400); browser.kill(); server.kill(); }
}
const lastStand = `const want='${arg('mission', 'boatIn')}';game.options.mission=want;await game.begin('mission',false);await wait(500);document.getElementById('place-set').click();await wait(200);document.getElementById('place-set').click();await wait(400);const s=game.sim();game.g.paused=true;for(let n=0;!(${arg('moment') === 'slide' ? `s.stage==='fall'` : `s.phase==='hold'&&s.phaseTime>22`});n++){if(n>40000)throw new Error('never got there');for(const m of s.squad)m.hp=100;if(s.works[0]&&s.phaseTime>4)s.hurtWork(s.works[0],5);s.step(null);if(n%20==0)s.drain();}s.drain();if(s.level.missionKey!==want)throw new Error('measured '+s.level.missionKey);game.g.paused=false;`;
// Script time: everything the page's main thread does per frame, from the browser's own counters.
const kit = arg('loadout', ''), fit = kit && `{const[gun,rocket,missile]='${kit}'.split(',');game.pilot.change((d)=>Object.assign(d.loadouts[d.using],{gun,rocket,missile}));}`, mix = kit ? `let n=0;setInterval(()=>{n++;game.g.trigger=n%4!==0;if(n%4===0)game.g.weapon=['cannon','rockets','atgm'][n/4%3];},250);` : '';
const script = await session(port, [], async (call, run) => {
  await run(fit + lastStand + mix + `game.g.trigger=true;setInterval(()=>{for(const m of s.squad)m.hp=100;},100);`); await call('Emulation.setCPUThrottlingRate', { rate: slow }); await wait(2500); await call('Performance.enable');
  const read = async () => Object.fromEntries((await call('Performance.getMetrics')).result.metrics.map((m) => [m.name, m.value])), count = `return game.renderer.info.render.frame`; const a = await read(), n = await run(`window.n0=0;const tick=()=>{window.n0++;requestAnimationFrame(tick)};tick();return 0`); await wait(7000); const b = await read(), frames = await run('return window.n0');
  return { script: +((b.TaskDuration - a.TaskDuration) * 1000 / frames).toFixed(1), fps: Math.round(frames / (b.Timestamp - a.Timestamp)) };
});
if (arg('only', '') === 'script') { console.log(`Old phone stand-in: processor ${slow}x slower. Script, one frame: ${script.script} ms (limit ${TARGET.script}). Loop ran at ${script.fps} fps.`); process.exit(script.script <= TARGET.script ? 0 : 1); }
const g = await session(port + 1, ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'], (call, run) => run(`const{bench}=await import('/tools/frame-bench.js');let q=null;try{q=(await import('/src/view/quality.js')).LEVELS[${level}]}catch{}return bench(game,{width:1170,height:540,frames:8,level:q})`));
if (Math.min(g.close.tris, g.wide.tris) < 10000) { console.log('BROKEN: the village was not drawn, so the graphics numbers mean nothing.', JSON.stringify(g)); process.exit(2); }
const rows = [['Script, one frame', script.script, TARGET.script, 'ms'], ['Graphics, zoomed in 2×', g.close.total, TARGET.graphics, 'ms'], ['Graphics, normal view', g.wide.total, TARGET.graphics, 'ms'], ['Most draws', Math.max(g.close.calls, g.wide.calls), TARGET.calls, ''], ['Most triangles', Math.max(g.close.tris, g.wide.tris), TARGET.tris, '']];
console.log(`Old phone stand-in: processor ${slow}x slower, picture ${g.picture}, quality level ${level}. Loop ran at ${script.fps} fps.`); for (const [name, got, max, unit] of rows) console.log(`${got <= max ? 'ok  ' : 'OVER'} ${name}: ${got} ${unit} (limit ${max})`);
process.exit(rows.every(([, got, max]) => got <= max) ? 0 : 1);
