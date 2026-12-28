import { getSupabaseAdmin } from './_lib/supabase.js';
import { sendWelcomeEmail } from './_lib/email.js';
import { NEXT, SESSION_DAYS, fromAnotherSite, hash, newToken, redirect, setSession, siteUrl } from './_lib/session.js';

async function subscribe(supabase, email, name) {
  // The person ticked the box and then used the emailed link, so both opt-in steps are done.
  const { data: existing, error } = await supabase.from('newsletter_subscribers')
    .select('id, status').eq('email', email).maybeSingle();
  if (error) throw error;
  if (existing?.status === 'confirmed') return;
  const row = { status: 'confirmed', confirmed_at: new Date().toISOString(), unsubscribed_at: null };
  const table = supabase.from('newsletter_subscribers');
  const { data, error: saveError } = await (existing
    ? table.update(row).eq('id', existing.id)
    : table.insert({ ...row, email, name, source: 'registration' })
  ).select('unsubscribe_token').single();
  if (saveError) throw saveError;
  await sendWelcomeEmail({ to: email, name, unsubscribeUrl: `${siteUrl()}/api/unsubscribe?token=${data.unsubscribe_token}` });
}

// Reached by a button, not by the emailed link itself, because mail scanners open links and would use them up.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).send('Method not allowed');
  }
  if (fromAnotherSite(req)) return res.status(403).send('Forbidden');

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();
    const { data: link, error: linkError } = await supabase.from('registration_tokens')
      .update({ used_at: now })
      .eq('token_hash', hash(String(req.body?.token || '')))
      .eq('kind', 'link').is('used_at', null).gt('expires_at', now)
      .select('email, details, next').maybeSingle();
    if (linkError) throw linkError;
    if (!link) return redirect(res, '/register.html?state=expired');

    const { newsletter, ...details } = link.details || {};
    const given = Object.fromEntries(Object.entries(details).filter(([, v]) => v !== null));
    const fields = { ...given, last_sign_in_at: now };
    const table = supabase.from('registrations');
    // A sign-in link has no consent to record, so it can update a registration but never create one.
    const { data: person, error } = await (link.details
      ? table.upsert({ email: link.email, ...fields }, { onConflict: 'email' })
      : table.update(fields).eq('email', link.email)
    ).select('id, name').maybeSingle();
    if (error) throw error;
    if (!person) return redirect(res, '/register.html?state=expired');

    const token = newToken();
    const { error: sessionError } = await supabase.from('registration_tokens').insert({
      token_hash: hash(token), kind: 'session', registration_id: person.id,
      expires_at: new Date(Date.now() + SESSION_DAYS * 864e5).toISOString(),
    });
    if (sessionError) throw sessionError;

    if (newsletter) {
      await subscribe(supabase, link.email, person.name)
        .catch((err) => console.error('enter: newsletter step failed', err));
    }

    setSession(res, token);
    return redirect(res, NEXT[link.next] || NEXT.calculator);
  } catch (err) {
    console.error('enter: unexpected error', err);
    return redirect(res, '/register.html?state=server');
  }
}
