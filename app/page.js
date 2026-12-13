'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/components/AppShell';
import { sb, rpc, tokenNo, fmtDate } from '@/lib/supabase';
import { Btn, Card, ClassPill, Pill, StockCell } from '@/components/ui';
import TokenRequest from '@/components/TokenRequest';

const STATUS_TONE = { open: 'amber', dispatched: 'blue', received: 'green' };

function LevelCard({ no, title, tag, tone, qty, sub, href }) {
  const c = {
    blue: 'bg-blue-50 border-blue-200 [&_.tag]:bg-blue-100 [&_.tag]:text-blue-700',
    green: 'bg-emerald-50 border-emerald-200 [&_.tag]:bg-emerald-100 [&_.tag]:text-emerald-700',
    orange: 'bg-orange-50 border-orange-200 [&_.tag]:bg-orange-100 [&_.tag]:text-orange-700',
  }[tone];
  return (
    <Link href={href} className={`block rounded-xl border p-4 transition hover:shadow-sm ${c}`}>
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{no}. {title}</h3>
        <span className="tag rounded-full px-2 py-0.5 text-xs font-medium">{tag}</span>
      </div>
      <p className="mt-3 text-3xl font-semibold tabular-nums">{qty}</p>
      <p className="text-sm text-slate-600">{sub}</p>
    </Link>
  );
}

export default function Dashboard() {
  const { tools, profile, reload, notify } = useApp();
  const [tokens, setTokens] = useState([]);
  const [notes, setNotes] = useState([]);
  const [onFloor, setOnFloor] = useState(0);
  const [modal, setModal] = useState(null);
  const isMaster = profile.role === 'master';
  const canStore = isMaster || profile.role === 'storekeeper';

  const load = useCallback(async () => {
    const [tk, n, is] = await Promise.all([
      sb().from('tokens').select('*, tool:tools(name, code, unit)').in('status', ['open', 'dispatched', 'received']).order('id', { ascending: false }),
      sb().from('notes').select('*, tool:tools(name, code)').eq('acknowledged', false).order('created_at', { ascending: false }),
      sb().from('issues').select('qty').eq('status', 'open'),
    ]);
    setTokens(tk.data || []);
    setNotes(n.data || []);
    setOnFloor((is.data || []).reduce((s, r) => s + r.qty, 0));
  }, []);
  useEffect(() => { load(); }, [load, tools]);

  const live = tools.filter((t) => t.active);
  const secWarn = live.filter((t) => t.secondary_qty <= t.secondary_min).sort((a, b) => a.secondary_qty - b.secondary_qty);
  const masWarn = live.filter((t) => t.master_qty <= t.master_min).sort((a, b) => a.master_qty - b.master_qty);
  const pendingTool = new Set(tokens.filter((t) => t.status === 'open' || t.status === 'dispatched').map((t) => t.tool_id));
  const sum = (k) => live.reduce((s, t) => s + t[k], 0);

  const done = async (msg) => { await reload(); await load(); notify(msg); };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <p className="text-sm text-slate-500">The three-level storage system at a glance.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <LevelCard no="01" title="Master Storage" tag="Central inventory" tone="blue" qty={sum('master_qty')} sub={`pcs across ${live.length} tools`} href="/master" />
        <LevelCard no="02" title="Active Store" tag="Active tool inventory" tone="green" qty={sum('secondary_qty')} sub="pcs ready to issue" href="/active" />
        <LevelCard no="03" title="Shop Floor" tag="Production usage" tone="orange" qty={onFloor} sub="pcs currently in use" href="/shopfloor" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="p-4">
          <h2 className="mb-1 font-semibold">Active store – running out</h2>
          <p className="mb-3 text-xs text-slate-500">At or below minimum. Request a token so Master sends more.</p>
          {secWarn.length === 0 ? <p className="py-4 text-sm text-slate-400">All tools above minimum ✓</p> : (
            <ul className="divide-y divide-slate-100">
              {secWarn.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{t.name} <span className="text-slate-400">{t.code}</span></p>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500"><ClassPill cls={t.tool_class} /> min {t.secondary_min} · master has {t.master_qty}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StockCell qty={t.secondary_qty} min={t.secondary_min} unit={t.unit} />
                    {pendingTool.has(t.id) ? <Pill tone="blue">Token pending</Pill> : canStore && (
                      <Btn variant="green" onClick={() => setModal({ tool: t })}>Request token</Btn>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <h2 className="mb-1 font-semibold">Master storage – running out</h2>
          <p className="mb-3 text-xs text-slate-500">At or below minimum. New stock must be purchased.</p>
          {masWarn.length === 0 ? <p className="py-4 text-sm text-slate-400">All tools above minimum ✓</p> : (
            <ul className="divide-y divide-slate-100">
              {masWarn.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{t.name} <span className="text-slate-400">{t.code}</span></p>
                    <p className="text-xs text-slate-500">minimum {t.master_min}</p>
                  </div>
                  <StockCell qty={t.master_qty} min={t.master_min} unit={t.unit} />
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Notes for master</h2>
            <Pill tone={notes.length ? 'amber' : 'slate'}>{notes.length}</Pill>
          </div>
          {notes.length === 0 ? <p className="py-4 text-sm text-slate-400">No open notes.</p> : (
            <ul className="space-y-2">
              {notes.map((n) => (
                <li key={n.id} className={`rounded-lg border p-3 text-sm ${n.kind === 'master_low' ? 'border-blue-200 bg-blue-50' : 'border-amber-200 bg-amber-50'}`}>
                  <p>{n.message}</p>
                  <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
                    <span>{fmtDate(n.created_at)}</span>
                    {isMaster && (
                      <button className="font-medium text-slate-700 hover:underline" onClick={async () => {
                        try { await rpc('acknowledge_note', { p_note: n.id }); await done('Note acknowledged'); } catch (e) { notify(e.message, 'error'); }
                      }}>Acknowledge</button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-semibold">Open tokens</h2>
            <Link href="/tokens" className="text-sm text-slate-500 hover:underline">All tokens →</Link>
          </div>
          {tokens.length === 0 ? <p className="py-4 text-sm text-slate-400">No open tokens.</p> : (
            <ul className="divide-y divide-slate-100">
              {tokens.slice(0, 8).map((t) => (
                <li key={t.id} className="flex items-center justify-between py-2 text-sm">
                  <span><b className="font-mono">{tokenNo(t.id)}</b> · {t.tool?.name} · {t.qty_requested} {t.tool?.unit}</span>
                  <Pill tone={STATUS_TONE[t.status]}>{t.status}</Pill>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {modal && <TokenRequest tools={tools} tool={modal.tool} onClose={() => setModal(null)} onDone={done} />}
    </div>
  );
}
