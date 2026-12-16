'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { sb } from '@/lib/supabase';
import { Logo } from '@/components/ui';

// Opened from the "reset password" email link.
export default function ResetPasswordPage() {
  const router = useRouter();
  const [state, setState] = useState('checking'); // checking | ready | invalid | done
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  useEffect(() => {
    const url = new URL(window.location.href);
    const hash = new URLSearchParams(url.hash.slice(1));
    const linkError = url.searchParams.get('error_description') || hash.get('error_description');
    // Read the link BEFORE the auth client strips it from the address bar.
    // Without a recovery code in the URL, an already-logged-in session must
    // NOT be allowed to change the password here (e.g. an unattended PC).
    const fromEmailLink = url.searchParams.has('code') || hash.get('type') === 'recovery';
    // getSession waits until the code in the link has been exchanged for a session
    sb().auth.getSession().then(({ data }) => {
      if (data.session && fromEmailLink) setState('ready');
      else { setState('invalid'); if (linkError) setErr(linkError); }
    });
  }, []);

  async function submit(e) {
    e.preventDefault();
    setErr('');
    if (pw.length < 6) return setErr('Use at least 6 characters.');
    if (pw !== pw2) return setErr('The two passwords do not match.');
    setBusy(true);
    const { error } = await sb().auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return setErr(error.message);
    await sb().auth.signOut();
    setState('done');
  }

  const input = 'w-full rounded-full border border-slate-200 bg-white px-5 py-3 text-sm outline-none focus:border-blue-400 focus:ring-4 focus:ring-blue-100';
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#eef3fa] p-4">
      <div className="w-full max-w-md rounded-[2rem] bg-white p-8 shadow-xl shadow-blue-900/5">
        <div className="mb-6 flex items-center gap-2 text-lg font-semibold tracking-tight"><Logo /> toolstore</div>
        <h1 className="mb-1 text-3xl font-medium tracking-tight">Set a new password</h1>

        {state === 'checking' && <p className="mt-4 text-sm text-slate-500">Checking your reset link…</p>}

        {state === 'ready' && (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <input className={input} type="password" aria-label="New password" autoComplete="new-password" placeholder="New password (min 6 characters)" value={pw} onChange={(e) => setPw(e.target.value)} required />
            <input className={input} type="password" aria-label="Repeat new password" autoComplete="new-password" placeholder="Repeat new password" value={pw2} onChange={(e) => setPw2(e.target.value)} required />
            {err && <p className="rounded-2xl bg-red-50 px-4 py-2 text-sm text-red-700">{err}</p>}
            <button disabled={busy} className="w-full rounded-full bg-[#0b2a6f] py-3 text-sm font-medium text-white shadow-lg shadow-blue-900/25 hover:bg-[#123a91] disabled:opacity-50">
              {busy ? 'Saving…' : 'Save new password →'}
            </button>
          </form>
        )}

        {state === 'invalid' && (
          <div className="mt-4 space-y-3 text-sm text-slate-600">
            <p className="rounded-2xl bg-amber-50 px-4 py-3 text-amber-900">
              This reset link is invalid or has expired{err ? ` (${err})` : ''}. Links work once, and only in the browser where you asked for them.
            </p>
            <button onClick={() => router.replace('/login')} className="rounded-full border border-slate-200 px-6 py-2.5 font-medium hover:bg-slate-50">Back to log in</button>
          </div>
        )}

        {state === 'done' && (
          <div className="mt-4 space-y-3 text-sm">
            <p className="rounded-2xl bg-emerald-50 px-4 py-3 text-emerald-800">Password changed. Log in with your new password.</p>
            <button onClick={() => router.replace('/login')} className="rounded-full bg-[#0b2a6f] px-6 py-2.5 font-medium text-white">Go to log in →</button>
          </div>
        )}
      </div>
    </div>
  );
}