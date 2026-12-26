'use client';

import { useEffect, useState } from 'react';
import { Save, Send } from 'lucide-react';

const fields: { key: string; label: string; placeholder?: string }[] = [
  { key: 'shopName', label: 'Shop Name', placeholder: 'My Grocery Mart' },
  { key: 'address', label: 'Address', placeholder: 'Street, City' },
  { key: 'phone', label: 'Phone', placeholder: '03xx-xxxxxxx' },
  { key: 'currencySymbol', label: 'Currency Symbol', placeholder: 'Rs.' },
  { key: 'lowStockThreshold', label: 'Default Low Stock Threshold', placeholder: '5' },
  { key: 'nearExpiryDays', label: 'Near-Expiry Alert Window (days)', placeholder: '30' },
  { key: 'receiptFooter', label: 'Receipt Footer Message', placeholder: 'Thank you for shopping with us!' },
];

export default function SettingsPage() {
  const [values, setValues] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState<'' | 'daily' | 'monthly'>('');
  const [sendMsg, setSendMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    fetch('/api/settings?owner=1', { cache: 'no-store' }).then((r) => r.json()).then(setValues);
  }, []);

  const save = async () => {
    setLoading(true);
    setSaved(false);
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } finally {
      setLoading(false);
    }
  };

  const sendNow = async (kind: 'daily' | 'monthly') => {
    setSending(kind);
    setSendMsg(null);
    try {
      // Save the recipients first so the report goes to what's typed in now.
      const saveRecipients = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportEmails: values.reportEmails || '', whatsappRecipients: values.whatsappRecipients || '' }),
      });
      if (!saveRecipients.ok) { setSendMsg({ ok: false, text: 'Recipients could not be saved. Unlock owner controls and try again.' }); return; }
      const res = await fetch('/api/reports/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }) });
      const r = await res.json();
      if (r.status === 'no-recipients') {
        setSendMsg({ ok: false, text: 'Add at least one email (or WhatsApp number) first.' });
      } else {
        const parts: string[] = [];
        if (r.emailed?.length) parts.push(`Emailed ${r.emailed.join(', ')}`);
        if (r.whatsapp) parts.push(`WhatsApp sent to ${r.whatsapp} number(s)`);
        setSendMsg({ ok: res.ok, text: [parts.join('; ') || 'Nothing was sent', ...(r.errors || []), r.error].filter(Boolean).join(' — ') });
      }
    } catch {
      setSendMsg({ ok: false, text: 'Failed to send the report.' });
    } finally {
      setSending('');
    }
  };

  return (
    <div className="p-6 max-w-2xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-800">Shop Settings</h1>
        <p className="text-slate-500 text-sm mt-0.5">Configure your shop profile, used on receipts and reports</p>
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
        {fields.map((f) => (
          <div key={f.key}>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{f.label}</label>
            <input
              value={values[f.key] || ''}
              onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              placeholder={f.placeholder}
              className="w-full border border-slate-200 rounded-xl px-4 py-2.5 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        ))}
        <div className="flex items-center gap-3 pt-2">
          <button
            onClick={save}
            disabled={loading}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white px-5 py-2.5 rounded-xl font-semibold transition-colors"
          >
            <Save size={16} /> {loading ? 'Saving...' : 'Save Settings'}
          </button>
          {saved && <span className="text-green-600 text-sm font-semibold">Saved!</span>}
        </div>
      </div>

      <div className="mt-8 mb-4">
        <h2 className="text-lg font-bold text-slate-800">Automatic Reports</h2>
        <p className="text-slate-500 text-sm mt-0.5">
          The daily report is sent every night at 11:59 PM, and the monthly report at 11:59 PM on the last day of each month.
        </p>
      </div>
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">Email reports to (one per line)</label>
          <textarea
            rows={3}
            value={values.reportEmails || ''}
            onChange={(e) => setValues({ ...values, reportEmails: e.target.value })}
            placeholder={'owner@gmail.com\npartner@gmail.com'}
            className="w-full border border-slate-200 rounded-xl px-4 py-2.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">WhatsApp reports to (optional, one per line as phone:apikey)</label>
          <textarea
            rows={2}
            value={values.whatsappRecipients || ''}
            onChange={(e) => setValues({ ...values, whatsappRecipients: e.target.value })}
            placeholder="03001234567:123456"
            className="w-full border border-slate-200 rounded-xl px-4 py-2.5 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <p className="text-xs text-slate-400 mt-1">
            Free via CallMeBot: from each WhatsApp number, send &quot;I allow callmebot to send me messages&quot; to the number shown on{' '}
            <a href="https://www.callmebot.com/blog/free-api-whatsapp-messages/" target="_blank" rel="noreferrer" className="text-blue-600 underline">callmebot.com</a>.
            It replies with an API key — write it after the number.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button onClick={save} disabled={loading} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white px-5 py-2.5 rounded-xl font-semibold">
            <Save size={16} /> Save
          </button>
          <button onClick={() => sendNow('daily')} disabled={!!sending} className="flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 px-4 py-2.5 rounded-xl font-semibold">
            <Send size={16} /> {sending === 'daily' ? 'Sending...' : "Send today's report now"}
          </button>
          <button onClick={() => sendNow('monthly')} disabled={!!sending} className="flex items-center gap-2 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-50 text-slate-700 px-4 py-2.5 rounded-xl font-semibold">
            <Send size={16} /> {sending === 'monthly' ? 'Sending...' : "Send last month's report"}
          </button>
        </div>
        {sendMsg && <p className={`text-sm font-medium ${sendMsg.ok ? 'text-green-600' : 'text-red-600'}`}>{sendMsg.text}</p>}
      </div>
    </div>
  );
}
