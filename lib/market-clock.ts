export type NseMarketPhase =
  | 'pre-open'
  | 'open'
  | 'closing-soon'
  | 'closing-auction'
  | 'post-close'
  | 'closed'
  | 'weekend'
  | 'holiday';

export interface NseMarketClock {
  nowIso: string;
  time: string;
  date: string;
  phase: NseMarketPhase;
  label: string;
  detail: string;
  isTradingSession: boolean;
  progressPct: number;
  progressLabel: string;
  countdownTargetIso: string | null;
  countdownLabel: string;
  nextSessionIso: string | null;
  nextSessionLabel: string;
}

// NSE cash-equity holidays for 2026, based on the exchange's published 2026 calendar.
// Refresh this list when NSE publishes the next year's circular.
const NSE_HOLIDAYS_2026 = new Set([
  '2026-01-26', '2026-03-03', '2026-03-26', '2026-03-31', '2026-04-03',
  '2026-04-14', '2026-05-01', '2026-05-28', '2026-06-26', '2026-09-14',
  '2026-10-02', '2026-10-20', '2026-11-10', '2026-11-24', '2026-12-25',
]);

function indiaParts(date: Date) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: '2-digit', day: '2-digit',
    weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const year = get('year');
  const month = get('month');
  const day = get('day');
  return {
    year: Number(year), month: Number(month), day: Number(day),
    dateKey: `${year}-${month}-${day}`,
    weekday: get('weekday'),
    hour: Number(get('hour')), minute: Number(get('minute')), second: Number(get('second')),
    time: `${get('hour')}:${get('minute')}:${get('second')}`,
  };
}

function isWeekend(weekday: string) {
  return weekday === 'Sat' || weekday === 'Sun';
}

function indiaDateTimeIso(dateKey: string, hour: number, minute: number) {
  return `${dateKey}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:30`;
}

function addCalendarDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 86400000);
}

function nextTradingPreOpen(now: Date, todayKey: string, todayMinutes: number, todayWeekday: string) {
  if (!isWeekend(todayWeekday) && !NSE_HOLIDAYS_2026.has(todayKey) && todayMinutes < 540) {
    return { iso: indiaDateTimeIso(todayKey, 9, 0), label: 'Today · 09:00 IST' };
  }
  for (let offset = 1; offset <= 370; offset++) {
    const candidate = addCalendarDays(now, offset);
    const p = indiaParts(candidate);
    if (!isWeekend(p.weekday) && !NSE_HOLIDAYS_2026.has(p.dateKey)) {
      return { iso: indiaDateTimeIso(p.dateKey, 9, 0), label: `${p.weekday} · 09:00 IST` };
    }
  }
  return { iso: null, label: 'Check exchange calendar' };
}

export function getNseMarketClock(now = new Date()): NseMarketClock {
  const p = indiaParts(now);
  const minutes = p.hour * 60 + p.minute;
  const holiday = p.year === 2026 && NSE_HOLIDAYS_2026.has(p.dateKey);
  const weekend = isWeekend(p.weekday);
  let phase: NseMarketPhase = 'closed';
  let label = 'Market closed';
  let detail = 'The next regular session begins with the 09:00 IST pre-open.';
  let isTradingSession = false;
  let progressPct = 0;
  let progressLabel = 'Next regular session';
  let countdownTargetIso: string | null = null;
  let countdownLabel = 'Next pre-open';

  if (holiday) {
    phase = 'holiday';
    label = 'Exchange holiday';
    detail = 'NSE cash-equity trading is closed for the published exchange holiday.';
  } else if (weekend) {
    phase = 'weekend';
    label = 'Weekend · Market closed';
    detail = 'Regular NSE cash-equity trading runs Monday to Friday, excluding exchange holidays.';
  } else if (minutes >= 540 && minutes < 555) {
    phase = 'pre-open';
    label = 'Pre-open session';
    detail = 'Pre-open auction process · regular order entry closes at 09:08; continuous trading starts at 09:15 IST.';
    isTradingSession = true;
    progressPct = ((minutes - 540) * 60 + p.second) / (15 * 60) * 100;
    progressLabel = 'Pre-open window';
    countdownTargetIso = indiaDateTimeIso(p.dateKey, 9, 15);
    countdownLabel = 'Continuous session starts in';
  } else if (minutes >= 555 && minutes < 930) {
    phase = minutes >= 900 ? 'closing-soon' : 'open';
    label = minutes >= 900 ? 'Closing soon' : 'Market open';
    detail = minutes >= 900
      ? 'The continuous equity session closes at 15:30 IST.'
      : 'Continuous trading · NSE cash-equity session';
    isTradingSession = true;
    progressPct = ((minutes - 555) * 60 + p.second) / (375 * 60) * 100;
    progressLabel = 'Continuous session';
    countdownTargetIso = indiaDateTimeIso(p.dateKey, 15, 30);
    countdownLabel = 'Continuous session closes in';
  } else if (minutes >= 930 && minutes < 940) {
    phase = 'post-close';
    label = 'Post-market transition';
    detail = 'The normal continuous session has ended. Closing session begins at 15:40 IST.';
    countdownTargetIso = indiaDateTimeIso(p.dateKey, 15, 40);
    progressPct = 100;
    progressLabel = 'Continuous session complete';
    countdownLabel = 'Closing session starts in';
  } else if (minutes >= 940 && minutes < 960) {
    phase = 'closing-auction';
    label = 'Closing session';
    isTradingSession = true;
    detail = 'NSE closing session · indicative closing price process.';
    countdownTargetIso = indiaDateTimeIso(p.dateKey, 16, 0);
    progressPct = ((minutes - 940) * 60 + p.second) / (20 * 60) * 100;
    progressLabel = 'Closing session';
    countdownLabel = 'Closing session ends in';
  }

  const next = nextTradingPreOpen(now, p.dateKey, minutes, p.weekday);
  if (!isTradingSession && !countdownTargetIso) {
    countdownTargetIso = next.iso;
    countdownLabel = 'Next pre-open in';
  }

  return {
    nowIso: now.toISOString(),
    time: p.time,
    date: p.dateKey,
    phase,
    label,
    detail,
    isTradingSession,
    progressPct: Math.max(0, Math.min(100, progressPct)),
    progressLabel,
    countdownTargetIso,
    countdownLabel,
    nextSessionIso: next.iso,
    nextSessionLabel: next.label,
  };
}
