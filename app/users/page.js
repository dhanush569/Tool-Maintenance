'use client';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppShell';
import { sb, rpc, ROLE_LABEL } from '@/lib/supabase';
import { Card, PageHeader, Pill, Table, Td } from '@/components/ui';

const ROLE_INFO = {
  master: 'Full control: tools, approvals, purchases, sending stock, tokens, users.',
  storekeeper: 'Runs the Active store: issue, return, exchange, request tokens, add tools for approval.',
  pending: 'Signed up – no access until the master assigns a role.',
};

export default function UsersPage() {
  const { profile, notify, refreshProfile, reload } = useApp();
  const [rows, setRows] = useState([]);
  const load = useCallback(async () => {
    const { data } = await sb().from('profiles').select('*').order('created_at');
    setRows(data || []);
  }, []);
  useEffect(() => { load(); }, [load]);

  if (profile.role !== 'master') return null;

  async function change(u, role) {
    try {
      await rpc('set_user_role', { p_user: u.id, p_role: role });
      notify(`${u.full_name || u.email} is now ${ROLE_LABEL[role]}`);
      await load();
      await reload();
      if (u.id === profile.id) refreshProfile();
    } catch (e) {
      notify(e.message, 'error');
    }
  }

  const pending = rows.filter((r) => r.role === 'pending').length;
  return (
    <div>
      <PageHeader title="Users" subtitle="Only the master assigns who can use the Active store." />
      <Card className="mb-4 space-y-1 p-4 text-sm">
        {Object.entries(ROLE_INFO).map(([k, v]) => (
          <p key={k}><b>{ROLE_LABEL[k]}:</b> <span className="text-slate-600">{v}</span></p>
        ))}
      </Card>
      {pending > 0 && <p className="mb-3 text-sm font-medium text-amber-700">⚠ {pending} user{pending > 1 ? 's' : ''} waiting – choose “Active store user” to give access.</p>}
      <Table head={['Name', 'Email', 'Joined', 'Role']}>
        {rows.map((u) => (
          <tr key={u.id} className={u.role === 'pending' ? 'bg-amber-50' : ''}>
            <Td className="font-medium">{u.full_name || '—'} {u.id === profile.id && <Pill>you</Pill>}</Td>
            <Td className="text-slate-600">{u.email}</Td>
            <Td className="text-xs text-slate-500">{new Date(u.created_at).toLocaleDateString()}</Td>
            <Td>
              <select value={u.role} onChange={(e) => change(u, e.target.value)} className="rounded-md border border-slate-300 bg-white px-2 py-1 text-sm">
                {Object.keys(ROLE_LABEL).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
              </select>
            </Td>
          </tr>
        ))}
      </Table>
    </div>
  );
}