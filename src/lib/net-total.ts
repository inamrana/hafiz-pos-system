import { currentDb, readBatch, sql } from './tenant-context';
import { monthEnd } from './money-report';
import { shopDayRangeSql, shopToday } from './utils';

export interface NetAdjustment {
  id: number;
  delta: number;
  expected: number;
  actual: number;
  reason: string;
  createdAt: string;
}

export interface NetPurchase {
  id: number; number: string; supplier: string; date: string; paymentType: string;
  total: number; notes: string;
  items: { id: number; name: string; quantity: number; costPrice: number; total: number }[];
}
export interface NetExpense {
  id: number; date: string; category: string; description: string; method: string; amount: number;
}
export interface NetSupplierPayment {
  id: number; date: string; supplier: string; notes: string; amount: number;
}

export interface NetSummary {
  month: string;
  cashSales: number;
  cardSales: number;
  udhaarReceived: number;
  cashRefunds: number;
  totalSales: number;
  cashPurchases: number;
  creditPurchases: number;
  supplierPayments: number;
  expenses: number;
  openingBalance: number;
  monthlyMovement: number;
  calculated: number;
  adjustmentsTotal: number;
  netTotal: number;
  adjustments: NetAdjustment[];
  latestAdjustmentId: number;
  purchaseDetails: NetPurchase[];
  expenseDetails: NetExpense[];
  supplierPaymentDetails: NetSupplierPayment[];
}

const paisa = (rs: number) => Math.round(rs * 100);
const rs = (amount: number) => amount / 100;

export function validMonth(month: unknown): month is string {
  return typeof month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) && month >= '1900-01' && month <= shopToday().slice(0, 7);
}

/** Running balance for the selected Pakistan-time month, independent of profit reports.
 * Cash/card bills count on their original date even if later returned; cash refunds
 * count on the refund date (including fully returned bills and udhaar cash refunds).
 * A credit purchase isn't a cash outflow until paid through the supplier ledger.
 */
export async function monthlyNetTotal(month: string): Promise<NetSummary> {
  const from = month + '-01';
  const to = monthEnd(month);
  const [start, end] = shopDayRangeSql(from, to);
  const [sales, udhaar, refunds, purchases, supplierPayments, expenses, adjustments, previousFlows, priorAdjustments, purchaseRows, itemRows, expenseRows, supplierRows] = await readBatch([
    sql("SELECT payment_type, SUM(total) AS total FROM bills WHERE payment_type IN ('CASH','CARD') AND created_at >= ? AND created_at < ? GROUP BY payment_type", start, end),
    sql("SELECT COALESCE(SUM(amount),0) AS total FROM customer_ledger WHERE type = 'PAYMENT' AND bill_id IS NULL AND date >= ? AND date < ?", start, end),
    sql("SELECT COALESCE(SUM(refund_amount),0) AS total FROM returns WHERE refund_method = 'CASH' AND created_at >= ? AND created_at < ?", start, end),
    sql('SELECT payment_type, SUM(total) AS total FROM purchases WHERE created_at >= ? AND created_at < ? GROUP BY payment_type', start, end),
    sql("SELECT COALESCE(SUM(amount),0) AS total FROM supplier_ledger WHERE type = 'PAYMENT' AND date >= ? AND date < ?", start, end),
    sql('SELECT COALESCE(SUM(amount),0) AS total FROM expenses WHERE expense_date >= ? AND expense_date <= ?', from, to),
    sql('SELECT id, delta_paisa, expected_paisa, actual_paisa, reason, created_at FROM monthly_net_adjustments WHERE month = ? ORDER BY id DESC', month),
    // Aggregate historical flows by shop-local month and category, using exactly
    // the same paisa rounding as the monthly calculation. No rows are modified.
    sql(`SELECT SUM(total) AS total, 1 AS direction FROM bills
          WHERE payment_type IN ('CASH','CARD') AND created_at < ?
          GROUP BY strftime('%Y-%m', created_at, '+5 hours'), payment_type
        UNION ALL SELECT SUM(amount), 1 FROM customer_ledger
          WHERE type = 'PAYMENT' AND bill_id IS NULL AND date < ?
          GROUP BY strftime('%Y-%m', date, '+5 hours')
        UNION ALL SELECT SUM(refund_amount), -1 FROM returns
          WHERE refund_method = 'CASH' AND created_at < ?
          GROUP BY strftime('%Y-%m', created_at, '+5 hours')
        UNION ALL SELECT SUM(total), -1 FROM purchases
          WHERE payment_type = 'CASH' AND created_at < ?
          GROUP BY strftime('%Y-%m', created_at, '+5 hours')
        UNION ALL SELECT SUM(amount), -1 FROM supplier_ledger
          WHERE type = 'PAYMENT' AND date < ?
          GROUP BY strftime('%Y-%m', date, '+5 hours')
        UNION ALL SELECT SUM(amount), -1 FROM expenses
          WHERE expense_date < ? GROUP BY substr(expense_date, 1, 7)`, start, start, start, start, start, from),
    sql('SELECT COALESCE(SUM(delta_paisa),0) AS total, COALESCE(MAX(id),0) AS latest FROM monthly_net_adjustments WHERE month < ?', month),
    sql('SELECT id, purchase_number, supplier_name, payment_type, total, created_at, notes FROM purchases WHERE created_at >= ? AND created_at < ? ORDER BY created_at DESC, id DESC', start, end),
    sql('SELECT pi.id, pi.purchase_id, pi.name, pi.quantity, pi.cost_price, pi.total FROM purchase_items pi JOIN purchases p ON p.id = pi.purchase_id WHERE p.created_at >= ? AND p.created_at < ? ORDER BY pi.id', start, end),
    sql('SELECT id, expense_date, category, description, payment_method, amount FROM expenses WHERE expense_date >= ? AND expense_date <= ? ORDER BY expense_date DESC, id DESC', from, to),
    sql("SELECT l.id, l.date, l.amount, l.notes, s.name AS supplier FROM supplier_ledger l LEFT JOIN suppliers s ON s.id = l.supplier_id WHERE l.type = 'PAYMENT' AND l.date >= ? AND l.date < ? ORDER BY l.date DESC, l.id DESC", start, end),
  ]);
  const total = (rows: Record<string, unknown>[], method?: string) => paisa(Number((method ? rows.find((r) => r.payment_type === method) : rows[0])?.total ?? 0));
  const cashSales = total(sales, 'CASH');
  const cardSales = total(sales, 'CARD');
  const udhaarReceived = total(udhaar);
  const cashRefunds = total(refunds);
  const cashPurchases = total(purchases, 'CASH');
  const creditPurchases = total(purchases, 'CREDIT');
  const payments = total(supplierPayments);
  const otherExpenses = total(expenses);
  const totalSales = cashSales + cardSales + udhaarReceived - cashRefunds;
  const monthlyMovement = totalSales - cashPurchases - payments - otherExpenses;
  const openingBalance = previousFlows.reduce((sum, row) => sum + paisa(Number(row.total ?? 0)) * Number(row.direction), 0) + Number(priorAdjustments[0]?.total ?? 0);
  const calculated = openingBalance + monthlyMovement;
  const adjustmentsTotal = adjustments.reduce((sum, row) => sum + Number(row.delta_paisa), 0);

  const purchaseItems = new Map<number, NetPurchase['items']>();
  for (const row of itemRows) {
    const id = Number(row.purchase_id);
    const list = purchaseItems.get(id) ?? [];
    list.push({ id: Number(row.id), name: String(row.name), quantity: Number(row.quantity), costPrice: Number(row.cost_price), total: Number(row.total) });
    purchaseItems.set(id, list);
  }
  return {
    month, cashSales: rs(cashSales), cardSales: rs(cardSales), udhaarReceived: rs(udhaarReceived),
    cashRefunds: rs(cashRefunds), totalSales: rs(totalSales), cashPurchases: rs(cashPurchases),
    creditPurchases: rs(creditPurchases), supplierPayments: rs(payments), expenses: rs(otherExpenses),
    openingBalance: rs(openingBalance), monthlyMovement: rs(monthlyMovement),
    calculated: rs(calculated), adjustmentsTotal: rs(adjustmentsTotal), netTotal: rs(calculated + adjustmentsTotal),
    latestAdjustmentId: Math.max(Number(priorAdjustments[0]?.latest ?? 0), Number(adjustments[0]?.id ?? 0)),
    purchaseDetails: purchaseRows.map(row => ({ id: Number(row.id), number: String(row.purchase_number), supplier: String(row.supplier_name ?? 'Unknown supplier'), paymentType: String(row.payment_type), date: String(row.created_at), total: Number(row.total), notes: String(row.notes ?? ''), items: purchaseItems.get(Number(row.id)) ?? [] })),
    expenseDetails: expenseRows.map(row => ({ id: Number(row.id), date: String(row.expense_date), category: String(row.category), description: String(row.description ?? ''), method: String(row.payment_method), amount: Number(row.amount) })),
    supplierPaymentDetails: supplierRows.map(row => ({ id: Number(row.id), date: String(row.date), supplier: String(row.supplier ?? 'Unknown supplier'), notes: String(row.notes ?? ''), amount: Number(row.amount) })),
    adjustments: adjustments.map((row) => ({
      id: Number(row.id), delta: rs(Number(row.delta_paisa)), expected: rs(Number(row.expected_paisa)),
      actual: rs(Number(row.actual_paisa)), reason: String(row.reason), createdAt: String(row.created_at),
    })),
  };
}

export class NetChangedError extends Error {}

export async function reconcileMonthlyNet(input: { month: string; expected: number; actual: number; reason: string; clientRef: string }) {
  const db = await currentDb();
  const existing = await db.prepare<{ month: string; expected_paisa: number; actual_paisa: number; reason: string }>(
    'SELECT month, expected_paisa, actual_paisa, reason FROM monthly_net_adjustments WHERE client_ref = ?'
  ).get(input.clientRef);
  if (existing) {
    if (existing.month !== input.month || existing.expected_paisa !== paisa(input.expected) ||
        existing.actual_paisa !== paisa(input.actual) || existing.reason !== input.reason) throw new NetChangedError('Correction reference already used.');
    return monthlyNetTotal(input.month);
  }
  const snapshot = await monthlyNetTotal(input.month);
  const expected = paisa(snapshot.netTotal);
  const actual = paisa(input.actual);
  if (expected !== paisa(input.expected)) throw new NetChangedError('Net total changed. Review the refreshed amount before correcting it.');
  const delta = actual - expected;
  if (!delta) return snapshot;
  // A second owner tab's correction must not be applied on top of this stale snapshot.
  // No source bill/purchase/expense is ever modified. New sales after the snapshot
  // continue changing the running balance normally.
  const result = await db.prepare(
    'INSERT INTO monthly_net_adjustments (month, delta_paisa, expected_paisa, actual_paisa, reason, client_ref) ' +
    'SELECT ?, ?, ?, ?, ?, ? WHERE (SELECT COALESCE(MAX(id),0) FROM monthly_net_adjustments WHERE month <= ?) = ? ' +
    'ON CONFLICT(client_ref) DO NOTHING'
  ).run(input.month, delta, expected, actual, input.reason, input.clientRef, input.month, snapshot.latestAdjustmentId);
  if (!result.changes) {
    const retry = await db.prepare<{ month: string }>('SELECT month FROM monthly_net_adjustments WHERE client_ref = ?').get(input.clientRef);
    if (!retry) throw new NetChangedError('Another correction was saved. Review the refreshed amount.');
  }
  return monthlyNetTotal(input.month);
}
