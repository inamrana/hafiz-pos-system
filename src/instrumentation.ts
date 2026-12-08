export async function register() {
  // In-process report scheduler for the desktop (Electron) / self-hosted app.
  // On Vercel the server doesn't keep running, so vercel.json's cron calls /api/cron/reports instead.
  if (process.env.NEXT_RUNTIME === 'nodejs' && !process.env.VERCEL && process.env.DISABLE_REPORT_SCHEDULER !== '1') {
    const { startReportScheduler } = await import('./lib/report-scheduler');
    startReportScheduler();
  }
}
