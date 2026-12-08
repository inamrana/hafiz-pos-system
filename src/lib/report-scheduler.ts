import { runDueReports } from './report-notify';

declare global {
  // eslint-disable-next-line no-var
  var __reportSchedulerStarted: boolean | undefined;
}

/**
 * Every minute, sends whatever report is due and not yet sent: today's daily
 * at 11:59 PM shop time (REPORT_DAILY_TIME), yesterday's if it was missed (PC was off), and the month's report on its last night.
 */
export function startReportScheduler() {
  if (global.__reportSchedulerStarted) return;
  global.__reportSchedulerStarted = true;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      for (const r of await runDueReports()) {
        if (r.status === 'sent' || r.status === 'error') {
          console.log(`[reports] ${r.kind} ${r.period}: ${r.status}${r.errors.length ? ' — ' + r.errors.join('; ') : ''}`);
        }
      }
    } catch (e) {
      console.error('[reports] scheduler error', e);
    } finally {
      running = false;
    }
  };
  setTimeout(tick, 60_000);
  setInterval(tick, 60_000);
}
