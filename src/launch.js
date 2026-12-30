// iPhone: Safari gives web pages no AR. Variant Launch opens this same page in a small viewer that does.
// Its script is only loaded on an iPhone or iPad; Android and computers never contact it.
export const KEY = '4LrjWuuJ7i4RD2dCq2m0Gb8wb8X2a0ua'; // from the Launch dashboard. Anyone can see it in the page: it only works on the web addresses authorised there.
const SDK = 'https://launchar.app/sdk/v1', WAIT = 12000, ua = navigator.userAgent;
export const inViewer = /Variant Launch/.test(ua);
export const iPhone = inViewer || /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let asked = null;
// What this iPhone can do: 'here' (AR works on this page), 'open' (it has to be opened in the viewer), or why neither.
export function ready() {
  return asked ??= new Promise((resolve) => {
    if (!KEY) return resolve('nokey');
    const end = (v) => { clearTimeout(late); removeEventListener('unhandledrejection', refused); resolve(v); }, late = setTimeout(() => end('silent'), WAIT);
    const refused = (e) => { if (/Variant API/.test(e.reason?.message)) end('refused'); }; addEventListener('unhandledrejection', refused);
    addEventListener('vlaunch-initialized', (e) => end(e.detail.launchRequired ? 'open' : 'here'), { once: true });
    const s = document.createElement('script'); s.src = `${SDK}?key=${encodeURIComponent(KEY)}`; s.onerror = () => end('blocked'); document.head.append(s);
  });
}
export const WHY = {
  nokey: 'AR on iPhone is not switched on yet. You can still play without AR.',
  silent: 'The iPhone AR viewer did not answer. Check the connection and reload the page.',
  blocked: 'The iPhone AR viewer could not be loaded. A content blocker may be stopping it.',
  refused: 'The iPhone AR viewer refused this web address. It has to be authorised in the Launch account.',
};
// Has to be called straight from a tap. The viewer keeps its own storage, so choices travel in the address.
export function open(choices = {}) { const u = new URL(location.href); for (const [k, v] of Object.entries(choices)) u.searchParams.set(k, v); window.VLaunch.launch(u.href); }
