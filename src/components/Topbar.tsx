'use client';

import { useEffect, useState } from 'react';
import { Lock, LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';

export default function Topbar({ ownerExpiry }: { ownerExpiry: number | null }) {
  const router = useRouter();
  const [ownerActive, setOwnerActive] = useState(!!ownerExpiry);
  // Clear a private screen on relock, but never interrupt an in-progress sale.
  const clearOwnerScreen = () => {
    setOwnerActive(false);
    const path = window.location.pathname;
    if (['/stock', '/stock/manage', '/expenses', '/activity', '/net-total', '/settings'].includes(path)) {
      window.location.replace('/');
    } else {
      router.refresh();
    }
  };
  const lockOwner = async () => {
    const res = await fetch('/api/auth/owner', { method: 'DELETE' });
    if (res.ok) clearOwnerScreen();
    else alert('Could not lock owner controls. Please try again.');
  };
  useEffect(() => {
    if (!ownerExpiry || !ownerActive) return;
    const check = () => {
      if (Date.now() >= ownerExpiry) clearOwnerScreen();
      else fetch('/api/auth/owner', { cache: 'no-store' })
        .then((r) => r.json()).then((s) => { if (!s.expiresAt) clearOwnerScreen(); }).catch(() => {});
    };
    const timer = window.setTimeout(check, Math.max(0, ownerExpiry - Date.now()));
    const interval = window.setInterval(check, 15_000);
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearTimeout(timer); clearInterval(interval);
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, [ownerExpiry, ownerActive]);

  const lock = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  };
  return (
    <div className="no-print flex items-center justify-end gap-3 px-6 py-2.5 bg-white border-b border-slate-200">
      {ownerActive && <button onClick={lockOwner} title="Lock owner controls and return to dashboard" className="flex items-center gap-1 text-xs font-semibold text-amber-700 hover:text-red-600"><Lock size={14} /> Lock owner controls</button>}
      <span className="text-xs text-slate-400">
        {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
      </span>
      <button onClick={lock} title="Lock the app on this device" className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600">
        <LogOut size={14} /> Lock
      </button>
    </div>
  );
}
