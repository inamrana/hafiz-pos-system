'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Calculator, History, RefreshCw, ChevronDown, Search, ShoppingCart, ReceiptText, Wallet } from 'lucide-react';
import { shopToday } from '@/lib/utils';
import type { NetSummary } from '@/lib/net-total';

const money = (value: number) => 'Rs. ' + value.toLocaleString('en-PK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (value: number) => (value < 0 ? '−' : '+') + money(Math.abs(value));
const dateLabel = (value: string) => {
  const date = new Date(value.length === 10 ? value + 'T00:00:00Z' : value.replace(' ', 'T') + 'Z');
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric' });
};
const methodLabel = (value: string) => value === 'CREDIT' ? 'Credit' : value === 'CASH' ? 'Cash' : value === 'CARD' ? 'Card' : value;

function TransactionDetails({ data }: { data: NetSummary }) {
  const [tab, setTab] = useState<'purchases' | 'expenses' | 'payments'>('purchases');
  const [search, setSearch] = useState('');
  const query = search.trim().toLowerCase();
  const matches = (...values: string[]) => values.join(' ').toLowerCase().includes(query);
  const purchases = data.purchaseDetails.filter(p => matches(p.number, p.supplier, p.notes, dateLabel(p.date), methodLabel(p.paymentType), ...p.items.map(i => i.name)));
  const expenses = data.expenseDetails.filter(e => matches(e.category, e.description, methodLabel(e.method), dateLabel(e.date)));
  const payments = data.supplierPaymentDetails.filter(p => matches(p.supplier, p.notes, dateLabel(p.date)));
  const tabs = [
    { key: 'purchases' as const, label: 'Purchases', count: data.purchaseDetails.length, icon: ShoppingCart },
    { key: 'expenses' as const, label: 'Expenses', count: data.expenseDetails.length, icon: ReceiptText },
    { key: 'payments' as const, label: 'Supplier payments', count: data.supplierPaymentDetails.length, icon: Wallet },
  ];
  return <section className="bg-white border border-slate-200 rounded-2xl p-5 mb-6">
    <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
      <h2 className="font-bold text-slate-800">Transaction details</h2>
      <label className="relative"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><input aria-label="Search transactions" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search item, supplier, expense…" className="border border-slate-200 rounded-xl pl-9 pr-3 py-2.5 text-sm w-full sm:w-64" /></label>
    </div>
    <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3 mb-4">
      {tabs.map(t => <button type="button" key={t.key} aria-pressed={tab === t.key} onClick={() => { setTab(t.key); setSearch(''); }} className={'rounded-xl px-3 py-2 text-sm font-semibold flex gap-2 items-center ' + (tab === t.key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200')}><t.icon size={16} />{t.label} ({t.count})</button>)}
    </div>
    {tab === 'purchases' && <>
      <div className="flex flex-wrap gap-3 mb-3 text-sm"><span className="font-semibold text-slate-800">Cash paid: {money(data.cashPurchases)}</span><span className="text-amber-700">Credit recorded: {money(data.creditPurchases)}</span></div>
      {purchases.length === 0 ? <p className="text-sm text-slate-500 py-4">{query ? 'No matching purchases.' : 'No purchases recorded this month.'}</p> : <div className="space-y-3">
        {purchases.map((p, index) => <details key={p.id} open={index === 0 || !!query} className="border border-slate-200 rounded-xl group overflow-hidden">
          <summary className="list-none cursor-pointer flex items-center gap-3 p-3 hover:bg-slate-50">
            <ChevronDown size={16} className="text-slate-400 shrink-0 group-open:rotate-180" />
            <div className="min-w-0 flex-1"><p className="font-semibold text-sm text-slate-800 break-words">{p.supplier} <span className="font-normal text-slate-500">· {p.number}</span></p><p className="mt-1 text-xs text-slate-500">{dateLabel(p.date)} · {p.items.length} item lines</p><p className="mt-1 text-xs text-slate-600 truncate">{p.items.map(i => i.name).join(', ') || 'No item lines recorded'}</p></div>
            <div className="text-right shrink-0"><p className="font-bold text-sm tabular-nums">{money(p.total)}</p><span className={'inline-block mt-1 text-xs rounded-md px-2 py-0.5 ' + (p.paymentType === 'CREDIT' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-700')}>{methodLabel(p.paymentType)}</span></div>
          </summary>
          {p.notes && <p className="px-4 py-2 bg-slate-50 text-sm text-slate-600 break-words">{p.notes}</p>}
          <div className="overflow-x-auto border-t border-slate-100"><table className="w-full text-sm min-w-[450px]"><thead className="bg-slate-50 text-slate-500 text-left"><tr><th className="p-2 pl-4">Item</th><th className="p-2 text-right">Qty</th><th className="p-2 text-right">Unit cost</th><th className="p-2 pr-4 text-right">Amount</th></tr></thead><tbody>{p.items.map(i => <tr key={i.id} className="border-t border-slate-100"><td className="p-2 pl-4">{i.name}</td><td className="p-2 text-right tabular-nums">{i.quantity}</td><td className="p-2 text-right whitespace-nowrap">{money(i.costPrice)}</td><td className="p-2 pr-4 text-right whitespace-nowrap font-medium">{money(i.total)}</td></tr>)}</tbody></table></div>
        </details>)}
      </div>}
    </>}
    {tab === 'expenses' && <>
      <p className="text-sm font-semibold mb-3">Total expenses: {money(data.expenses)}</p>
      {expenses.length === 0 ? <p className="text-sm text-slate-500 py-4">{query ? 'No matching expenses.' : 'No expenses recorded this month.'}</p> : <div className="overflow-x-auto"><table className="w-full text-sm min-w-[500px]"><thead className="bg-slate-50 text-slate-500 text-left"><tr><th className="p-3">Date</th><th className="p-3">Category</th><th className="p-3">Description</th><th className="p-3">Method</th><th className="p-3 text-right">Amount</th></tr></thead><tbody>{expenses.map(e => <tr key={e.id} className="border-b border-slate-100"><td className="p-3 whitespace-nowrap">{dateLabel(e.date)}</td><td className="p-3 font-medium">{e.category}</td><td className="p-3 break-words">{e.description || '—'}</td><td className="p-3">{methodLabel(e.method)}</td><td className="p-3 font-semibold text-right whitespace-nowrap">{money(e.amount)}</td></tr>)}</tbody></table></div>}
    </>}
    {tab === 'payments' && <>
      <p className="text-sm font-semibold mb-3">Total supplier payments: {money(data.supplierPayments)}</p>
      {payments.length === 0 ? <p className="text-sm text-slate-500 py-4">{query ? 'No matching payments.' : 'No supplier payments recorded this month.'}</p> : <div className="overflow-x-auto"><table className="w-full text-sm min-w-[400px]"><thead className="bg-slate-50 text-slate-500 text-left"><tr><th className="p-3">Date</th><th className="p-3">Supplier</th><th className="p-3">Notes</th><th className="p-3 text-right">Amount paid</th></tr></thead><tbody>{payments.map(p => <tr key={p.id} className="border-b border-slate-100"><td className="p-3 whitespace-nowrap">{dateLabel(p.date)}</td><td className="p-3 font-medium">{p.supplier}</td><td className="p-3 break-words">{p.notes || '—'}</td><td className="p-3 font-semibold text-right whitespace-nowrap">{money(p.amount)}</td></tr>)}</tbody></table></div>}
    </>}
  </section>;
}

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

  return <div className="p-4 md:p-6 max-w-6xl">
    <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div><h1 className="text-2xl font-bold text-slate-800">Net Total</h1><p className="text-slate-500 text-sm mt-1">Opening balance, money received, expenses and closing balance.</p></div>
      <div className="flex items-center gap-2">
        <input aria-label="Month" type="month" value={month} min="1900-01" max={shopToday().slice(0, 7)} disabled={saving || loading} onChange={(e) => { if (e.target.value) setMonth(e.target.value); }} className="border border-slate-200 bg-white px-3 py-2 rounded-xl text-sm" />
        <button onClick={() => load()} disabled={loading || saving} title="Refresh net total" className="border border-slate-200 bg-white rounded-xl p-2.5 disabled:opacity-50"><RefreshCw size={16} /></button>
      </div>
    </div>
    {error && <p role="alert" className="mb-4 bg-red-50 text-red-700 border border-red-200 p-3 rounded-xl text-sm">{error}</p>}
    {loading ? <p className="text-slate-500">Loading net total…</p> : data && <>
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        {[
          ['Opening balance', data.openingBalance, 'Previous month’s closing balance'],
          ['Money received', data.totalSales, 'Sales and udhaar, net of refunds'],
          ['Money paid out', data.cashPurchases + data.supplierPayments + data.expenses, 'Purchases, supplier payments and expenses'],
          ['Closing balance', data.netTotal, 'Carries forward to the next month'],
        ].map(([label, value, detail], i) => <div key={String(label)} className={i === 3 ? 'bg-blue-600 rounded-2xl p-5 text-white shadow-sm' : 'bg-white rounded-2xl border border-slate-200 p-5'}>
          <p className={i === 3 ? 'text-blue-100 text-sm font-semibold' : 'text-slate-500 text-sm font-semibold'}>{label}</p>
          <p className="text-2xl font-black mt-2 break-words">{money(Number(value))}</p><p className={i === 3 ? 'text-blue-100 text-xs mt-1' : 'text-slate-400 text-xs mt-1'}>{detail}</p>
        </div>)}
      </div>
      <div className="grid lg:grid-cols-2 gap-5 mb-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2">
          <h2 className="font-bold text-slate-800 mb-3">Monthly breakdown</h2>
          {[
            ['Opening balance', data.openingBalance],
            ['Cash sales', data.cashSales],
            ['Card sales', data.cardSales],
            ['Udhaar payments received', data.udhaarReceived],
            ['Cash refunds', -data.cashRefunds],
            ['Net sales receipts', data.totalSales],
            ['Cash purchases', -data.cashPurchases],
            ['Supplier payments', -data.supplierPayments],
            ['Manual expenses', -data.expenses],
            ['Net movement this month', data.monthlyMovement],
            ['Calculated balance', data.calculated],
            ['Manual corrections', data.adjustmentsTotal],
            ['Closing balance', data.netTotal],
          ].map(([label, amount]) => <div key={String(label)} className={'flex justify-between gap-2 py-2 border-b border-slate-100 text-sm ' + (['Opening balance', 'Net movement this month', 'Closing balance'].includes(String(label)) ? 'font-bold bg-slate-50 px-2 rounded-lg' : '')}><span>{label}</span><span className="font-semibold tabular-nums">{money(Number(amount))}</span></div>)}
          <p className="pt-2 text-xs text-slate-500">Credit purchases recorded: {money(data.creditPurchases)}. Credit is deducted only when paid. Do not enter the same purchase again as a manual expense.</p>
          <p className="text-xs text-slate-500">The opening balance includes earlier recorded transactions and corrections; it starts at zero before recorded history. Reconcile once against actual money if previous transactions or balances are missing. This is tracked cash and card combined, not accounting profit.</p>
        </section>
        <form onSubmit={save} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <h2 className="font-bold text-slate-800 flex items-center gap-2"><Calculator size={18} /> Reconcile actual amount</h2>
          <p className="text-slate-500 text-sm">Enter the actual combined cash and bank/card balance you want to track. The difference is recorded separately and carries forward; existing transactions remain unchanged.</p>
          <label className="block text-xs font-semibold text-slate-500">Actual amount (Rs.)
            <input type="number" step="0.01" required value={actual} disabled={saving} onChange={(e) => { setActual(e.target.value); ref.current = ''; }} placeholder="Enter amount counted" className="block w-full mt-1 border border-slate-200 rounded-xl p-3 text-base text-slate-800" />
          </label>
          <label className="block text-xs font-semibold text-slate-500">Reason
            <textarea required maxLength={400} rows={3} value={reason} disabled={saving} onChange={(e) => { setReason(e.target.value); ref.current = ''; }} placeholder="Cash shortage, missing opening balance, unrecorded deposit…" className="block w-full mt-1 border border-slate-200 rounded-xl p-3 text-sm text-slate-800" />
          </label>
          {actual.trim() && Number.isFinite(Number(actual)) && <p className="text-sm text-slate-600">Correction: <b>{signed(Number(actual) - data.netTotal)}</b></p>}
          <button disabled={saving || !actual.trim() || !reason.trim() || Number(actual) === data.netTotal} className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white font-semibold rounded-xl px-5 py-2.5">{saving ? 'Saving…' : 'Save correction'}</button>
          {notice && <p role="status" className="text-green-700 text-sm">{notice}</p>}
        </form>
      </div>
      <TransactionDetails key={data.month} data={data} />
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
