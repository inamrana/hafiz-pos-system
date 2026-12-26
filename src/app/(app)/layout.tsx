import { settingsRepo } from '@/lib/repo';
import Sidebar from '@/components/Sidebar';
import Topbar from '@/components/Topbar';
import { cookies } from 'next/headers';
import { OWNER_COOKIE, ownerSessionExpiry } from '@/lib/owner-lock';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [settings, cookieStore] = await Promise.all([settingsRepo.getAll(), cookies()]);
  const ownerExpiry = ownerSessionExpiry(cookieStore.get(OWNER_COOKIE)?.value);

  return (
    <div className="flex min-h-screen">
      <Sidebar shopName={settings.shopName || 'Hafiz Stationers'} />
      <div className="flex-1 flex flex-col overflow-auto">
        <Topbar ownerExpiry={ownerExpiry} />
        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
