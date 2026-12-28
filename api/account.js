import { getSupabaseAdmin } from './_lib/supabase.js';
import { fromAnotherSite, getSession, redirect, setSession } from './_lib/session.js';

// GET: the signed-in person's own record. POST: sign out, or delete the registration.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const session = await getSession(req);
    if (req.method === 'GET') {
      if (!session) return res.status(200).json({ signedIn: false });
      const { id, ...record } = session.registration;
      return res.status(200).json({ signedIn: true, record });
    }
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).send('Method not allowed');
    }
    if (fromAnotherSite(req)) return res.status(403).send('Forbidden');

    const supabase = getSupabaseAdmin();
    const remove = req.body?.action === 'delete';
    if (session) {
      // Deleting the registration also deletes its sign-ins (foreign key).
      const { error } = remove
        ? await supabase.from('registrations').delete().eq('id', session.registration.id)
        : await supabase.from('registration_tokens').delete().eq('token_hash', session.token_hash);
      if (error) throw error;
      if (remove) {
        const { error: linkError } = await supabase.from('registration_tokens').delete().eq('email', session.registration.email);
        if (linkError) throw linkError;
      }
    } else if (remove) {
      return redirect(res, '/register.html?state=sign_in_first');
    }
    setSession(res, '');
    return redirect(res, `/register.html?state=${remove ? 'deleted' : 'signed_out'}`);
  } catch (err) {
    console.error('account: unexpected error', err);
    return req.method === 'GET'
      ? res.status(500).json({ error: 'server' })
      : redirect(res, '/register.html?state=server');
  }
}
