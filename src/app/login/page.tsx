'use client';

import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Lock } from 'lucide-react';

function LoginForm() {
  const params = useSearchParams();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    setLoading(false);
    if (!res.ok) {
      setError('Wrong password');
      setPassword('');
      return;
    }
    const next = params.get('next');
    window.location.href = next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 w-full max-w-sm space-y-5">
      <div className="flex flex-col items-center gap-3">
        <div className="w-12 h-12 bg-blue-600 text-white rounded-xl flex items-center justify-center">
          <Lock size={22} />
        </div>
        <h1 className="text-xl font-bold text-slate-800">Hafiz POS is locked</h1>
        <p className="text-sm text-slate-500 text-center">Enter the shop password to continue.</p>
      </div>
      <input
        type="password"
        autoFocus
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        placeholder="Password"
        className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {error && <p className="text-sm text-red-600 font-medium">{error}</p>}
      <button disabled={loading || !password} className="w-full bg-blue-600 hover:bg-blue-700 disabled:bg-slate-300 text-white py-3 rounded-xl font-semibold">
        {loading ? 'Checking...' : 'Unlock'}
      </button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
      <Suspense>
        <LoginForm />
      </Suspense>
    </div>
  );
}
