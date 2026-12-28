import { createHash, randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from './supabase.js';

const COOKIE = '__Host-dpdp_session';
export const SESSION_DAYS = 90;

// Pages a person can be sent to after signing in.
export const NEXT = {
  calculator: '/dpdp-risk-calculator.html',
  kit: '/starter-kit.html',
};

// Links in emails must point at the deployment being used, so that a preview never links to the live site.
export const siteUrl = () =>
  process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_BRANCH_URL
    ? `https://${process.env.VERCEL_BRANCH_URL}`
    : process.env.SITE_URL || 'https://www.dpdpindia.in';

// Only a hash of each token is stored, so a copy of the database cannot be used to sign in.
export const hash = (token) => createHash('sha256').update(token).digest('hex');
export const newToken = () => randomBytes(32).toString('base64url');

export function setSession(res, token) {
  res.setHeader('Set-Cookie',
    `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${token ? SESSION_DAYS * 86400 : 0}`);
}

export async function getSession(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  const { data, error } = await getSupabaseAdmin()
    .from('registration_tokens')
    .select('token_hash, registration:registrations(id, email, name, organisation, role, notice_version, consented_at, last_sign_in_at)')
    .eq('token_hash', hash(token))
    .eq('kind', 'session')
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();
  if (error) throw error;
  return data?.registration ? data : null;
}

export function redirect(res, path) {
  res.setHeader('Cache-Control', 'no-store');
  res.writeHead(303, { Location: path });
  res.end();
}

// Browsers send this header; another site's form or script would say "cross-site".
export const fromAnotherSite = (req) =>
  !['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site']);
