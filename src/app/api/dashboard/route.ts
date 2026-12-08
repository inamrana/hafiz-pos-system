import { NextRequest, NextResponse } from 'next/server';
import { currentDb } from '@/lib/tenant-context';
import { itemsRepo, settingsRepo } from '@/lib/repo';
import { withAuth } from '@/lib/api-auth';
import { shopNowParts, shopMidnightUtc, toSqlTimestamp, shopToday } from '@/lib/utils';
import { aggregate, addDays, sumTotals } from '@/lib/money-report';

export async function GET(req: NextRequest) {
  return withAuth(req, async () => {
    const db = await currentDb();

    const today = shopNowParts();
    const monthStart = shopMidnightUtc({ ...today, day: 1 });

    // All of these are independent — fire them together instead of awaiting one
    // at a time, since each round trip to a remote Turso database adds up fast.
    const [
      settings,
      byDay,
      totalUdhaar,
      totalPayables,
      totalItems,
      lowStockItems,
      topItems,
    ] = await Promise.all([
      settingsRepo.getAll(),
      // Per-day totals for this year; udhaar counts on the day it's paid (see money-report.ts).
      aggregate('%Y-%m-%d', `${today.year}-01-01`, shopToday()),
      db.prepare<{ total: number }>('SELECT COALESCE(SUM(balance),0) AS total FROM customers').get() as Promise<{ total: number }>,
      db.prepare<{ total: number }>('SELECT COALESCE(SUM(balance),0) AS total FROM suppliers').get() as Promise<{ total: number }>,
      db.prepare<{ c: number }>('SELECT COUNT(*) AS c FROM items WHERE archived = 0').get() as Promise<{ c: number }>,
      itemsRepo.lowStock(),
      db
        .prepare(
          `SELECT bi.name, SUM(bi.quantity) AS totalQty, SUM(bi.total) AS totalRevenue
           FROM bill_items bi JOIN bills b ON b.id = bi.bill_id
           WHERE b.created_at >= ? AND b.status != 'RETURNED'
           GROUP BY bi.name ORDER BY totalRevenue DESC LIMIT 5`
        )
        .all(toSqlTimestamp(monthStart)),
    ]);

    const todayKey = shopToday();
    const monthKey = todayKey.slice(0, 7);
    const days = [...byDay.entries()];
    const todayT = sumTotals(days.filter(([d]) => d === todayKey).map(([, t]) => t));
    const monthT = sumTotals(days.filter(([d]) => d.startsWith(monthKey)).map(([, t]) => t));
    const yearT = sumTotals(days.map(([, t]) => t));
    const todaySales = { total: todayT.totalSales, count: todayT.billCount };
    const monthlySales = { total: monthT.totalSales, count: monthT.billCount };
    const yearlySales = { total: yearT.totalSales };
    const chartFrom = addDays(todayKey, -6);
    const dailyChart = days
      .filter(([d]) => d >= chartFrom)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([d, t]) => ({ _id: d, total: t.totalSales, count: t.billCount }));

    const nearExpiryDays = Number(settings.nearExpiryDays || 30);
    const expiringBatches = await itemsRepo.expiringBatches(nearExpiryDays);

    return NextResponse.json({
      todaySales: todaySales.total,
      todayBills: todaySales.count,
      monthlySales: monthlySales.total,
      monthlyBills: monthlySales.count,
      yearlySales: yearlySales.total,
      totalUdhaar: totalUdhaar.total,
      totalPayables: totalPayables.total,
      totalItems: totalItems.c,
      lowStockItems,
      expiringBatches,
      dailyChart,
      topItems,
    });
  });
}
