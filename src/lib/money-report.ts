/**
 * Money is counted when it is received:
 *  - CASH and CARD bills count on the day of the bill.
 *  - An UDHAAR bill is listed, but not counted as a sale that day. Its money counts
 *    on the day(s) the customer pays it back (customer_ledger PAYMENT rows with no
 *    bill_id — return adjustments carry a bill_id and are not money received).
 *  - The cost of udhaar goods is counted alongside each payment, in proportion to
 *    that customer's udhaar cost/sale ratio, so profit follows the money too.
 */
import { currentDb } from './tenant-context';
import { SHOP_TZ_SHIFT_SQL, shopDayRangeSql } from './utils';

export interface PeriodTotals {
  billCount: number;
  cashSales: number;
  cardSales: number;
  udhaarGiven: number;
  udhaarGivenCount: number;
  udhaarReceived: number;
  udhaarReceivedCash: number;
  udhaarReceivedCard: number;
  totalSales: number;
  totalCost: number;
  netProfit: number;
  cashInHand: number;
  cardTotal: number;
  cashRefunds: number;
}

export function emptyTotals(): PeriodTotals {
  return {
    billCount: 0, cashSales: 0, cardSales: 0, udhaarGiven: 0, udhaarGivenCount: 0, udhaarReceived: 0,
    udhaarReceivedCash: 0, udhaarReceivedCard: 0, totalSales: 0, totalCost: 0, netProfit: 0, cashInHand: 0,
    cardTotal: 0, cashRefunds: 0,
  };
}

function finish(t: PeriodTotals) {
  t.totalSales = t.cashSales + t.cardSales + t.udhaarReceived;
  t.netProfit = t.totalSales - t.totalCost;
  t.cashInHand = t.cashSales + t.udhaarReceivedCash - t.cashRefunds;
  t.cardTotal = t.cardSales + t.udhaarReceivedCard;
}

export function sumTotals(list: PeriodTotals[]): PeriodTotals {
  const t = emptyTotals();
  for (const r of list) for (const k of Object.keys(t) as (keyof PeriodTotals)[]) t[k] += r[k];
  finish(t);
  return t;
}

/** Cost of a bill's goods, by the cost recorded at sale time (falling back to the item's cost). */
export const BILL_COST_SQL = `(SELECT COALESCE(SUM(bi.quantity * COALESCE(bi.cost_price, i.cost_price, 0)), 0)
   FROM bill_items bi LEFT JOIN items i ON i.id = bi.item_id WHERE bi.bill_id = b.id)`;

async function udhaarCostRatios(): Promise<Map<number, number>> {
  const db = await currentDb();
  const rows = await db
    .prepare<{ customer_id: number; total: number; cost: number }>(
      `SELECT b.customer_id, COALESCE(SUM(b.total), 0) AS total, COALESCE(SUM(${BILL_COST_SQL}), 0) AS cost
         FROM bills b WHERE b.payment_type = 'UDHAAR' AND b.status != 'RETURNED' AND b.customer_id IS NOT NULL
        GROUP BY b.customer_id`
    )
    .all();
  return new Map(rows.map((r) => [r.customer_id, r.total > 0 ? Math.min(r.cost / r.total, 1) : 0]));
}

/**
 * Totals for shop-local days fromDay..toDay (YYYY-MM-DD, inclusive), bucketed by
 * strftime `fmt` on shop-local time: '%Y-%m-%d' per day, '%Y-%m' per month, '%Y' per year.
 */
export async function aggregate(fmt: '%Y-%m-%d' | '%Y-%m' | '%Y', fromDay: string, toDay: string): Promise<Map<string, PeriodTotals>> {
  const db = await currentDb();
  const [start, end] = shopDayRangeSql(fromDay, toDay);
  const out = new Map<string, PeriodTotals>();
  const bucket = (k: string) => {
    if (!out.has(k)) out.set(k, emptyTotals());
    return out.get(k)!;
  };

  const bills = await db
    .prepare<{ k: string; payment_type: string; c: number; total: number; cost: number }>(
      `SELECT strftime('${fmt}', datetime(b.created_at, ${SHOP_TZ_SHIFT_SQL})) AS k, b.payment_type, COUNT(*) AS c,
              COALESCE(SUM(b.total), 0) AS total, COALESCE(SUM(${BILL_COST_SQL}), 0) AS cost
         FROM bills b
        WHERE b.status != 'RETURNED' AND b.created_at >= ? AND b.created_at < ?
        GROUP BY k, b.payment_type`
    )
    .all(start, end);
  for (const r of bills) {
    const t = bucket(r.k);
    t.billCount += r.c;
    if (r.payment_type === 'UDHAAR') {
      t.udhaarGiven += r.total;
      t.udhaarGivenCount += r.c;
    } else {
      if (r.payment_type === 'CARD') t.cardSales += r.total;
      else t.cashSales += r.total;
      t.totalCost += r.cost;
    }
  }

  const payments = await db
    .prepare<{ k: string; method: string; customer_id: number; amount: number }>(
      `SELECT strftime('${fmt}', datetime(l.date, ${SHOP_TZ_SHIFT_SQL})) AS k, COALESCE(l.method, 'CASH') AS method,
              l.customer_id, COALESCE(SUM(l.amount), 0) AS amount
         FROM customer_ledger l
        WHERE l.type = 'PAYMENT' AND l.bill_id IS NULL AND l.date >= ? AND l.date < ?
        GROUP BY k, method, l.customer_id`
    )
    .all(start, end);
  const ratios = payments.length ? await udhaarCostRatios() : new Map<number, number>();
  for (const r of payments) {
    const t = bucket(r.k);
    t.udhaarReceived += r.amount;
    if (r.method === 'CARD') t.udhaarReceivedCard += r.amount;
    else t.udhaarReceivedCash += r.amount;
    t.totalCost += r.amount * (ratios.get(r.customer_id) ?? 0);
  }

  // Cash refunds on partly-returned cash/card bills (fully returned bills are already left out of sales).
  const refunds = await db
    .prepare<{ k: string; amount: number }>(
      `SELECT strftime('${fmt}', datetime(r.created_at, ${SHOP_TZ_SHIFT_SQL})) AS k, COALESCE(SUM(r.refund_amount), 0) AS amount
         FROM returns r JOIN bills b ON b.id = r.bill_id
        WHERE r.refund_method = 'CASH' AND b.status != 'RETURNED' AND b.payment_type != 'UDHAAR'
          AND r.created_at >= ? AND r.created_at < ?
        GROUP BY k`
    )
    .all(start, end);
  for (const r of refunds) bucket(r.k).cashRefunds += r.amount;

  for (const t of out.values()) finish(t);
  return out;
}

export async function periodTotals(fromDay: string, toDay: string): Promise<PeriodTotals> {
  return sumTotals([...(await aggregate('%Y', fromDay, toDay)).values()]);
}

// ── small date helpers on YYYY-MM-DD / YYYY-MM strings ──────────────────────
export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}

export function monthEnd(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Stored UTC timestamp → shop-local 'YYYY-MM-DD HH:MM' (Pakistan, UTC+5, no DST). */
export function toShopLocal(ts: string): string {
  const iso = ts.includes('T') ? ts : ts.replace(' ', 'T') + 'Z';
  return new Date(new Date(iso).getTime() + 5 * 3600_000).toISOString().slice(0, 16).replace('T', ' ');
}
