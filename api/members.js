import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getSupabaseAdmin } from './_lib/supabase.js';
import { open } from './_lib/seal.js';
import { getSession, redirect } from './_lib/session.js';

const DIR = join(process.cwd(), 'api', '_sealed');
const FILES = JSON.parse(readFileSync(join(DIR, 'files.json'), 'utf8'));
let privateKey;

async function getPrivateKey() {
  if (!privateKey) {
    const { data, error } = await getSupabaseAdmin()
      .from('site_secrets').select('value').eq('name', 'members_private_key').single();
    if (error) throw error;
    privateKey = data.value;
  }
  return privateKey;
}

// vercel.json sends each members-only address here.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    return res.status(405).send('Method not allowed');
  }
  const path = String(req.query.path || '');
  try {
    if (!(await getSession(req))) {
      return redirect(res, `/register.html?next=${path.startsWith('starter-kit') ? 'kit' : 'calculator'}`);
    }
    if (!Object.hasOwn(FILES, path)) return res.status(404).send('Not found');
    const { file, type, download } = FILES[path];
    const data = open(await getPrivateKey(), path, readFileSync(join(DIR, file)));
    res.setHeader('Content-Type', type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (download) res.setHeader('Content-Disposition', `attachment; filename="${path.split('/').pop()}"`);
    return res.status(200).send(data);
  } catch (err) {
    console.error('members: unexpected error', err);
    return res.status(500).send('This page could not be opened just now. Please try again in a few minutes.');
  }
}
