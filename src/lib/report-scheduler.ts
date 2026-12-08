import { runDueReports } from './report-notify';

declare global {
  // eslint-disable-next-line no-var
  var __reportSchedulerStarted: boolean | undefined;
}

/**
 * Every 10 minutes, sends whatever report is due and not yet sent: today's daily
 * after 11 PM shop time, yesterday's if it was missed (PC was off), and last month's.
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
  setInterval(tick, 10 * 60_000);
}
