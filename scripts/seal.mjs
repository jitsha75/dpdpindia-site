// Adds or updates a members-only file, encrypted, so that it can be committed to this public repository.
//   node scripts/seal.mjs <local file> <address on the site>
//   node scripts/seal.mjs ~/kit/starter-kit.html starter-kit.html
// Never commit the unencrypted file. The addresses also need a rewrite in vercel.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seal } from '../api/_lib/seal.js';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip',
};
const [source, path] = process.argv.slice(2);
const type = TYPES[extname(path || '')];
if (!source || !type || !/^[a-z0-9][a-z0-9/.-]*$/.test(path) || path.includes('..')) {
  console.error('Usage: node scripts/seal.mjs <local file> <address, ending in ' + Object.keys(TYPES).join(' ') + '>');
  process.exit(1);
}
const data = readFileSync(source);
if (data.length > 4e6) {
  console.error('Too large: Vercel functions can send at most 4.5 MB.');
  process.exit(1);
}
const dir = fileURLToPath(new URL('../api/_sealed/', import.meta.url));
const files = JSON.parse(readFileSync(dir + 'files.json', 'utf8'));
const file = path.replaceAll('/', '__') + '.sealed';
writeFileSync(dir + file, seal(readFileSync(dir + 'public-key.txt', 'utf8').trim(), path, data));
files[path] = { file, type, ...(type.startsWith('text/html') ? {} : { download: true }) };
writeFileSync(dir + 'files.json', JSON.stringify(files, null, 2) + '\n');
console.log('Sealed', path);
