'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { sb, ROLE_LABEL } from '@/lib/supabase';
import { Btn, FormModal } from '@/components/ui';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

const NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/master', label: 'Master Storage', dot: 'bg-blue-500' },
  { href: '/active', label: 'Active Store', dot: 'bg-emerald-500' },
  { href: '/shopfloor', label: 'Shop Floor', dot: 'bg-orange-500' },
  { href: '/tokens', label: 'Tokens', badge: 'tokens' },
  { href: '/history', label: 'History' },
  { href: '/users', label: 'Users', masterOnly: true },
];

function Center({ children }) {
  return <div className="flex min-h-screen items-center justify-center p-6 text-center">{children}</div>;
}

export default function AppShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [session, setSession] = useState(undefined); // undefined = still loading
  const [profile, setProfile] = useState(null);
  const [tools, setTools] = useState([]);
  const [counts, setCounts] = useState({ tokens: 0, notes: 0 });
  const [toast, setToast] = useState(null);
  const [configError, setConfigError] = useState('');
  const [recovery, setRecovery] = useState(false);

  // --- auth session
  useEffect(() => {
    let sub;
    try {
      const client = sb();
      client.auth.getSession().then(({ data }) => setSession(data.session ?? null));
      sub = client.auth.onAuthStateChange((event, s) => {
        if (event === 'PASSWORD_RECOVERY') setRecovery(true);
        setSession(s ?? null);
      }).data.subscription;
    } catch (e) {
      setConfigError(e.message);
      setSession(null);
    }
    return () => sub?.unsubscribe();
  }, []);

  // --- profile (role)
  const userId = session?.user?.id;
  const loadProfile = useCallback(async () => {
    if (!userId) return setProfile(null);
    const { data } = await sb().from('profiles').select('*').eq('id', userId).maybeSingle();
    setProfile(data || { id: userId, role: 'pending', email: session?.user?.email });
  }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { loadProfile(); }, [loadProfile]);

  // --- shared data: tools + counters (refreshes every 30 s)
  const role = profile?.role;
  const reload = useCallback(async () => {
    if (!role || role === 'pending') return;
    const [t, tk, n] = await Promise.all([
      sb().from('tools').select('*').order('name'),
      sb().from('tokens').select('id', { count: 'exact', head: true }).in('status', ['open', 'dispatched', 'received']),
      sb().from('notes').select('id', { count: 'exact', head: true }).eq('acknowledged', false),
    ]);
    if (t.data) setTools(t.data);
    setCounts({ tokens: tk.count || 0, notes: n.count || 0 });
  }, [role]);
  useEffect(() => {
    reload();
    const i = setInterval(reload, 30000);
    return () => clearInterval(i);
  }, [reload]);

  // --- redirects
  useEffect(() => {
    if (session === undefined) return;
    if (!session && pathname !== '/login') router.replace('/login');
    if (session && pathname === '/login') router.replace('/');
  }, [session, pathname, router]);

  const notify = useCallback((msg, type = 'ok') => {
    setToast({ msg, type, at: Date.now() });
    setTimeout(() => setToast((t) => (t && Date.now() - t.at >= 3900 ? null : t)), 4000);
  }, []);

  const signOut = async () => {
    await sb().auth.signOut();
    setProfile(null);
    setTools([]);
  };

  // ---------------------------------------------------------------- render
  if (configError) {
    return (
      <Center>
        <div className="max-w-md rounded-xl border border-red-200 bg-white p-6">
          <h1 className="mb-2 font-semibold text-red-700">Setup needed</h1>
          <p className="text-sm text-slate-600">{configError}</p>
          <p className="mt-2 text-sm text-slate-500">Add them in Vercel → Project → Settings → Environment Variables (or in .env.local) and redeploy.</p>
        </div>
      </Center>
    );
  }
  if (session === undefined) return <Center><p className="text-slate-400">Loading…</p></Center>;
  if (!session) return pathname === '/login' ? children : <Center><p className="text-slate-400">Redirecting…</p></Center>;
  if (!profile) return <Center><p className="text-slate-400">Loading profile…</p></Center>;

  if (profile.role === 'pending') {
    return (
      <Center>
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-6">
          <h1 className="mb-2 text-lg font-semibold">Waiting for approval</h1>
          <p className="text-sm text-slate-600">
            You are signed in as <b>{profile.email}</b>. The master user needs to give you a role before you can use the tool store.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Btn variant="ghost" onClick={loadProfile}>Check again</Btn>
            <Btn onClick={signOut}>Sign out</Btn>
          </div>
        </div>
      </Center>
    );
  }

  const live = tools.filter((t) => t.active);
  const secEmpty = live.filter((t) => t.secondary_qty <= 0);
  const secLow = live.filter((t) => t.secondary_qty > 0 && t.secondary_qty <= t.secondary_min);
  const masLow = live.filter((t) => t.master_qty <= t.master_min);

  return (
    <AppCtx.Provider value={{ session, profile, tools, counts, reload, notify, refreshProfile: loadProfile }}>
      <div className="min-h-screen">
        <header className="bg-slate-900 text-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
            <Link href="/" className="flex items-center gap-2 font-semibold">
              <span className="grid h-7 w-7 place-items-center rounded-md bg-emerald-500 text-sm">⚙</span>
              Tool Store
            </Link>
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-slate-300 sm:inline">{profile.full_name || profile.email}</span>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-xs">{ROLE_LABEL[profile.role]}</span>
              <button onClick={signOut} className="text-slate-300 hover:text-white">Sign out</button>
            </div>
          </div>
          <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-2">
            {NAV.filter((n) => !n.masterOnly || profile.role === 'master').map((n) => {
              const on = n.href === '/' ? pathname === '/' : pathname.startsWith(n.href);
              const badge = n.badge ? counts[n.badge] : 0;
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`flex items-center gap-2 whitespace-nowrap rounded-t-md px-3 py-2 text-sm ${on ? 'bg-slate-100 text-slate-900' : 'text-slate-300 hover:text-white'}`}
                >
                  {n.dot && <span className={`h-2 w-2 rounded-full ${n.dot}`} />}
                  {n.label}
                  {badge > 0 && <span className="rounded-full bg-amber-400 px-1.5 text-xs font-semibold text-slate-900">{badge}</span>}
                </Link>
              );
            })}
          </nav>
        </header>

        {(secEmpty.length > 0 || secLow.length > 0 || masLow.length > 0) && (
          <div className="mx-auto max-w-7xl px-4 pt-4">
            <Link
              href="/"
              className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-2 text-sm ${secEmpty.length ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-900'}`}
            >
              <b>⚠ Stock warning</b>
              {secEmpty.length > 0 && <span>{secEmpty.length} tool{secEmpty.length > 1 ? 's' : ''} EMPTY in Active store</span>}
              {secLow.length > 0 && <span>{secLow.length} tool{secLow.length > 1 ? 's' : ''} running low in Active store</span>}
              {masLow.length > 0 && <span>{masLow.length} tool{masLow.length > 1 ? 's' : ''} running out in Master storage</span>}
              <span className="ml-auto underline">View</span>
            </Link>
          </div>
        )}

        <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      </div>

      {recovery && (
        <FormModal
          title="Set a new password"
          fields={[{ name: 'password', label: 'New password', type: 'password', required: true, min: 6 }]}
          submitLabel="Update password"
          onClose={() => setRecovery(false)}
          onSubmit={async (v) => {
            if (!v.password || v.password.length < 6) throw new Error('Use at least 6 characters');
            const { error } = await sb().auth.updateUser({ password: v.password });
            if (error) throw new Error(error.message);
            notify('Password updated');
          }}
        />
      )}

      {toast && (
        <div className={`fixed bottom-4 right-4 z-[60] max-w-sm rounded-lg px-4 py-3 text-sm text-white shadow-lg ${toast.type === 'error' ? 'bg-red-600' : 'bg-slate-900'}`}>
          {toast.msg}
        </div>
      )}
    </AppCtx.Provider>
  );
}
