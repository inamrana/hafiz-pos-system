'use client';

import { LogOut } from 'lucide-react';

export default function Topbar() {
  const lock = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.href = '/login';
  };
  return (
    <div className="no-print flex items-center justify-end gap-3 px-6 py-2.5 bg-white border-b border-slate-200">
      <span className="text-xs text-slate-400">
        {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' })}
      </span>
      <button onClick={lock} title="Lock the app on this device" className="flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600">
        <LogOut size={14} /> Lock
      </button>
    </div>
  );
}
