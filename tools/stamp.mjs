// Marks every script and the layout file with a hash of its contents, in both pages. Phones keep files for ten minutes, each on its own clock,
// so without this an update can reach them half old and half new. Run it after any change to src/, before committing: node tools/stamp.mjs
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'; import { createHash } from 'node:crypto'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url))), text = (f) => readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');
export const PAGES = ['index.html', 'check.html'];
const short = (s) => createHash('sha256').update(s).digest('hex').slice(0, 8), list = (d) => readdirSync(path.join(root, d), { recursive: true }).map((f) => `${d}/${String(f).replaceAll('\\', '/')}`);
export function stamp(page) {
  const files = [...list('src'), ...list('vendor')].filter((f) => /\.(js|css)$/.test(f)).sort(), hash = Object.fromEntries(files.map((f) => [f, short(text(f))]));
  const map = { imports: Object.fromEntries(files.filter((f) => f.endsWith('.js')).map((f) => [`./${f}`, `./${f}?v=${hash[f]}`])) };
  const html = text(page).replace(/<!-- versions -->[\s\S]*?<!-- \/versions -->\n/, '').replace(/((?:href|src)=")(src\/[\w./-]+?)(?:\?v=\w+)?"/g, (_, a, f) => `${a}${f}?v=${hash[f]}"`);
  return html.replace('</head>', () => `<!-- versions -->\n<meta name="version" content="${short(JSON.stringify(hash)).slice(0, 6)}">\n<script type="importmap">\n${JSON.stringify(map, null, 1)}\n</script>\n<!-- /versions -->\n</head>`);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const p of PAGES) { const now = stamp(p); if (now !== text(p)) writeFileSync(path.join(root, p), now); console.log(p, now.match(/name="version" content="(\w+)"/)[1]); }
