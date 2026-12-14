'use client';
import { FormModal } from '@/components/ui';
import { rpc, tokenNo } from '@/lib/supabase';

// Storekeeper / master asks Master storage for stock.
export default function TokenRequest({ tools, tool, onClose, onDone }) {
  const list = tools.filter((t) => t.active && t.approved);
  const suggest = (t) => Math.max(t.secondary_min * 2 - t.secondary_qty, 1);
  return (
    <FormModal
      title="Request token"
      intro={
        tool
          ? `${tool.name} (${tool.code}) – Active store has ${tool.secondary_qty} ${tool.unit}, minimum ${tool.secondary_min}. Master storage has ${tool.master_qty}.`
          : 'Ask Master storage to send stock to the Active store. Master sends the stock, you mark it received, then Master closes the token.'
      }
      fields={[
        ...(tool
          ? []
          : [{ name: 'tool', label: 'Tool', type: 'select', numeric: true, options: list.map((t) => ({ value: t.id, label: `${t.code} – ${t.name} (active ${t.secondary_qty})` })) }]),
        { name: 'qty', label: 'Quantity needed', type: 'number', min: 1, required: true },
        { name: 'note', label: 'Note', type: 'textarea' },
      ]}
      initial={{ qty: tool ? suggest(tool) : 1 }}
      submitLabel="Raise token"
      variant="green"
      onClose={onClose}
      onSubmit={async (v) => {
        const id = await rpc('raise_token', { p_tool: tool ? tool.id : v.tool, p_qty: v.qty, p_note: v.note || null });
        await onDone?.(`Token ${tokenNo(id)} raised`);
      }}
    />
  );
}