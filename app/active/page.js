'use client';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '@/components/AppShell';
import { sb, rpc } from '@/lib/supabase';
import { Btn, ClassPill, FormModal, PageHeader, Pill, SearchBox, StockCell, Table, Tabs, Td, CLASS_TABS } from '@/components/ui';
import TokenRequest from '@/components/TokenRequest';

export default function ActivePage() {
  const { tools, profile, reload, notify } = useApp();
  const canStore = ['master', 'storekeeper'].includes(profile.role);
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('all');
  const [inUse, setInUse] = useState({});
  const [pending, setPending] = useState(new Set());
  const [modal, setModal] = useState(null);

  const load = useCallback(async () => {
    const [is, tk] = await Promise.all([
      sb().from('issues').select('tool_id, qty').eq('status', 'open'),
      sb().from('tokens').select('tool_id').in('status', ['open', 'dispatched']),
    ]);
    const m = {};
    (is.data || []).forEach((r) => { m[r.tool_id] = (m[r.tool_id] || 0) + r.qty; });
    setInUse(m);
    setPending(new Set((tk.data || []).map((r) => r.tool_id)));
  }, []);
  useEffect(() => { load(); }, [load, tools]);

  const list = tools.filter(
    (t) => t.active && (cls === 'all' || t.tool_class === cls) &&
      `${t.code} ${t.name} ${t.tool_type} ${t.spec || ''}`.toLowerCase().includes(q.toLowerCase())
  );
  const done = async (msg) => { await reload(); await load(); notify(msg); };

  return (
    <div>
      <PageHeader
        accent="green"
        title="02. Active Store"
        subtitle="Secondary storage – tools are issued to the shop floor from here and returned here."
        actions={canStore && <Btn variant="ghost" onClick={() => setModal({ type: 'token' })}>Request token</Btn>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={cls} onChange={setCls} options={CLASS_TABS} />
        <SearchBox value={q} onChange={setQ} placeholder="Search code, name, size…" />
      </div>

      <Table head={['Code', 'Tool', 'Class', 'Ready to issue', 'Min', 'On shop floor', 'Master', canStore ? 'Actions' : '']} empty={list.length === 0 && 'No tools.'}>
        {list.map((t) => (
          <tr key={t.id}>
            <Td className="font-mono text-xs">{t.code}</Td>
            <Td>
              <p className="font-medium">{t.name}</p>
              <p className="text-xs text-slate-500">{t.tool_type}{t.spec ? ` · ${t.spec}` : ''}</p>
            </Td>
            <Td><ClassPill cls={t.tool_class} /></Td>
            <Td><StockCell qty={t.secondary_qty} min={t.secondary_min} unit={t.unit} /></Td>
            <Td className="tabular-nums text-slate-500">{t.secondary_min}</Td>
            <Td className="tabular-nums">{inUse[t.id] || 0}</Td>
            <Td className="tabular-nums text-slate-500">{t.master_qty}</Td>
            <Td>
              {canStore && (
                <div className="flex flex-wrap items-center gap-1">
                  <Btn variant="orange" disabled={t.secondary_qty <= 0} onClick={() => setModal({ type: 'issue', tool: t })}>Issue</Btn>
                  {pending.has(t.id)
                    ? <Pill tone="blue">Token pending</Pill>
                    : t.secondary_qty <= t.secondary_min && <Btn variant="green" onClick={() => setModal({ type: 'token', tool: t })}>Request token</Btn>}
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>

      {modal?.type === 'issue' && (
        <FormModal
          title={`Issue to shop floor – ${modal.tool.name}`}
          intro={
            <>
              Available: <b>{modal.tool.secondary_qty} {modal.tool.unit}</b>.{' '}
              {modal.tool.tool_class === 'insert'
                ? 'Inserts: when damaged, bring them back for an exchange.'
                : 'Drills / taps / cutters must be returned after use.'}
            </>
          }
          fields={[
            { name: 'qty', label: 'Quantity', type: 'number', min: 1, max: modal.tool.secondary_qty, required: true },
            { name: 'issued_to', label: 'Issued to (employee)', required: true },
            { name: 'machine', label: 'Machine', placeholder: 'e.g. VMC-02' },
            { name: 'job', label: 'Job / department', placeholder: 'e.g. Job 4521' },
          ]}
          initial={{ qty: 1 }}
          submitLabel="Issue"
          variant="orange"
          onClose={() => setModal(null)}
          onSubmit={async (v) => {
            await rpc('issue_tool', { p_tool: modal.tool.id, p_qty: v.qty, p_issued_to: v.issued_to, p_machine: v.machine || null, p_job: v.job || null });
            await done(`${v.qty} × ${modal.tool.name} issued to ${v.issued_to}`);
          }}
        />
      )}

      {modal?.type === 'token' && <TokenRequest tools={tools} tool={modal.tool} onClose={() => setModal(null)} onDone={done} />}
    </div>
  );
}
