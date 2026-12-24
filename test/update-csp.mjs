// Rewrites the page's script-src hashes. Run after editing any script in the page.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const scriptHashes = html => [...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)]
  .map(m => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`).join(' ');

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = new URL('../zhaocaimao.html', import.meta.url);
  const html = readFileSync(file, 'utf8');
  writeFileSync(file, html.replace(/script-src [^;]+/, () => 'script-src ' + scriptHashes(html)));
}
