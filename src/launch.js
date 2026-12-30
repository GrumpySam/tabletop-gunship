// iPhone: Safari gives web pages no AR. Variant Launch opens this same page in a small viewer that does.
// Its script is only loaded on an iPhone or iPad; Android and computers never contact it.
export const KEY = '4LrjWuuJ7i4RD2dCq2m0Gb8wb8X2a0ua'; // from the Launch dashboard. Anyone can see it in the page: it only works on the web addresses authorised there.
const SDK = 'https://launchar.app/sdk/v1', WAIT = 12000, ua = navigator.userAgent;
export const inViewer = /Variant Launch/.test(ua);
export const iPhone = inViewer || /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let asked = null;
export let browser = null; // which iPhone browser this is, in the viewer's own words
// What this iPhone can do: 'here' (AR works on this page), 'open' (it has to be opened in the viewer), or why neither.
export function ready() {
  return asked ??= new Promise((resolve) => {
    if (!KEY) return resolve('nokey');
    const end = (v) => { clearTimeout(late); removeEventListener('unhandledrejection', refused); resolve(v); }, late = setTimeout(() => end('silent'), WAIT);
    const refused = (e) => { if (/Variant API/.test(e.reason?.message)) end('refused'); }; addEventListener('unhandledrejection', refused);
    addEventListener('vlaunch-initialized', (e) => { browser = e.detail.browser ?? null; end(e.detail.launchRequired ? 'open' : 'here'); }, { once: true });
    const s = document.createElement('script'); s.src = `${SDK}?key=${encodeURIComponent(KEY)}`; s.onerror = () => end('blocked'); document.head.append(s);
  });
}
export const WHY = {
  nokey: 'AR on iPhone is not switched on yet. You can still play without AR.',
  silent: 'The iPhone AR viewer did not answer. Check the connection and reload the page.',
  blocked: 'The iPhone AR viewer could not be loaded. A content blocker may be stopping it.',
  refused: 'The iPhone AR viewer refused this page. Its address has to be authorised in the Launch account, and the free page views for the month may be used up.',
};
// The viewer only opens from an ordinary Safari tab. { sure, text } anywhere else, or null when all seems well.
// sure: false when it is only a guess, so the button must keep working.
export function elsewhere(kind = browser, agent = ua) {
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//.test(agent)) return { sure: true, text: 'On iPhone, AR only starts from Safari. Copy the link and open it there.' };
  if (kind?.startsWith('wk-')) return { sure: true, text: 'This page is open inside another app. For AR, copy the link and open it in Safari.' };
  if (kind === 'private-safari') return { sure: false, text: 'If no card appears, open this page in an ordinary Safari tab. AR cannot start from a private one.' };
  return kind === 'wkwebview' ? { sure: false, text: 'If no card appears, open this page in Safari itself.' } : null;
}
// Has to be called straight from a tap. The viewer keeps its own storage, so choices travel in the address. t: a new address each time, so the viewer never opens an old copy.
export function open(choices = {}) { const u = new URL(location.href); for (const [k, v] of Object.entries(choices)) u.searchParams.set(k, v); u.searchParams.set('t', Date.now().toString(36)); window.VLaunch.launch(u.href); }
