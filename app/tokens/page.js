'use client';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppShell';
import { sb, rpc, tokenNo, fmtDate } from '@/lib/supabase';
import { Btn, Card, FormModal, PageHeader, Pill, Table, Tabs, Td } from '@/components/ui';
import TokenRequest from '@/components/TokenRequest';

const TONE = { open: 'amber', dispatched: 'blue', received: 'green', closed: 'slate', rejected: 'red' };
const STEPS = ['open', 'dispatched', 'received', 'closed'];

export default function TokensPage() {
  const { tools, profile, reload, notify } = useApp();
  const isMaster = profile.role === 'master';
  const canStore = isMaster || profile.role === 'storekeeper';
  const [rows, setRows] = useState([]);
  const [view, setView] = useState('active');
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    let qb = sb().from('tokens').select('*, tool:tools(name, code, unit, master_qty, secondary_qty), requester:profiles(full_name, email)').order('id', { ascending: false }).limit(300);
    if (view === 'active') qb = qb.in('status', ['open', 'dispatched', 'received']);
    if (view === 'done') qb = qb.in('status', ['closed', 'rejected']);
    const { data } = await qb;
    setRows(data || []);
  }, [view]);
  useEffect(() => { load(); }, [load, tools]);

  const done = async (msg) => { await reload(); await load(); notify(msg); };
  const act = async (fn, args, msg) => {
    try { await rpc(fn, args); await done(msg); } catch (e) { notify(e.message, 'error'); }
  };

  return (
    <div>
      <PageHeader
        title="Tokens"
        subtitle="Stock requests from the Active store to Master storage."
        actions={canStore && <Btn variant="green" onClick={() => setModal({ type: 'new' })}>+ Request token</Btn>}
      />

      <Card className="mb-4 flex flex-wrap items-center gap-2 p-3 text-sm text-slate-600">
        <b className="mr-1 text-slate-800">Flow:</b>
        <Pill tone="amber">Open</Pill> store requests →
        <Pill tone="blue">Dispatched</Pill> master sends stock →
        <Pill tone="green">Received</Pill> store confirms →
        <Pill>Closed</Pill> master closes the token
      </Card>

      <div className="mb-4">
        <Tabs value={view} onChange={setView} options={[{ value: 'active', label: 'Open' }, { value: 'done', label: 'Closed / rejected' }, { value: 'all', label: 'All' }]} />
      </div>

      <Table head={['Token', 'Tool', 'Requested', 'Sent', 'Status', 'Raised', 'Notes', 'Actions']} empty={rows.length === 0 && 'No tokens.'}>
        {rows.map((t) => (
          <tr key={t.id}>
            <Td className="font-mono font-semibold">{tokenNo(t.id)}</Td>
            <Td>
              <p className="font-medium">{t.tool?.name}</p>
              <p className="text-xs text-slate-500"><span className="font-mono">{t.tool?.code}</span> · master {t.tool?.master_qty} · active {t.tool?.secondary_qty}</p>
            </Td>
            <Td className="tabular-nums">{t.qty_requested} {t.tool?.unit}</Td>
            <Td className="tabular-nums">{t.qty_dispatched || '—'}</Td>
            <Td>
              <Pill tone={TONE[t.status]}>{t.status}</Pill>
              {t.status !== 'rejected' && (
                <div className="mt-1 flex gap-0.5">
                  {STEPS.map((s, i) => (
                    <span key={s} className={`h-1 w-5 rounded-full ${i <= STEPS.indexOf(t.status) ? 'bg-emerald-500' : 'bg-slate-200'}`} />
                  ))}
                </div>
              )}
            </Td>
            <Td className="whitespace-nowrap text-xs text-slate-500">{fmtDate(t.requested_at)}<br />by {t.requester?.full_name || t.requester?.email || '—'}</Td>
            <Td className="max-w-56 text-xs text-slate-600">
              {t.note && <p>Store: {t.note}</p>}
              {t.master_note && <p>Master: {t.master_note}</p>}
            </Td>
            <Td>
              <div className="flex flex-wrap gap-1">
                {isMaster && t.status === 'open' && (
                  <>
                    <Btn variant="blue" onClick={() => setModal({ type: 'dispatch', row: t })}>Dispatch</Btn>
                    <Btn variant="ghost" onClick={() => setModal({ type: 'reject', row: t })}>Reject</Btn>
                  </>
                )}
                {canStore && t.status === 'dispatched' && (
                  <Btn variant="green" onClick={() => act('mark_token_received', { p_token: t.id }, `${tokenNo(t.id)} marked received`)}>Mark received</Btn>
                )}
                {isMaster && (t.status === 'received' || t.status === 'dispatched') && (
                  <Btn variant={t.status === 'received' ? 'primary' : 'ghost'} onClick={() => {
                    if (t.status === 'dispatched' && !confirm('The store has not confirmed receipt yet. Close anyway?')) return;
                    act('close_token', { p_token: t.id, p_note: null }, `${tokenNo(t.id)} closed`);
                  }}>Close token</Btn>
                )}
              </div>
            </Td>
          </tr>
        ))}
      </Table>

      {modal?.type === 'new' && <TokenRequest tools={tools} onClose={() => setModal(null)} onDone={done} />}

      {modal?.type === 'dispatch' && (
        <FormModal
          title={`Dispatch ${tokenNo(modal.row.id)}`}
          intro={`${modal.row.tool.name}: requested ${modal.row.qty_requested}, Master has ${modal.row.tool.master_qty} ${modal.row.tool.unit}. Stock moves from Master to the Active store now.`}
          fields={[
            { name: 'qty', label: 'Quantity to send', type: 'number', min: 1, max: modal.row.tool.master_qty, required: true },
            { name: 'note', label: 'Note to store' },
          ]}
          initial={{ qty: Math.min(modal.row.qty_requested, modal.row.tool.master_qty) }}
          submitLabel="Dispatch"
          variant="blue"
          onClose={() => setModal(null)}
          onSubmit={async (v) => {
            await rpc('dispatch_token', { p_token: modal.row.id, p_qty: v.qty, p_note: v.note || null });
            await done(`${tokenNo(modal.row.id)} dispatched – ${v.qty} ${modal.row.tool.unit}`);
          }}
        />
      )}

      {modal?.type === 'reject' && (
        <FormModal
          title={`Reject ${tokenNo(modal.row.id)}`}
          fields={[{ name: 'note', label: 'Reason', required: true }]}
          submitLabel="Reject"
          variant="red"
          onClose={() => setModal(null)}
          onSubmit={async (v) => {
            await rpc('reject_token', { p_token: modal.row.id, p_note: v.note });
            await done(`${tokenNo(modal.row.id)} rejected`);
          }}
        />
      )}
    </div>
  );
}
