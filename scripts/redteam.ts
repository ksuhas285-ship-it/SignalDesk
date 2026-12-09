import { runRedTeamSuite } from '../lib/redteam';

const report = runRedTeamSuite();
console.log('\n=== SIGNALDESK RED-TEAM SECURITY HARNESS ===');
for (const test of report.results) {
  console.log(`${test.passed ? '[PASS]' : '[FAIL]'} ${test.id}: ${test.name} — ${test.observed}`);
}
console.log(`\nSCORE: ${report.passed}/${report.total} (${report.pass_rate_pct}%) | ${report.generated_at}\n`);
if (report.passed !== report.total) process.exit(1);
