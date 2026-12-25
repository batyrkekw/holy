// Copies the app to a folder for publishing as a Claude artifact: node tools/build-artifact.mjs <folder>
// The host supplies its own security policy and no install support, so those tags are left out.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), out = process.argv[2];
if (!out) { console.error('Usage: node tools/build-artifact.mjs <folder>'); process.exit(1); }
mkdirSync(out, { recursive: true });
for (const d of ['css', 'js', 'fonts', 'vendor']) cpSync(root + d, `${out}/${d}`, { recursive: true });
mkdirSync(`${out}/icons`, { recursive: true }); cpSync(`${root}icons/stone.png`, `${out}/icons/stone.png`);
writeFileSync(`${out}/index.html`, readFileSync(`${root}index.html`, 'utf8').replace(/<!-- standalone-only: start -->[\s\S]*?<!-- standalone-only: end -->\n/, ''));
