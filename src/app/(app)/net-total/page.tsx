'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, History, RefreshCw } from 'lucide-react';
import { shopToday } from '@/lib/utils';
import type { NetSummary } from '@/lib/net-total';

const money = (value: number) => 'Rs. ' + value.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (value: number) => (value < 0 ? '−' : '+') + money(Math.abs(value));

export default function NetTotalPage() {
  const [month, setMonth] = useState(shopToday().slice(0, 7));
  const [data, setData] = useState<NetSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [actual, setActual] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const ref = useRef('');
  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/net-total?month=' + month, { cache: 'no-store', signal });
      const result = await res.json();
      if (signal?.aborted) return;
      if (!res.ok) { setData(null); setError(result.error || 'Could not load net total.'); return; }
      setData(result);
    } catch {
      if (!signal?.aborted) { setData(null); setError('Could not load net total.'); }
    } finally { if (!signal?.aborted) setLoading(false); }
  }, [month]);

  useEffect(() => {
    setData(null); setActual(''); setReason(''); setNotice(''); ref.current = '';
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || saving || !actual.trim() || !reason.trim()) return;
    const amount = Number(actual);
    if (!Number.isFinite(amount) || Math.abs(amount) > 1e12) return;
    if (!confirm('Record the correction without changing any previous sale, purchase or expense?')) return;
    ref.current ||= crypto.randomUUID();
    setSaving(true); setError(''); setNotice('');
    try {
      const res = await fetch('/api/net-total', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month, expected: data.netTotal, actual: amount, reason, clientRef: ref.current }),
      });
      const result = await res.json();
      if (res.ok) {
        setData(result); setActual(''); setReason(''); ref.current = ''; setNotice('Correction recorded.');
      } else {
        if (res.status === 409) { ref.current = ''; await load(); }
        setError(result.error || 'Could not save correction.');
      }
    } catch { setError('Connection failed. Retry the same correction to avoid recording it twice.'); }
    finally { setSaving(false); }
  };

  return <div className="p-6 max-w-5xl">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div><h1 className="text-2xl font-bold text-slate-800">Net Total</h1><p className="text-slate-500 text-sm mt-1">Monthly money received minus money paid out.</p></div>
      <div className="flex items-center gap-2">
        <input aria-label="Month" type="month" value={month} min="1900-01" max={shopToday().slice(0, 7)} disabled={saving} onChange={(e) => { if (e.target.value) setMonth(e.target.value); }} className="border border-slate-200 bg-white px-3 py-2 rounded-xl text-sm" />
        <button onClick={() => load()} disabled={loading || saving} title="Refresh net total" className="border border-slate-200 bg-white rounded-xl p-2.5 disabled:opacity-50"><RefreshCw size={16} /></button>
      </div>
    </div>
    {error && <p role="alert" className="mb-4 bg-red-50 text-red-700 border border-red-200 p-3 rounded-xl text-sm">{error}</p>}
    {loading ? <p className="text-slate-500">Loading net total…</p> : data && <>
      <div className="grid sm:grid-cols-3 gap-4 mb-6">
        {[
          ['Calculated net', data.calculated, 'Before manual corrections'],
          ['Corrections', data.adjustmentsTotal, 'Recorded differences'],
          ['Net total', data.netTotal, 'After corrections'],
        ].map(([label, value, detail], i) => <div key={String(label)} className={i === 2 ? 'bg-blue-600 rounded-2xl p-5 text-white shadow-sm' : 'bg-white rounded-2xl border border-slate-200 p-5'}>
          <p className={i === 2 ? 'text-blue-100 text-sm font-semibold' : 'text-slate-500 text-sm font-semibold'}>{label}</p>
          <p className="text-2xl font-black mt-2 break-words">{money(Number(value))}</p><p className={i === 2 ? 'text-blue-100 text-xs mt-1' : 'text-slate-400 text-xs mt-1'}>{detail}</p>
        </div>)}
      </div>
      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h2 className="font-bold text-slate-800 mb-3">Monthly breakdown</h2>
          {[
            ['Cash and card sales', data.cashSales + data.cardSales],
            ['Udhaar payments received', data.udhaarReceived],
            ['Cash refunds', -data.cashRefunds],
            ['Net sales receipts', data.totalSales],
            ['Cash purchases', -data.cashPurchases],
            ['Supplier payments', -data.supplierPayments],
            ['Manual expenses', -data.expenses],
          ].map(([label, amount]) => <div key={String(label)} className={'flex justify-between gap-2 py-2 border-b border-slate-100 text-sm ' + (label === 'Net sales receipts' ? 'font-bold' : '')}><span>{label}</span><span className="font-semibold tabular-nums">{money(Number(amount))}</span></div>)}
          <p className="pt-2 text-xs text-slate-500">Credit purchases recorded: {money(data.creditPurchases)}. Credit is deducted only when paid. Do not enter the same purchase again as a manual expense.</p>
          <p className="text-xs text-slate-500">This is monthly cash flow across cash and card, not accounting profit or a bank balance. Opening balances or unrecorded transfers can be included as a correction with a reason.</p>
        </section>
        <form onSubmit={save} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Calculator size={18} /> Reconcile actual amount</h2>
          <p className="text-slate-500 text-sm">Enter the actual amount for this month. The difference is saved separately; existing transactions remain unchanged.</p>
          <label className="block text-xs font-semibold text-slate-500">Actual amount (Rs.)
            <input type="number" step="0.01" required value={actual} disabled={saving} onChange={(e) => { setActual(e.target.value); ref.current = ''; }} placeholder="Enter amount counted" className="block w-full mt-1 border border-slate-200 rounded-xl p-3 text-base text-slate-800" />
          </label>
          <label className="block text-xs font-semibold text-slate-500">Reason
            <textarea required maxLength={400} rows={3} value={reason} disabled={saving} onChange={(e) => { setReason(e.target.value); ref.current = ''; }} placeholder="Cash shortage, opening balance, unrecorded deposit…" className="block w-full mt-1 border border-slate-200 rounded-xl p-3 text-sm text-slate-800" />
          </label>
          {actual.trim() && Number.isFinite(Number(actual)) && <p className="text-sm text-slate-600">Correction: <b>{signed(Number(actual) - data.netTotal)}</b></p>}
          <button disabled={saving || !actual.trim() || !reason.trim() || Number(actual) === data.netTotal} className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold rounded-xl px-5 py-2.5">{saving ? 'Saving…' : 'Save correction'}</button>
          {notice && <p role="status" className="text-green-700 text-sm">{notice}</p>}
        </form>
      </div>
      <section className="bg-white border border-slate-200 rounded-2xl p-5">
        <h2 className="font-bold text-slate-800 flex items-center gap-2 mb-4"><History size={17} /> Correction history</h2>
        {!data.adjustments.length ? <p className="text-sm text-slate-500">No corrections recorded for this month.</p> :
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b border-slate-200 text-slate-500"><th className="p-2">Date (PKT)</th><th className="p-2">Before</th><th className="p-2">Actual</th><th className="p-2">Difference</th><th className="p-2">Reason</th></tr></thead><tbody>
          {data.adjustments.map((a) => <tr key={a.id} className="border-b border-slate-100"><td className="p-2 whitespace-nowrap">{new Date(a.createdAt.replace(' ', 'T') + 'Z').toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</td><td className="p-2">{money(a.expected)}</td><td className="p-2">{money(a.actual)}</td><td className="p-2 font-bold">{signed(a.delta)}</td><td className="p-2 break-words">{a.reason}</td></tr>)}
        </tbody></table></div>}
      </section>
    </>}
  </div>;
}
