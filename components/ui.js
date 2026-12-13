'use client';
import { useState } from 'react';
import { level, CLASS_LABEL } from '@/lib/supabase';

const TONES = {
  green: 'bg-emerald-100 text-emerald-800',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-700',
  blue: 'bg-blue-100 text-blue-800',
  orange: 'bg-orange-100 text-orange-800',
  violet: 'bg-violet-100 text-violet-800',
  slate: 'bg-slate-100 text-slate-700',
};

export function Pill({ tone = 'slate', children }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function ClassPill({ cls }) {
  return <Pill tone={cls === 'insert' ? 'violet' : 'blue'}>{CLASS_LABEL[cls]}</Pill>;
}

export function StockCell({ qty, min, unit = 'pcs' }) {
  const l = level(qty, min);
  const color = l === 'empty' ? 'text-red-600' : l === 'low' ? 'text-amber-600' : 'text-slate-900';
  return (
    <div className="flex items-center gap-2">
      <span className={`font-semibold tabular-nums ${color}`}>{qty}</span>
      <span className="text-xs text-slate-400">{unit}</span>
      {l === 'empty' && <Pill tone="red">Empty</Pill>}
      {l === 'low' && <Pill tone="amber">Low</Pill>}
    </div>
  );
}

export function PageHeader({ title, subtitle, accent = 'slate', actions }) {
  const bar = { blue: 'bg-blue-500', green: 'bg-emerald-500', orange: 'bg-orange-500', slate: 'bg-slate-400' }[accent];
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="flex items-start gap-3">
        <span className={`mt-1 h-8 w-1.5 rounded-full ${bar}`} />
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Btn({ variant = 'primary', className = '', ...props }) {
  const v = {
    primary: 'bg-slate-900 text-white hover:bg-slate-700',
    blue: 'bg-blue-600 text-white hover:bg-blue-500',
    green: 'bg-emerald-600 text-white hover:bg-emerald-500',
    orange: 'bg-orange-500 text-white hover:bg-orange-400',
    red: 'bg-red-600 text-white hover:bg-red-500',
    ghost: 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50',
  }[variant];
  return (
    <button
      {...props}
      className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${v} ${className}`}
    />
  );
}

export function Tabs({ value, onChange, options }) {
  return (
    <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1 ${value === o.value ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const CLASS_TABS = [
  { value: 'all', label: 'All' },
  { value: 'insert', label: 'Inserts' },
  { value: 'returnable', label: 'Drills / Taps / Cutters' },
];

export function SearchBox({ value, onChange, placeholder = 'Search…' }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="w-56 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-slate-500"
    />
  );
}

export function Card({ className = '', children }) {
  return <div className={`rounded-xl border border-slate-200 bg-white ${className}`}>{children}</div>;
}

export function Table({ head, children, empty }) {
  return (
    <Card className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">{children}</tbody>
      </table>
      {empty && <p className="p-6 text-center text-sm text-slate-400">{empty}</p>}
    </Card>
  );
}

export const Td = ({ className = '', children }) => <td className={`px-3 py-2 align-middle ${className}`}>{children}</td>;

export function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onMouseDown={onClose}>
      <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white shadow-xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-3">
          <h3 className="font-semibold">{title}</h3>
          <button onClick={onClose} className="text-xl leading-none text-slate-400 hover:text-slate-700">×</button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

/**
 * Generic form dialog.
 * fields: [{ name, label, type: 'text'|'number'|'select'|'textarea', options:[{value,label}], required, min, max, hint, numeric }]
 */
export function FormModal({ title, intro, fields, initial = {}, submitLabel = 'Save', variant = 'primary', onSubmit, onClose }) {
  const [values, setValues] = useState(() => {
    const v = {};
    fields.forEach((f) => {
      v[f.name] = initial[f.name] ?? (f.type === 'select' ? f.options?.[0]?.value ?? '' : '');
    });
    return v;
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setValues((s) => ({ ...s, [k]: v }));

  async function submit(e) {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const out = {};
      fields.forEach((f) => {
        const raw = values[f.name];
        if (f.type === 'number' || f.numeric) out[f.name] = raw === '' || raw == null ? null : Number(raw);
        else out[f.name] = typeof raw === 'string' ? raw.trim() : raw;
      });
      await onSubmit(out);
      onClose();
    } catch (e2) {
      setErr(e2.message || String(e2));
    } finally {
      setBusy(false);
    }
  }

  const inputCls = 'w-full rounded-md border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-500';
  return (
    <Modal title={title} onClose={onClose}>
      {intro && <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{intro}</div>}
      <form onSubmit={submit} className="space-y-3">
        {fields.map((f) => (
          <label key={f.name} className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">
              {f.label} {f.required && <span className="text-red-500">*</span>}
            </span>
            {f.type === 'select' ? (
              <select className={inputCls} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)}>
                {f.options.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            ) : f.type === 'textarea' ? (
              <textarea className={inputCls} rows={2} value={values[f.name]} onChange={(e) => set(f.name, e.target.value)} />
            ) : (
              <input
                className={inputCls}
                type={f.type || 'text'}
                required={f.required}
                min={f.min}
                max={f.max}
                placeholder={f.placeholder}
                value={values[f.name]}
                onChange={(e) => set(f.name, e.target.value)}
              />
            )}
            {f.hint && <span className="mt-1 block text-xs text-slate-500">{f.hint}</span>}
          </label>
        ))}
        {err && <p className="rounded-md bg-red-50 p-2 text-sm text-red-700">{err}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Btn type="button" variant="ghost" onClick={onClose}>Cancel</Btn>
          <Btn type="submit" variant={variant} disabled={busy}>{busy ? 'Saving…' : submitLabel}</Btn>
        </div>
      </form>
    </Modal>
  );
}
