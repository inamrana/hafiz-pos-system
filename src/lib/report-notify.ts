/**
 * Daily and monthly report delivery: email over SMTP (a free Gmail account with an
 * app password works) and, optionally, WhatsApp via CallMeBot's free personal API.
 *
 * Recipients are settings (Settings page → Automatic Reports):
 *   reportEmails        comma/newline separated email addresses
 *   whatsappRecipients  one "phone:apikey" per line (key from CallMeBot activation)
 */
import nodemailer from 'nodemailer';
import { currentDb } from './tenant-context';
import { activityRepo, reportsRepo, settingsRepo } from './repo';
import type { ActivityEntry } from './models';
import { aggregate, addDays, monthEnd, prevMonth, sumTotals, toShopLocal, type PeriodTotals } from './money-report';
import { formatCurrency, shopToday } from './utils';

export type ReportKind = 'daily' | 'monthly';

interface Rendered { subject: string; text: string; html: string; whatsapp: string }

const money = (n: number) => formatCurrency(n);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const qty = (n: number | null) => (n === null || n === undefined ? '?' : String(Math.round(n * 1000) / 1000));
const prettyDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const prettyMonth = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const ACTION_LABEL: Record<string, string> = {
  ADJUST: 'Stock changed', OPENING: 'Opening stock', ITEM_CREATE: 'Item added', ITEM_EDIT: 'Item edited',
  ITEM_DELETE: 'Item deleted', ITEM_ARCHIVE: 'Item deleted (archived)', ITEM_MERGE: 'Items merged', IMPORT: 'Excel import',
  PURCHASE: 'Stock bought', RETURN: 'Return', EXPENSE: 'Expense', EXPENSE_DELETE: 'Expense deleted', SALE: 'Sale',
};

/** One readable line for an activity entry, e.g. 'Stock changed: "Register No 300" 2 → 5 (Recount)'. */
export function describeActivity(a: ActivityEntry): string {
  const label = ACTION_LABEL[a.action] || a.action;
  const parts = [`${label}:`];
  if (a.item_name) parts.push(`"${a.item_name}"`);
  if (a.qty_before !== null && a.qty_after !== null && a.qty_before !== undefined) parts.push(`${qty(a.qty_before)} → ${qty(a.qty_after)}`);
  else if (a.qty_change) parts.push(`${a.qty_change > 0 ? '+' : ''}${qty(a.qty_change)}`);
  if (a.amount && (a.action === 'PURCHASE' || a.action.startsWith('EXPENSE') || a.action === 'RETURN')) parts.push(money(a.amount));
  const extra = [a.reason, a.details, a.reference].filter((x) => x && String(x).trim()).join('; ');
  return extra ? `${parts.join(' ')} (${extra})` : parts.join(' ');
}

function summaryLines(t: PeriodTotals, period: string, expenses: number): [string, string][] {
  return [
    [`Total sale (${period})`, money(t.totalSales)],
    ['Udhaar given (not counted yet)', `${money(t.udhaarGiven)} — ${t.udhaarGivenCount} bill(s)`],
    ['Udhaar received (counted)', money(t.udhaarReceived)],
    ['Cost', money(t.totalCost)],
    ['Profit', money(t.netProfit)],
    ['Money in cash', money(t.cashInHand)],
    ['Money in card', money(t.cardTotal)],
    ['Bills', String(t.billCount)],
    ['Expenses paid', money(expenses)],
  ];
}

function htmlTable(rows: string[][], head?: string[]) {
  const cell = 'padding:6px 10px;border-bottom:1px solid #e2e8f0;font-size:13px';
  const th = head ? `<tr>${head.map((h) => `<th style="text-align:left;padding:6px 10px;background:#f1f5f9;font-size:12px;color:#475569">${esc(h)}</th>`).join('')}</tr>` : '';
  return `<table style="border-collapse:collapse;width:100%;margin:8px 0 18px">${th}${rows
    .map((r) => `<tr>${r.map((c) => `<td style="${cell}">${esc(c)}</td>`).join('')}</tr>`)
    .join('')}</table>`;
}
const h3 = (t: string) => `<h3 style="margin:18px 0 4px;font-size:15px;color:#0f172a">${esc(t)}</h3>`;
const none = '<p style="color:#94a3b8">None.</p>';

async function expensesBetween(fromDay: string, toDay: string): Promise<number> {
  const db = await currentDb();
  const r = await db
    .prepare<{ total: number }>('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE expense_date >= ? AND expense_date <= ?')
    .get(fromDay, toDay);
  return r?.total || 0;
}

async function renderDaily(shopName: string, day: string): Promise<Rendered> {
  const [r, activity, expenses] = await Promise.all([
    reportsRepo.daily(day),
    activityRepo.list({ from: day, to: day, group: 'manual', limit: 1000 }),
    expensesBetween(day, day),
  ]);
  const t = r.totals;
  const sum = summaryLines(t, 'today', expenses);
  const udhaarBills = r.bills.filter((b) => b.payment_type === 'UDHAAR');
  const changes = [...activity].reverse(); // oldest first reads like a diary
  const time = (ts: string) => toShopLocal(ts).slice(11);

  const text = [`${shopName} — Daily Report — ${prettyDay(day)}`, '', ...sum.map(([k, v]) => `${k}: ${v}`)];
  if (udhaarBills.length) {
    text.push('', 'Udhaar given today:');
    for (const b of udhaarBills) text.push(`- ${time(b.created_at)} ${b.customer_name}: ${money(b.total)} (${b.bill_number})`);
  }
  if (r.udhaarPayments.length) {
    text.push('', 'Udhaar received today:');
    for (const p of r.udhaarPayments) text.push(`- ${time(p.date)} ${p.customer_name}: ${money(p.amount)} (${p.method})`);
  }
  text.push('', 'Stock changes, edits, deletions, purchases & returns:');
  if (!changes.length) text.push('- None');
  for (const a of changes) text.push(`- ${time(a.created_at)} ${describeActivity(a)}`);

  let html = `<div style="font-family:Arial,sans-serif;max-width:700px;color:#0f172a"><h2 style="margin:0 0 4px">${esc(shopName)}</h2>
<p style="margin:0 0 12px;color:#64748b">Daily Report — ${esc(prettyDay(day))}</p>`;
  html += htmlTable(sum.map(([k, v]) => [k, v]));
  html += h3('Bills');
  html += r.bills.length
    ? htmlTable(
        r.bills.map((b) => [time(b.created_at), b.bill_number, b.customer_name, b.payment_type + (b.counted ? '' : ' (counted when paid)'), money(b.total), b.counted ? money(b.profit) : '—']),
        ['Time', 'Bill', 'Customer', 'Payment', 'Total', 'Profit']
      )
    : none;
  html += h3('Udhaar received');
  html += r.udhaarPayments.length ? htmlTable(r.udhaarPayments.map((p) => [time(p.date), p.customer_name, p.method, money(p.amount)]), ['Time', 'Customer', 'Method', 'Amount']) : none;
  html += h3('Stock changes, edits, deletions, purchases & returns');
  html += changes.length ? htmlTable(changes.map((a) => [time(a.created_at), describeActivity(a)]), ['Time', 'What happened']) : none;
  html += '</div>';

  const wa = [`*${shopName}* — ${prettyDay(day)}`, ...sum.map(([k, v]) => `${k}: ${v}`)];
  if (changes.length) {
    wa.push('', 'Changes:');
    for (const a of changes.slice(0, 15)) wa.push(`- ${time(a.created_at)} ${describeActivity(a)}`);
    if (changes.length > 15) wa.push(`…and ${changes.length - 15} more (see email)`);
  }
  return { subject: `${shopName} — Daily Report ${prettyDay(day)} — Sale ${money(t.totalSales)}`, text: text.join('\n'), html, whatsapp: wa.join('\n') };
}

async function renderMonthly(shopName: string, month: string): Promise<Rendered> {
  const from = `${month}-01`;
  const to = monthEnd(month);
  const [byDay, activity, expenses] = await Promise.all([
    aggregate('%Y-%m-%d', from, to),
    activityRepo.list({ from, to, group: 'manual', limit: 5000 }),
    expensesBetween(from, to),
  ]);
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b));
  const t = sumTotals(days.map(([, d]) => d));
  const sum = summaryLines(t, 'month', expenses);
  const counts = new Map<string, number>();
  for (const a of activity) counts.set(a.action, (counts.get(a.action) || 0) + 1);
  const important = [...activity].reverse().filter((a) => ['ADJUST', 'ITEM_DELETE', 'ITEM_ARCHIVE', 'ITEM_MERGE', 'RETURN', 'EXPENSE_DELETE'].includes(a.action));

  const text = [`${shopName} — Monthly Report — ${prettyMonth(month)}`, '', ...sum.map(([k, v]) => `${k}: ${v}`), '', 'Day by day:'];
  for (const [d, x] of days) text.push(`- ${d}: sale ${money(x.totalSales)}, profit ${money(x.netProfit)}, cash ${money(x.cashInHand)}, card ${money(x.cardTotal)}, udhaar given ${money(x.udhaarGiven)}`);
  text.push('', 'Activity this month:');
  for (const [k, n] of counts) text.push(`- ${ACTION_LABEL[k] || k}: ${n}`);
  if (important.length) {
    text.push('', 'Stock corrections, deletions & returns:');
    for (const a of important.slice(0, 300)) text.push(`- ${toShopLocal(a.created_at)} ${describeActivity(a)}`);
  }

  let html = `<div style="font-family:Arial,sans-serif;max-width:760px;color:#0f172a"><h2 style="margin:0 0 4px">${esc(shopName)}</h2>
<p style="margin:0 0 12px;color:#64748b">Monthly Report — ${esc(prettyMonth(month))}</p>`;
  html += htmlTable(sum.map(([k, v]) => [k, v]));
  html += h3('Day by day');
  html += days.length
    ? htmlTable(days.map(([d, x]) => [d, String(x.billCount), money(x.totalSales), money(x.netProfit), money(x.cashInHand), money(x.cardTotal), money(x.udhaarGiven), money(x.udhaarReceived)]),
        ['Day', 'Bills', 'Sale', 'Profit', 'Cash', 'Card', 'Udhaar given', 'Udhaar recv'])
    : none;
  html += h3('Activity this month');
  html += counts.size ? htmlTable([...counts].map(([k, n]) => [ACTION_LABEL[k] || k, String(n)])) : none;
  if (important.length) {
    html += h3('Stock corrections, deletions & returns');
    html += htmlTable(important.slice(0, 300).map((a) => [toShopLocal(a.created_at), describeActivity(a)]), ['When', 'What happened']);
  }
  html += '</div>';

  const wa = [`*${shopName}* — ${prettyMonth(month)}`, ...sum.map(([k, v]) => `${k}: ${v}`)];
  return { subject: `${shopName} — Monthly Report ${prettyMonth(month)} — Sale ${money(t.totalSales)}`, text: text.join('\n'), html, whatsapp: wa.join('\n') };
}

const splitList = (v: string | undefined) => (v || '').split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
const pkPhone = (p: string) => { const d = p.replace(/\D/g, ''); return d.startsWith('0') ? '92' + d.slice(1) : d; };

async function sendEmail(to: string[], r: Rendered) {
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) throw new Error('Email is not set up: SMTP_USER and SMTP_PASS are missing.');
  const port = Number(process.env.SMTP_PORT || 465);
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port,
    secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  await transport.sendMail({ from: process.env.SMTP_FROM || process.env.SMTP_USER, to: to.join(', '), subject: r.subject, text: r.text, html: r.html });
}

async function sendWhatsApp(entries: string[], message: string): Promise<string[]> {
  const errors: string[] = [];
  for (const entry of entries) {
    const [phoneRaw, apikey] = entry.split(':').map((s) => s.trim());
    if (!phoneRaw || !apikey) { errors.push(`WhatsApp "${entry}": expected phone:apikey`); continue; }
    const url = `https://api.callmebot.com/whatsapp.php?phone=${pkPhone(phoneRaw)}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(apikey)}`;
    try {
      const res = await fetch(url);
      const body = await res.text();
      if (!res.ok || /error|invalid/i.test(body.slice(0, 500))) errors.push(`WhatsApp ${phoneRaw}: ${res.status} ${body.replace(/<[^>]+>/g, ' ').slice(0, 160).trim()}`);
    } catch (e) {
      errors.push(`WhatsApp ${phoneRaw}: ${e instanceof Error ? e.message : 'failed'}`);
    }
  }
  return errors;
}

/**
 * Marks a report as sent (true) unless it already was. A report sent too early —
 * a day's report before noon of that day, or a month's before noon of its last
 * day — does not count, so the real one still goes out that night.
 */
async function claim(kind: ReportKind, period: string) {
  const db = await currentDb();
  const lastDay = kind === 'daily' ? period : monthEnd(period);
  const cutoff = `${lastDay} 07:00:00`; // 12:00 noon Pakistan time, in UTC
  const res = await db
    .prepare(
      `INSERT INTO report_runs (kind, period) VALUES (?, ?)
       ON CONFLICT(kind, period) DO UPDATE SET sent_at = datetime('now') WHERE report_runs.sent_at < ?`,
    )
    .run(kind, period, cutoff);
  return res.changes > 0;
}
async function unclaim(kind: ReportKind, period: string) {
  const db = await currentDb();
  await db.prepare('DELETE FROM report_runs WHERE kind = ? AND period = ?').run(kind, period);
}

export interface SendResult {
  kind: ReportKind;
  period: string;
  status: 'sent' | 'skipped' | 'no-recipients' | 'error';
  emailed: string[];
  whatsapp: number;
  errors: string[];
}

/** Sends one report. Without `force`, a report already sent for that period is skipped. */
export async function sendReport(kind: ReportKind, period: string, force = false): Promise<SendResult> {
  const settings = await settingsRepo.getAll();
  const emails = [...new Set([...splitList(settings.reportEmails), ...splitList(process.env.OWNER_REPORT_EMAIL)].map((e) => e.toLowerCase()))];
  const wa = splitList(settings.whatsappRecipients);
  const base: SendResult = { kind, period, status: 'sent', emailed: [], whatsapp: 0, errors: [] };
  if (!emails.length && !wa.length) return { ...base, status: 'no-recipients' };
  if (!force && !(await claim(kind, period))) return { ...base, status: 'skipped' };
  try {
    const shopName = settings.shopName || 'Hafiz Stationers';
    const rendered = kind === 'daily' ? await renderDaily(shopName, period) : await renderMonthly(shopName, period);
    const errors: string[] = [];
    let emailed: string[] = [];
    if (emails.length) {
      try { await sendEmail(emails, rendered); emailed = emails; }
      catch (e) { errors.push(`Email: ${e instanceof Error ? e.message : 'failed'}`); }
    }
    const waErrors = wa.length ? await sendWhatsApp(wa, rendered.whatsapp) : [];
    errors.push(...waErrors);
    const waSent = wa.length - waErrors.length;
    const anySent = emailed.length > 0 || waSent > 0;
    if (!anySent && !force) await unclaim(kind, period); // let the next run retry
    return { ...base, status: anySent ? 'sent' : 'error', emailed, whatsapp: waSent, errors };
  } catch (e) {
    if (!force) await unclaim(kind, period);
    throw e;
  }
}

/** Shop-time "HH:MM" after which today's daily report goes out. Default 11:59 PM. */
const DAILY_TIME = (() => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(process.env.REPORT_DAILY_TIME ?? '23:59');
  return m ? Number(m[1]) * 60 + Number(m[2]) : 23 * 60 + 59;
})();

function shopMinutes(): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return (get('hour') % 24) * 60 + get('minute');
}

/**
 * Reports due now (shop time):
 *  - yesterday's daily, if it was missed;
 *  - today's daily once it is DAILY_TIME, or when `todayNow` is set (the nightly
 *    cron, which on Vercel can fire a little early). A nightly run that lands after
 *    midnight sends only the day that just ended, never the new, empty day;
 *  - a month's report on its last night, and last month's if that was missed.
 */
export function dueReports(todayNow = false): { kind: ReportKind; period: string }[] {
  const today = shopToday();
  const mins = shopMinutes();
  const todayClosed = mins >= DAILY_TIME || (todayNow && mins >= 12 * 60);
  const thisMonth = today.slice(0, 7);
  const due: { kind: ReportKind; period: string }[] = [{ kind: 'daily', period: addDays(today, -1) }];
  if (todayClosed) due.push({ kind: 'daily', period: today });
  due.push({ kind: 'monthly', period: prevMonth(thisMonth) });
  if (todayClosed && today === monthEnd(thisMonth)) due.push({ kind: 'monthly', period: thisMonth });
  return due;
}

export async function runDueReports(todayNow = false): Promise<SendResult[]> {
  const results: SendResult[] = [];
  for (const { kind, period } of dueReports(todayNow)) {
    try {
      results.push(await sendReport(kind, period));
    } catch (e) {
      results.push({ kind, period, status: 'error', emailed: [], whatsapp: 0, errors: [e instanceof Error ? e.message : String(e)] });
    }
  }
  return results;
}
