'use client';
import { useState } from 'react';
import { Send } from 'lucide-react';

export default function SendReportPage() {
  const [sending, setSending] = useState<'daily' | 'monthly' | null>(null);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);
  async function send(kind: 'daily' | 'monthly') {
    if (sending || !confirm('Send the report to the configured recipients?')) return;
    setSending(kind); setMessage(null);
    try {
      const res = await fetch('/api/reports/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind }),
      });
      const result = await res.json();
      setMessage({ ok: res.ok, text: res.ok ? 'Report sent to the configured recipients.' : result.status === 'no-recipients' ? 'No recipients are configured. Contact the owner.' : 'Report could not be sent. Contact the owner or try again.' });
    } catch {
      setMessage({ ok: false, text: 'Connection failed. Please try again.' });
    } finally { setSending(null); }
  }
  return <div className="p-6 max-w-2xl">
    <h1 className="text-2xl font-bold text-slate-800 mb-1">Send Report</h1>
    <p className="text-sm text-slate-500 mb-6">Send a report to the recipients configured by the owner.</p>
    <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
      <div className="flex flex-wrap gap-3">
        <button disabled={!!sending} onClick={() => send('daily')} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white px-5 py-2.5 rounded-xl font-semibold"><Send size={16} />{sending === 'daily' ? 'Sending...' : "Send today's report"}</button>
        <button disabled={!!sending} onClick={() => send('monthly')} className="flex items-center gap-2 border border-slate-200 hover:bg-slate-50 disabled:opacity-50 px-5 py-2.5 rounded-xl font-semibold"><Send size={16} />{sending === 'monthly' ? 'Sending...' : "Send last month's report"}</button>
      </div>
      {message && <p role="status" className={message.ok ? 'text-green-700 text-sm' : 'text-red-700 text-sm'}>{message.text}</p>}
    </div>
  </div>;
}
