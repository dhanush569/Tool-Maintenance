'use client';
import { useState } from 'react';
import { useApp } from '@/components/AppShell';
import { sb, rpc, must, TOOL_TYPES, classForType } from '@/lib/supabase';
import { Btn, ClassPill, FormModal, PageHeader, Pill, SearchBox, StockCell, Table, Tabs, Td, CLASS_TABS } from '@/components/ui';

const typeOptions = TOOL_TYPES.map((t) => ({ value: t, label: t === 'Insert' ? 'Insert  (exchange when damaged)' : `${t}  (use & return)` }));

const toolFields = [
  { name: 'code', label: 'Tool code', required: true, placeholder: 'e.g. INS-CNMG-1204' },
  { name: 'name', label: 'Name', required: true, placeholder: 'e.g. CNMG 120408 insert' },
  { name: 'tool_type', label: 'Type', type: 'select', options: typeOptions },
  { name: 'spec', label: 'Specification / size', placeholder: 'e.g. Ø8 mm HSS, grade P25' },
  { name: 'unit', label: 'Unit', placeholder: 'pcs' },
  { name: 'master_min', label: 'Master minimum (warn at or below)', type: 'number', min: 0, required: true },
  { name: 'secondary_min', label: 'Active store minimum (warn at or below)', type: 'number', min: 0, required: true },
];

export default function MasterPage() {
  const { tools, profile, reload, notify } = useApp();
  const isMaster = profile.role === 'master';
  const [q, setQ] = useState('');
  const [cls, setCls] = useState('all');
  const [showInactive, setShowInactive] = useState(false);
  const [modal, setModal] = useState(null);

  const list = tools.filter(
    (t) => (showInactive || t.active) && (cls === 'all' || t.tool_class === cls) &&
      `${t.code} ${t.name} ${t.tool_type} ${t.spec || ''}`.toLowerCase().includes(q.toLowerCase())
  );
  const done = async (msg) => { await reload(); notify(msg); };
  const close = () => setModal(null);
  const toolRow = (v) => ({
    code: v.code, name: v.name, tool_type: v.tool_type, tool_class: classForType(v.tool_type),
    spec: v.spec || null, unit: v.unit || 'pcs', master_min: v.master_min ?? 0, secondary_min: v.secondary_min ?? 0,
  });

  return (
    <div>
      <PageHeader
        accent="blue"
        title="01. Master Storage"
        subtitle="Central inventory – new purchases are received here and sent to the Active store."
        actions={isMaster && <Btn variant="blue" onClick={() => setModal({ type: 'add' })}>+ Add tool</Btn>}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Tabs value={cls} onChange={setCls} options={CLASS_TABS} />
        <SearchBox value={q} onChange={setQ} placeholder="Search code, name, size…" />
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} /> Show inactive
        </label>
      </div>

      <Table
        head={['Code', 'Tool', 'Class', 'Master stock', 'Min', 'Active store', isMaster ? 'Actions' : '']}
        empty={list.length === 0 && (tools.length === 0 ? (isMaster ? 'No tools yet – click “Add tool”.' : 'No tools yet.') : 'Nothing matches.')}
      >
        {list.map((t) => (
          <tr key={t.id} className={t.active ? '' : 'opacity-50'}>
            <Td className="font-mono text-xs">{t.code}</Td>
            <Td>
              <p className="font-medium">{t.name}</p>
              <p className="text-xs text-slate-500">{t.tool_type}{t.spec ? ` · ${t.spec}` : ''}</p>
            </Td>
            <Td><ClassPill cls={t.tool_class} /> {!t.active && <Pill>inactive</Pill>}</Td>
            <Td><StockCell qty={t.master_qty} min={t.master_min} unit={t.unit} /></Td>
            <Td className="tabular-nums text-slate-500">{t.master_min}</Td>
            <Td className="tabular-nums">{t.secondary_qty}</Td>
            <Td>
              {isMaster && (
                <div className="flex flex-wrap gap-1">
                  <Btn variant="ghost" onClick={() => setModal({ type: 'receive', tool: t })}>Receive</Btn>
                  <Btn variant="ghost" onClick={() => setModal({ type: 'transfer', tool: t })}>Send → Active</Btn>
                  <Btn variant="ghost" onClick={() => setModal({ type: 'adjust', tool: t })}>Adjust</Btn>
                  <Btn variant="ghost" onClick={() => setModal({ type: 'edit', tool: t })}>Edit</Btn>
                </div>
              )}
            </Td>
          </tr>
        ))}
      </Table>

      {modal?.type === 'add' && (
        <FormModal
          title="Add new tool"
          fields={[...toolFields, { name: 'opening', label: 'Opening stock in Master', type: 'number', min: 0, hint: 'Optional. Recorded as a purchase.' }]}
          initial={{ unit: 'pcs', master_min: 5, secondary_min: 2, opening: 0 }}
          submitLabel="Add tool"
          variant="blue"
          onClose={close}
          onSubmit={async (v) => {
            const row = await must(sb().from('tools').insert(toolRow(v)).select('id').single());
            if (v.opening > 0) await rpc('receive_purchase', { p_tool: row.id, p_qty: v.opening, p_ref: 'Opening stock', p_remark: null });
            await done(`${v.name} added`);
          }}
        />
      )}

      {modal?.type === 'edit' && (
        <FormModal
          title={`Edit ${modal.tool.code}`}
          fields={[...toolFields, { name: 'active', label: 'Status', type: 'select', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive (hidden)' }] }]}
          initial={{ ...modal.tool, spec: modal.tool.spec || '', active: String(modal.tool.active) }}
          onClose={close}
          onSubmit={async (v) => {
            await must(sb().from('tools').update({ ...toolRow(v), active: v.active === 'true' }).eq('id', modal.tool.id));
            await done('Tool updated');
          }}
        />
      )}

      {modal?.type === 'receive' && (
        <FormModal
          title={`Receive purchase – ${modal.tool.name}`}
          intro={`Newly purchased stock goes into Master storage. Now: ${modal.tool.master_qty} ${modal.tool.unit}.`}
          fields={[
            { name: 'qty', label: 'Quantity received', type: 'number', min: 1, required: true },
            { name: 'ref', label: 'PO / invoice no.' },
            { name: 'remark', label: 'Remark', type: 'textarea' },
          ]}
          submitLabel="Receive"
          variant="blue"
          onClose={close}
          onSubmit={async (v) => {
            await rpc('receive_purchase', { p_tool: modal.tool.id, p_qty: v.qty, p_ref: v.ref || null, p_remark: v.remark || null });
            await done(`${v.qty} ${modal.tool.unit} received into Master`);
          }}
        />
      )}

      {modal?.type === 'transfer' && (
        <FormModal
          title={`Send to Active store – ${modal.tool.name}`}
          intro={`Authorized stock transfer. Master has ${modal.tool.master_qty}, Active store has ${modal.tool.secondary_qty} ${modal.tool.unit}. (To answer a request, use the Tokens page instead.)`}
          fields={[
            { name: 'qty', label: 'Quantity to send', type: 'number', min: 1, max: modal.tool.master_qty, required: true },
            { name: 'remark', label: 'Remark', type: 'textarea' },
          ]}
          submitLabel="Transfer"
          variant="green"
          onClose={close}
          onSubmit={async (v) => {
            await rpc('transfer_to_active', { p_tool: modal.tool.id, p_qty: v.qty, p_remark: v.remark || null });
            await done(`${v.qty} ${modal.tool.unit} sent to Active store`);
          }}
        />
      )}

      {modal?.type === 'adjust' && (
        <FormModal
          title={`Stock correction – ${modal.tool.name}`}
          intro={`Use after a physical count. Master: ${modal.tool.master_qty}, Active store: ${modal.tool.secondary_qty}. The change is logged in History.`}
          fields={[
            { name: 'loc', label: 'Location', type: 'select', options: [{ value: 'master', label: 'Master storage' }, { value: 'active', label: 'Active store' }] },
            { name: 'qty', label: 'Correct quantity', type: 'number', min: 0, required: true },
            { name: 'reason', label: 'Reason', required: true, placeholder: 'e.g. Physical count Dec' },
          ]}
          submitLabel="Save correction"
          variant="orange"
          onClose={close}
          onSubmit={async (v) => {
            await rpc('adjust_stock', { p_tool: modal.tool.id, p_location: v.loc, p_new_qty: v.qty, p_reason: v.reason });
            await done('Stock corrected');
          }}
        />
      )}
    </div>
  );
}
