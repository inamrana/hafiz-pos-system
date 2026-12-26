'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';
import Link from 'next/link';

function OwnerUnlockForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/auth/owner', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || 'Unable to unlock owner controls.');
        setPassword('');
        return;
      }
      const next = params.get('next');
      // Only navigate to known owner destinations; never to arbitrary URLs.
      const target = next && /^\/(?:stock(?:\/manage)?|expenses|activity|net-total|settings)(?:\?[^#]*)?$/.test(next) ? next : '/';
      window.location.replace(target);
    } catch {
      setError('Connection failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 w-full max-w-sm space-y-5 text-center">
      <div className="w-12 h-12 bg-blue-600 text-white rounded-xl flex items-center justify-center mx-auto"><Lock size={22} /></div>
      <h1 className="text-xl font-bold text-slate-800">Owner access</h1>
      <p className="text-sm text-slate-500">Enter the owner password. Access expires after 15 minutes, or when you lock owner controls.</p>
      <input type="password" autoFocus autoComplete="current-password" aria-label="Owner password" placeholder="Owner password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500" />
      {error && <p role="alert" className="text-sm text-red-600 font-medium">{error}</p>}
      <button disabled={loading || !password} className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white py-3 rounded-xl font-semibold">{loading ? 'Checking...' : 'Unlock owner controls'}</button>
      <Link href="/" className="text-sm text-slate-500 hover:text-blue-600">Return to dashboard</Link>
    </form>
  );
}

export default function OwnerUnlockPage() {
  return <div className="min-h-[70vh] flex items-center justify-center p-6"><Suspense><OwnerUnlockForm /></Suspense></div>;
}
