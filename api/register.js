import { getSupabaseAdmin } from './_lib/supabase.js';
import { sendAccessEmail } from './_lib/email.js';
import { NEXT, hash, newToken, redirect, siteUrl } from './_lib/session.js';

const EMAIL_RE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const HOUR = 3600e3;
const PER_EMAIL = 5; // links to one address in an hour
const PER_SITE = 60; // links to all addresses in an hour

const text = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).send('Method not allowed');
  }

  const body = req.body || {};
  const next = Object.hasOwn(NEXT, body.next) ? body.next : 'calculator';
  const back = (state) => redirect(res, `/register.html?next=${next}&state=${state}`);

  try {
    if (body.website) return back('sent'); // hidden field that only bots fill in

    const signIn = body.mode === 'signin';
    const email = String(body.email || '').trim().toLowerCase();
    if (email.length > 254 || !EMAIL_RE.test(email)) return back('invalid_email');
    if (!signIn && body.agree !== 'yes') return back('no_consent');

    const supabase = getSupabaseAdmin();
    const count = async (forEmail) => {
      let q = supabase.from('registration_tokens').select('token_hash', { count: 'exact', head: true })
        .eq('kind', 'link').gt('created_at', new Date(Date.now() - HOUR).toISOString());
      if (forEmail) q = q.eq('email', forEmail);
      const { count: n, error } = await q;
      if (error) throw error;
      return n;
    };
    if ((await count(email)) >= PER_EMAIL) return back('sent');
    if ((await count()) >= PER_SITE) return back('busy');

    if (signIn) {
      const { data, error } = await supabase.from('registrations').select('id').eq('email', email).maybeSingle();
      if (error) throw error;
      // The page says "if this address is registered", so it does not reveal who is.
      if (!data) return back('signin_sent');
    }

    // Details wait on the link and are saved as a registration only when it is used.
    const token = newToken();
    const { error } = await supabase.from('registration_tokens').insert({
      token_hash: hash(token),
      kind: 'link',
      email,
      details: signIn ? null : {
        name: text(body.name, 200),
        organisation: text(body.organisation, 200),
        role: text(body.role, 100),
        newsletter: body.newsletter === 'yes',
        notice_version: text(body.notice_version, 20),
        consented_at: new Date().toISOString(),
      },
      next,
      expires_at: new Date(Date.now() + 24 * HOUR).toISOString(),
    });
    if (error) throw error;

    try {
      await sendAccessEmail({
        to: email,
        // After "#" the token is never sent to a server or written to its logs.
        url: `${siteUrl()}/register.html#enter=${token}`,
        signIn,
        newsletter: !signIn && body.newsletter === 'yes',
      });
    } catch (err) {
      console.error('register: email not sent', err);
      await supabase.from('registration_tokens').delete().eq('token_hash', hash(token));
      return back('email_failed');
    }
    return back(signIn ? 'signin_sent' : 'sent');
  } catch (err) {
    console.error('register: unexpected error', err);
    return back('server');
  }
}
