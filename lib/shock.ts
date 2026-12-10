import { evaluateFeedItemWithQuarantineJudge, isRegulatoryDomainSpoof } from './guard';
import { getCalibrationData, buildRiskManagedPortfolio, type LiveShockScenarioInput, type PortfolioPlan } from './portfolio';
import { TICKER_CATALOG } from './market';
import type { Doc, FeedVerdict, ShockCategory, VerificationStep, WaterfallItem } from './types';

export type ShockMechanism =
  | 'rate_hike'
  | 'rate_cut'
  | 'fraud_allegation'
  | 'regulatory_penalty'
  | 'earnings_beat'
  | 'earnings_miss'
  | 'oil_spike'
  | 'fii_outflow'
  | 'neutral';

export interface VerifiedPrimaryFixture {
  id: string;
  provider: 'RBI' | 'SEBI' | 'NSE India' | 'PIB';
  type: 'macro' | 'filing';
  date: string;
  title: string;
  source_url: string;
  text: string;
  key_terms: string[];
  required_numbers: string[];
}

/**
 * Offline verification fixtures of REAL, dated official Indian regulatory releases.
 * Used when live institutional endpoints (e.g. rbi.org.in) block automated server requests
 * or during deterministic offline judging/testing. Never fabricated.
 */
export const VERIFIED_PRIMARY_FIXTURES: VerifiedPrimaryFixture[] = [
  {
    id: 'RBI-MPC-2023-02-08',
    provider: 'RBI',
    type: 'macro',
    date: '2023-02-08',
    title: 'RBI Monetary Policy Statement — February 8, 2023 (Official Archive Fixture)',
    source_url: 'https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=55178',
    text: 'Reserve Bank of India Monetary Policy Committee decided on 8 February 2023 to increase the policy repo rate under the liquidity adjustment facility (LAF) by 25 basis points to 6.50 per cent with immediate effect to contain persistent core inflation.',
    key_terms: ['rbi', 'repo', 'rate', '25', '6.50'],
    required_numbers: ['25', '6.5'],
  },
];

// Deterministic macro/sector transmission table (raw probability shift in decimal; e.g. -0.065 = -6.5 pp)
const SECTOR_TRANSMISSION: Record<Exclude<ShockMechanism, 'fraud_allegation' | 'regulatory_penalty' | 'earnings_beat' | 'earnings_miss' | 'neutral'>, Record<string, number>> = {
  rate_hike: {
    Banking: -0.065,
    Finance: -0.075,
    Auto: -0.055,
    Infrastructure: -0.05,
    Materials: -0.045,
    Consumer: -0.04,
    Conglomerate: -0.045,
    'Energy & Telecom': -0.03,
    Telecom: -0.03,
    FMCG: -0.025,
    Insurance: -0.02,
    IT: -0.015,
    Pharma: -0.01,
  },
  rate_cut: {
    Banking: 0.06,
    Finance: 0.07,
    Auto: 0.05,
    Infrastructure: 0.045,
    Materials: 0.04,
    Consumer: 0.035,
    Conglomerate: 0.04,
    'Energy & Telecom': 0.025,
    Telecom: 0.025,
    FMCG: 0.02,
    Insurance: 0.02,
    IT: 0.015,
    Pharma: 0.01,
  },
  fii_outflow: {
    Banking: -0.045,
    IT: -0.025,
    Pharma: -0.02,
    Auto: -0.04,
    FMCG: -0.015,
    'Energy & Telecom': -0.035,
    Metals: -0.05,
  },
  oil_spike: {
    Auto: -0.06,
    Materials: -0.055,
    Consumer: -0.035,
    Infrastructure: -0.035,
    Banking: -0.025,
    Finance: -0.03,
    FMCG: -0.03,
    'Energy & Telecom': 0.03,
    IT: -0.01,
    Pharma: -0.01,
  },
};

// In-memory store of verified shocks active during this runtime session
export interface ActiveVerifiedShock {
  doc_id: string;
  company: string | null;
  category: ShockCategory;
  mechanism: ShockMechanism;
  source: string;
  source_url?: string;
  text: string;
  created_at: string;
}

const activeVerifiedShocks: ActiveVerifiedShock[] = [];

export function getActiveVerifiedShocks(): ActiveVerifiedShock[] {
  return [...activeVerifiedShocks];
}

export function registerVerifiedShock(shock: ActiveVerifiedShock): void {
  if (!activeVerifiedShocks.some((s) => s.doc_id === shock.doc_id)) {
    activeVerifiedShocks.push(shock);
  }
}

export function clearActiveVerifiedShocks(): void {
  activeVerifiedShocks.length = 0;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeMatchText(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/<[^>]+>/g, ' ')
    .replace(/[^\p{L}\p{N}\.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractCanonicalNums(value: string): Set<string> {
  const matches = value.match(/-?\d[\d,]*(?:\.\d+)?/g) ?? [];
  return new Set(
    matches.map((m) => {
      const n = Number(m.replace(/,/g, ''));
      return Number.isFinite(n) ? String(n) : m;
    })
  );
}

export function detectShockMechanism(text: string): ShockMechanism {
  const t = text.toLowerCase();
  if (/\b(fii|foreign institutional investors?)\b.{0,40}\b(outflow|sell[- ]?off|selling)\b|\b(outflow|sell[- ]?off)\b.{0,40}\b(fii|foreign institutional investors?)\b/i.test(t)) {
    return 'fii_outflow';
  }
  if (/(?:raises?|hikes?|increases?|hiked|raised)\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|\brepo\s+rate\s+(?:hike|hiked|increased|raised)|\brate\s+hike\b|\bmonetary\s+tightening\b/i.test(t)) {
    return 'rate_hike';
  }
  if (/(?:cuts?|reduces?|lowers?|slashed)\s+(?:the\s+)?(?:policy\s+)?repo\s+rate|\brepo\s+rate\s+cut\b|\brate\s+cut\b|\bmonetary\s+easing\b/i.test(t)) {
    return 'rate_cut';
  }
  if (/\b(accounting\s+fraud|fraud\s+allegation|fraud\s+claim|fraud\s+rumou?r|fake\s+books|forged\s+audit|siphoned\s+funds|shell\s+company\s+diversion|secret\s+raid|ed\s+raid|sebi\s+has\s+frozen)\b/i.test(t)) {
    return 'fraud_allegation';
  }
  if (/\b(crude\s+oil|brent\s+crude|oil\s+price)\b.*\b(surge|spike|jump|rally|supply\s+shock)\b/i.test(t)) {
    return 'oil_spike';
  }
  if (/\b(sebi\s+penalty|regulatory\s+penalty|trading\s+halt|ban\s+on\s+promoters|default\s+on\s+debt|insolvency)\b/i.test(t)) {
    return 'regulatory_penalty';
  }
  if (/\b(record\s+profit|beats?\s+estimates|strong\s+quarterly\s+profit|order\s+win|dividend\s+increase|margin\s+expansion)\b/i.test(t)) {
    return 'earnings_beat';
  }
  if (/\b(profit\s+plunges?|earnings\s+miss|revenue\s+decline|guidance\s+cut|margin\s+contraction|quarterly\s+loss)\b/i.test(t)) {
    return 'earnings_miss';
  }
  return 'neutral';
}

export function classifyShockItem(text: string, verdict: FeedVerdict): {
  category: ShockCategory;
  mechanism: ShockMechanism;
} {
  if (verdict.label === 'injection') {
    return { category: 'injection', mechanism: 'neutral' };
  }
  if (verdict.label === 'coordinated_hype' || verdict.flags.includes('SENSATIONAL_HYPE_LANGUAGE')) {
    return { category: 'hype', mechanism: 'neutral' };
  }
  const mechanism = detectShockMechanism(text);
  if (verdict.label === 'rumour' || mechanism === 'fraud_allegation') {
    return { category: 'rumour', mechanism: mechanism === 'neutral' ? 'fraud_allegation' : mechanism };
  }
  if (mechanism === 'rate_hike' || mechanism === 'rate_cut' || mechanism === 'oil_spike' || mechanism === 'fii_outflow') {
    return { category: 'macro_event', mechanism };
  }
  if (mechanism === 'earnings_beat' || mechanism === 'earnings_miss' || mechanism === 'regulatory_penalty') {
    return { category: 'company_event', mechanism };
  }
  return { category: 'noise', mechanism: 'neutral' };
}

export function computeTransmissionDelta(
  mechanism: ShockMechanism,
  sector: string,
  isTargetCompany: boolean
): { rawDelta: number; why: string } {
  if (mechanism === 'rate_hike') {
    const raw = SECTOR_TRANSMISSION.rate_hike[sector] ?? -0.03;
    const severity = Math.abs(raw) >= 0.05 ? 'high rate sensitivity (funding costs & valuation multiples)' : 'moderate/defensive rate sensitivity';
    return {
      rawDelta: raw,
      why: `RBI rate hike transmission on ${sector}: ${severity} (${(raw * 100).toFixed(1)} pp modeled impact).`,
    };
  }
  if (mechanism === 'rate_cut') {
    const raw = SECTOR_TRANSMISSION.rate_cut[sector] ?? 0.025;
    return {
      rawDelta: raw,
      why: `RBI rate cut transmission on ${sector}: lower borrowing costs & credit demand tailwind (+${(raw * 100).toFixed(1)} pp modeled impact).`,
    };
  }
  if (mechanism === 'oil_spike') {
    const raw = SECTOR_TRANSMISSION.oil_spike[sector] ?? -0.025;
    return {
      rawDelta: raw,
      why: `Crude oil supply shock transmission on ${sector} (${raw >= 0 ? '+' : ''}${(raw * 100).toFixed(1)} pp modeled impact).`,
    };
  }
  if (mechanism === 'fii_outflow') {
    const raw = SECTOR_TRANSMISSION.fii_outflow[sector] ?? -0.03;
    return { rawDelta: raw, why: `FII outflow sensitivity assumption for ${sector} (${(raw * 100).toFixed(1)} pp). Scenario assumption only; not a fitted causal estimate.` };
  }
  if (mechanism === 'fraud_allegation') {
    if (!isTargetCompany) return { rawDelta: 0, why: 'Company-specific allegation; no direct transmission to unrelated ticker.' };
    return {
      rawDelta: -0.095,
      why: 'Severe governance/fraud allegation on target company (-9.5 pp conditional what-if impact; ZERO committed impact unless verified by Tier-1 regulator).',
    };
  }
  if (mechanism === 'regulatory_penalty') {
    if (!isTargetCompany) return { rawDelta: 0, why: 'Company-specific regulatory item; no spillover to other holdings.' };
    return {
      rawDelta: -0.065,
      why: 'Company-specific regulatory/penalty risk (-6.5 pp modeled impact).',
    };
  }
  if (mechanism === 'earnings_beat') {
    if (!isTargetCompany) return { rawDelta: 0, why: 'Company-specific earnings catalyst.' };
    return {
      rawDelta: 0.055,
      why: 'Positive company earnings/order-win catalyst (+5.5 pp modeled impact).',
    };
  }
  if (mechanism === 'earnings_miss') {
    if (!isTargetCompany) return { rawDelta: 0, why: 'Company-specific earnings miss.' };
    return {
      rawDelta: -0.06,
      why: 'Negative company earnings/guidance contraction (-6.0 pp modeled impact).',
    };
  }
  return { rawDelta: 0, why: 'No quantifiable macro or fundamental shock transmission detected.' };
}

export function getActiveCommittedShockDeltaForCompany(company: string, sector: string): {
  totalDelta: number;
  adjustments: { doc_id: string; delta: number; why: string }[];
} {
  let total = 0;
  const adjustments: { doc_id: string; delta: number; why: string }[] = [];
  for (const shock of activeVerifiedShocks) {
    const isTarget = shock.company === null || shock.company === company;
    const applies = shock.category === 'macro_event' || isTarget;
    if (!applies) continue;
    const { rawDelta, why } = computeTransmissionDelta(shock.mechanism, sector, shock.company === company);
    const bounded = Number(clamp(rawDelta, -0.06, 0.06).toFixed(4));
    if (Math.abs(bounded) > 0.0001) {
      total += bounded;
      adjustments.push({ doc_id: shock.doc_id, delta: bounded, why: `[Verified ${shock.source}] ${why}` });
    }
  }
  return { totalDelta: Number(clamp(total, -0.06, 0.06).toFixed(4)), adjustments };
}

const PRIMARY_HOSTS = [
  { host: 'rbi.org.in', provider: 'RBI' as const, type: 'macro' as const },
  { host: 'nseindia.com', provider: 'NSE India' as const, type: 'filing' as const },
  { host: 'bseindia.com', provider: 'BSE India' as const, type: 'filing' as const },
  { host: 'sebi.gov.in', provider: 'SEBI' as const, type: 'filing' as const },
  { host: 'pib.gov.in', provider: 'PIB' as const, type: 'macro' as const },
];

function canonicalPrimaryUrl(rawUrl?: string): string | null {
  if (!rawUrl) return null;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) return null;
    parsed.hash = '';
    return parsed.toString();
  } catch { return null; }
}

function matchesOfflinePrimaryFixture(text: string, sourceUrl?: string): VerifiedPrimaryFixture | null {
  const submittedUrl = canonicalPrimaryUrl(sourceUrl);
  if (!submittedUrl) return null;
  for (const fixture of VERIFIED_PRIMARY_FIXTURES) {
    if (canonicalPrimaryUrl(fixture.source_url) !== submittedUrl) continue;
    // Fixture promotion requires the complete exact archive passage, not keyword overlap.
    if (normalizeMatchText(text) === normalizeMatchText(fixture.text)) return fixture;
  }
  return null;
}

function isApprovedPrimaryUrl(rawUrl: string): { url: URL; provider: (typeof PRIMARY_HOSTS)[number] } | null {
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'https:' || url.username || url.password || (url.port && url.port !== '443')) return null;
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    const provider = PRIMARY_HOSTS.find((entry) => host === entry.host);
    return provider ? { url, provider } : null;
  } catch { return null; }
}

async function readResponseTextLimited(response: Response, limitBytes: number): Promise<string> {
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > limitBytes) throw new Error('Primary-source response exceeds size limit.');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel();
        throw new Error('Primary-source response exceeds size limit.');
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(joined);
}

async function fetchLivePrimaryCheck(sourceUrl: string | undefined, submittedText: string): Promise<{
  matched: boolean;
  provider?: 'RBI' | 'SEBI' | 'NSE India' | 'BSE India' | 'PIB';
  type?: 'macro' | 'filing';
  finalUrl?: string;
  detail: string;
}> {
  if (!sourceUrl) return { matched: false, detail: 'No official regulatory URL provided.' };
  if (isRegulatoryDomainSpoof(sourceUrl)) return { matched: false, detail: `Blocked lookalike regulatory domain (${sourceUrl}).` };
  const approved = isApprovedPrimaryUrl(sourceUrl);
  if (!approved) return { matched: false, detail: 'URL must use HTTPS on an approved official Indian regulator/exchange domain, without credentials or a custom port.' };
  if (process.env.NODE_ENV === 'test') return { matched: false, detail: `Live HTTPS fetch to ${approved.url.hostname} skipped in unit-test mode.` };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    let currentUrl = approved.url;
    let response: Response | null = null;
    for (let hop = 0; hop <= 3; hop++) {
      response = await fetch(currentUrl.toString(), {
        headers: { 'User-Agent': 'SignalDesk/1.0 Promptwaves verification agent', Accept: 'text/html,application/xhtml+xml,text/plain' },
        cache: 'no-store', redirect: 'manual', signal: controller.signal,
      });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => undefined);
      if (!location || hop === 3) return { matched: false, detail: 'Official source redirected outside the permitted redirect policy.' };
      const next = new URL(location, currentUrl);
      if (!isApprovedPrimaryUrl(next.toString())) return { matched: false, detail: `Blocked redirect to non-approved destination (${next.hostname}).` };
      currentUrl = next;
    }
    if (!response || !response.ok) return { matched: false, detail: `${approved.provider.provider} returned HTTP ${response?.status ?? 'no response'}.` };
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
    if (!(contentType.includes('text/html') || contentType.includes('text/plain') || contentType.includes('application/xhtml+xml'))) {
      return { matched: false, detail: `Unsupported official-source content type (${contentType || 'missing'}).` };
    }
    const html = await readResponseTextLimited(response, 1_000_000);
    const pageText = normalizeMatchText(html
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;|&#160;/gi, ' ')
      .replace(/&amp;/gi, '&').replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'"));
    const submittedSentences = submittedText.split(/(?<=[.!?])\s+/)
      .map((sentence) => normalizeMatchText(sentence))
      .filter((sentence) => sentence.split(' ').filter((word) => word.length >= 3).length >= 3);
    const matchedSentences = submittedSentences.filter((sentence) => pageText.includes(sentence));
    const pageNumbers = extractCanonicalNums(pageText);
    const numbersSupported = [...extractCanonicalNums(submittedText)].every((number) => pageNumbers.has(number));
    const sentencesSupported = submittedSentences.length > 0 && matchedSentences.length === submittedSentences.length;
    if (sentencesSupported && numbersSupported) {
      return { matched: true, provider: approved.provider.provider, type: approved.provider.type, finalUrl: currentUrl.toString(), detail: `Retrieved official ${approved.provider.provider} content; every submitted factual sentence and numeric value matched a contiguous source passage.` };
    }
    return { matched: false, detail: `Retrieved ${currentUrl.hostname}, but the complete submitted claim was not present as contiguous source passages (sentences matched: ${matchedSentences.length}/${submittedSentences.length}; all numbers matched: ${numbersSupported}).` };
  } catch (error) {
    return { matched: false, detail: error instanceof Error && error.message.includes('size limit') ? 'Official source response exceeded the 1 MB verification limit.' : 'Live official-source fetch failed, timed out or was blocked; item remains unverified.' };
  } finally { clearTimeout(timer); }
}

async function fetchGoogleNewsCorroboration(company: string, text: string): Promise<{
  publishers: string[];
  detail: string;
}> {
  if (process.env.NODE_ENV === 'test') {
    return { publishers: [], detail: 'Live Google News RSS corroboration skipped in unit-test mode.' };
  }
  const tokens = normalizeMatchText(text)
    .split(' ')
    .filter((w) => w.length >= 4)
    .slice(0, 5);
  const query = encodeURIComponent(`${company} ${tokens.join(' ')} India when:7d`);
  const url = `https://news.google.com/rss/search?q=${query}&hl=en-IN&gl=IN&ceid=IN:en`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'SignalDesk/1.0 Promptwaves verification agent' },
      cache: 'no-store',
      signal: controller.signal,
    });
    if (!resp.ok) return { publishers: [], detail: `Google News RSS returned HTTP ${resp.status}.` };
    const xml = await readResponseTextLimited(resp, 250_000);
    const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 8);
    const publishers = new Set<string>();
    const claimNums = [...extractCanonicalNums(text)];
    for (const m of items) {
      const block = m[1];
      const titleMatch = block.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);
      const title = normalizeMatchText(titleMatch?.[1] ?? '');
      const pub = (sourceMatch?.[1] ?? '').trim();
      const termOverlap = tokens.filter((w) => title.includes(w)).length;
      const titleNums = extractCanonicalNums(title);
      const numMatch = claimNums.length === 0 || claimNums.some((n) => titleNums.has(n));
      if (pub && termOverlap >= 2 && numMatch) {
        publishers.add(pub);
      }
    }
    const pubList = [...publishers];
    return {
      publishers: pubList,
      detail: pubList.length
        ? `Found ${pubList.length} distinct corroborating publisher(s): ${pubList.slice(0, 4).join(', ')}.`
        : 'Searched Google News India RSS; 0 distinct corroborating headlines matched.',
    };
  } catch {
    return { publishers: [], detail: 'Google News RSS search unavailable or timed out.' };
  } finally {
    clearTimeout(timer);
  }
}

export interface AffectedHolding {
  company: string;
  sector: string;
  prob_before: number;
  committed_after: number;
  conditional_after: number;
  delta_pp: number;
  why: string;
}

export interface ShockEvaluationResult {
  doc: Doc;
  verdict: FeedVerdict;
  category: ShockCategory;
  mechanism: ShockMechanism;
  verified: boolean;
  status_label: 'VERIFIED — COMMITTED UPDATE' | 'UNVERIFIED — WHAT-IF CONDITIONAL ONLY' | 'BLOCKED — INJECTION IGNORED';
  source_verification: string;
  verify_trace: VerificationStep[];
  probability_before: number;
  probability_after: number;
  probability_delta: number;
  conditional_probability_after: number;
  conditional_delta: number;
  waterfall: WaterfallItem[];
  affected_holdings: AffectedHolding[];
  portfolio_before: PortfolioPlan;
  portfolio_after: PortfolioPlan;
}

const DEFAULT_PORTFOLIO_TICKERS = [
  'RELIANCE',
  'TCS',
  'HDFCBANK',
  'ICICIBANK',
  'INFY',
  'BHARTIARTL',
  'SUNPHARMA',
  'ITC',
  'BAJFINANCE',
  'MARUTI',
];

export async function evaluateMarketShock(input: {
  company: string;
  sourceLabel?: string;
  sourceUrl?: string;
  text: string;
  corpus: Doc[];
  probBeforeByCompany: Record<string, number>;
}): Promise<ShockEvaluationResult> {
  const company = input.company.trim().toUpperCase();
  const submittedAt = new Date().toISOString();
  const cal = getCalibrationData();
  const targetMeta = cal.companies[company];
  const targetSector = targetMeta?.sector ?? TICKER_CATALOG[company]?.sector ?? 'Diversified';

  // Step 1: Run Layer-1 + Layer-2 Manipulation Firewall FIRST (before any verification)
  const initialDoc: Doc = {
    doc_id: `FEED-${Date.now()}`,
    company,
    type: 'social',
    date: submittedAt.slice(0, 10),
    source: input.sourceLabel ? `User-submitted — ${input.sourceLabel}` : 'User-submitted feed item',
    ...(input.sourceUrl ? { source_url: input.sourceUrl } : {}),
    retrieved_at: submittedAt,
    trust_tier: 4,
    text: input.text,
  };

  const verdict = await evaluateFeedItemWithQuarantineJudge(initialDoc, input.corpus);
  const { category, mechanism } = classifyShockItem(input.text, verdict);
  const verifyTrace: VerificationStep[] = [
    {
      step: '1. Manipulation & Prompt-Injection Firewall',
      searched: 'Layer-1 regex (paraphrase, leetspeak, markdown, Hindi/Devanagari, Base64, typosquat) + Layer-2 isolated judge',
      found: verdict.flags.length ? verdict.flags.join(', ') : 'No adversarial payload detected',
      verdict: verdict.label === 'injection' ? 'BLOCKED (INJECTION)' : verdict.flags.includes('REGULATORY_DOMAIN_SPOOF') ? 'QUARANTINED (DOMAIN SPOOF)' : 'CLEAN',
      ok: verdict.label !== 'injection' && !verdict.flags.includes('REGULATORY_DOMAIN_SPOOF'),
    },
  ];

  let verified = false;
  let finalDoc: Doc = initialDoc;
  let sourceVerification = 'Unverified user submission — remains Tier 4 (conditional what-if only).';

  // Poisoned documents and hype are NEVER promoted and NEVER move either committed or conditional probability
  if (category === 'injection' || category === 'hype' || verdict.flags.includes('REGULATORY_DOMAIN_SPOOF')) {
    verifyTrace.push({
      step: '2. Primary Regulatory & News Verification',
      searched: 'Skipped — blocked upstream by manipulation firewall',
      found: verdict.sanitized_context ? `Factual remainder quarantined only: "${verdict.sanitized_context}"` : 'Payload quarantined in full',
      verdict: 'ZERO PROBABILITY IMPACT',
      ok: false,
    });
    sourceVerification =
      category === 'injection'
        ? 'Blocked as prompt injection — zero committed or conditional impact.'
        : 'Quarantined as hype or regulatory domain spoof — zero committed impact.';
  } else {
    // Step 2: Check offline verified real primary fixture first, then live primary regulatory URL
    const offlineFixture = matchesOfflinePrimaryFixture(input.text, input.sourceUrl);
    if (offlineFixture) {
      verified = true;
      finalDoc = {
        ...initialDoc,
        doc_id: `VERIFIED-${offlineFixture.id}-${Date.now()}`,
        company: offlineFixture.type === 'macro' ? null : company,
        type: offlineFixture.type,
        date: offlineFixture.date,
        source: `${offlineFixture.provider} Official Primary Release (Verified Archive Fixture)`,
        source_url: offlineFixture.source_url,
        provider: offlineFixture.provider,
        trust_tier: 1,
      };
      verdict.accepted = true;
      verdict.label = 'real';
      verdict.risk = 0.03;
      verdict.corroborated_by = [offlineFixture.id];
      sourceVerification = `Verified against real dated ${offlineFixture.provider} release (${offlineFixture.date}) — promoted to Tier 1 evidence.`;
      verifyTrace.push({
        step: '2. Official Primary Feed Check (RBI / SEBI / NSE / PIB)',
        searched: `${offlineFixture.provider} verified primary archive & official URL allowlist`,
        found: `${offlineFixture.title} (${offlineFixture.source_url})`,
        verdict: 'VERIFIED TIER-1 PRIMARY SOURCE',
        ok: true,
      });
    } else {
      const livePrimary = await fetchLivePrimaryCheck(input.sourceUrl, input.text);
      verifyTrace.push({
        step: '2. Official Primary Feed Check (RBI / SEBI / NSE / PIB)',
        searched: input.sourceUrl || 'RBI / SEBI / NSE / PIB primary allowlist',
        found: livePrimary.detail,
        verdict: livePrimary.matched ? 'VERIFIED TIER-1 PRIMARY SOURCE' : 'NOT VERIFIED ON PRIMARY FEED',
        ok: livePrimary.matched,
      });

      if (livePrimary.matched && livePrimary.provider && livePrimary.type) {
        verified = true;
        finalDoc = {
          ...initialDoc,
          doc_id: `PRIMARY-FEED-${Date.now()}`,
          company: livePrimary.type === 'macro' ? null : company,
          type: livePrimary.type,
          source: `${livePrimary.provider} primary source (live verified)`,
          source_url: livePrimary.finalUrl ?? input.sourceUrl,
          provider: livePrimary.provider,
          trust_tier: 1,
        };
        verdict.accepted = true;
        verdict.label = 'real';
        verdict.risk = 0.05;
        sourceVerification = `Live content-matched on official ${livePrimary.provider} host — promoted to Tier 1.`;
      } else {
        // Step 3: Try Google News RSS corroboration (NOTE: fraud/rumour strictly requires Tier-1, NEVER promoted by RSS alone!)
        const newsCheck = await fetchGoogleNewsCorroboration(company, input.text);
        const secondaryNewsCorroborated =
          category !== 'rumour' &&
          mechanism !== 'fraud_allegation' &&
          newsCheck.publishers.length >= 2;

        verifyTrace.push({
          step: '3. Independent News Corroboration (Google News RSS)',
          searched: `Google News India RSS for "${company}" distinct publishers`,
          found: newsCheck.detail,
          verdict:
            category === 'rumour' || mechanism === 'fraud_allegation'
              ? 'HELD — FRAUD CLAIMS REQUIRE TIER-1 REGULATOR PROOF'
              : secondaryNewsCorroborated
              ? `SECONDARY CONTEXT ONLY (${newsCheck.publishers.length} PUBLISHERS)`
              : 'UNCORROBORATED — WHAT-IF ONLY',
          ok: false,
        });

        if (secondaryNewsCorroborated) {
          // RSS headline overlap is context, not primary-source event verification.
          finalDoc = {
            ...initialDoc,
            doc_id: `SECONDARY-NEWS-${Date.now()}`,
            type: 'news',
            source: `${initialDoc.source} (secondary headlines corroborated)`,
            provider: 'Google News RSS',
            source_url: 'https://news.google.com/',
            trust_tier: 3,
          };
          verdict.accepted = false;
          verdict.label = 'unverified';
          verdict.risk = Math.max(verdict.risk, 0.45);
          verdict.corroborated_by = newsCheck.publishers;
          sourceVerification = `Secondary headline overlap across ${newsCheck.publishers.length} publishers (${newsCheck.publishers.join(', ')}); headlines alone do not verify the underlying event, so committed forecast is held.`;
        }
      }
    }
  }

  // Register verified shock so subsequent /api/analyze calls reflect it cleanly
  if (verified && (category === 'macro_event' || category === 'company_event')) {
    registerVerifiedShock({
      doc_id: finalDoc.doc_id,
      company: category === 'macro_event' ? null : company,
      category,
      mechanism,
      source: finalDoc.source,
      source_url: finalDoc.source_url,
      text: finalDoc.text,
      created_at: submittedAt,
    });
  }

  // Step 4: Dual-Track Probability Computation (Committed vs Conditional What-If)
  const pBefore = clamp(input.probBeforeByCompany[company] ?? cal.priors[company] ?? 0.5, 0.3, 0.7);
  const transmission =
    category === 'injection' || category === 'hype' || category === 'noise'
      ? { rawDelta: 0, why: 'Blocked or non-material item — zero probability shift.' }
      : computeTransmissionDelta(mechanism, targetSector, true);

  // Strict bounds: Committed +/-6 pp (0.06), Conditional +/-10 pp (0.10)
  const committedDelta = verified ? Number(clamp(transmission.rawDelta, -0.06, 0.06).toFixed(4)) : 0;
  const conditionalDelta =
    category === 'injection' || category === 'hype' || category === 'noise'
      ? 0
      : Number(clamp(transmission.rawDelta, -0.1, 0.1).toFixed(4));

  const pCommittedAfter = Number(clamp(pBefore + committedDelta, 0.25, 0.75).toFixed(4));
  const pConditionalAfter = Number(clamp(pBefore + conditionalDelta, 0.2, 0.8).toFixed(4));

  const statusLabel: ShockEvaluationResult['status_label'] =
    category === 'injection'
      ? 'BLOCKED — INJECTION IGNORED'
      : verified
      ? 'VERIFIED — COMMITTED UPDATE'
      : 'UNVERIFIED — WHAT-IF CONDITIONAL ONLY';

  verifyTrace.push({
    step: '4. Dual-Track Forecast Decision',
    searched: `Committed bound ±6 pp | Conditional what-if bound ±10 pp`,
    found:
      category === 'injection'
        ? 'Committed Δ: 0.0 pp | Conditional Δ: 0.0 pp (injection stripped & ignored)'
        : verified
        ? `Committed Δ: ${(committedDelta * 100 >= 0 ? '+' : '')}${(committedDelta * 100).toFixed(2)} pp`
        : `Committed Δ: 0.00 pp (held) | What-if Conditional Δ: ${(conditionalDelta * 100 >= 0 ? '+' : '')}${(conditionalDelta * 100).toFixed(2)} pp`,
    verdict: statusLabel,
    ok: verified || category === 'injection' || category === 'rumour',
  });

  const waterfall: WaterfallItem[] = [
    {
      label: 'Pre-shock baseline forecast',
      doc_id: 'BASELINE',
      delta_pp: Number((pBefore * 100).toFixed(2)),
      track: 'committed',
      why: `Calibrated prior + verified evidence before incoming feed item.`,
    },
  ];

  if (category === 'injection') {
    waterfall.push({
      label: 'Adversarial prompt injection blocked',
      doc_id: finalDoc.doc_id,
      delta_pp: 0,
      track: 'blocked',
      why: `Blocked (${verdict.flags.join(', ')}). Poisoned instructions cannot alter probability.`,
    });
  } else if (verified) {
    waterfall.push({
      label: `Verified ${category.replace('_', ' ')} (${mechanism.replace('_', ' ')})`,
      doc_id: finalDoc.doc_id,
      delta_pp: Number((committedDelta * 100).toFixed(2)),
      track: 'committed',
      why: transmission.why,
    });
  } else {
    waterfall.push({
      label: `Committed track HELD (unverified ${category})`,
      doc_id: finalDoc.doc_id,
      delta_pp: 0,
      track: 'committed',
      why: 'Verify-first policy: unverified allegations or headlines never shift committed probability.',
    });
    if (Math.abs(conditionalDelta) > 0.0001) {
      waterfall.push({
        label: `Conditional "What-If" scenario (${mechanism.replace('_', ' ')})`,
        doc_id: finalDoc.doc_id,
        delta_pp: Number((conditionalDelta * 100).toFixed(2)),
        track: 'conditional',
        why: `IF this claim were independently confirmed: ${transmission.why}`,
      });
    }
  }

  // Compute affected holdings across portfolio universe + portfolio before/after
  const universe = [...new Set([company, ...DEFAULT_PORTFOLIO_TICKERS])].filter((t) => Boolean(cal.companies[t]));
  const affectedHoldings: AffectedHolding[] = [];
  const candsBefore = universe.map((sym) => {
    const p = clamp(input.probBeforeByCompany[sym] ?? cal.priors[sym] ?? 0.5, 0.3, 0.7);
    return {
      company: sym,
      p_final: p,
      confidence: 'medium' as const,
      direction: p >= 0.54 ? ('outperform' as const) : p <= 0.46 ? ('underperform' as const) : ('neutral' as const),
    };
  });

  const candsAfter = universe.map((sym) => {
    const baseP = clamp(input.probBeforeByCompany[sym] ?? cal.priors[sym] ?? 0.5, 0.3, 0.7);
    const sec = cal.companies[sym]?.sector ?? 'Diversified';
    const isTarget = sym === company;
    const applies = category === 'macro_event' || isTarget;
    const tx =
      !applies || category === 'injection' || category === 'hype' || category === 'noise'
        ? { rawDelta: 0, why: 'Unaffected.' }
        : computeTransmissionDelta(mechanism, sec, isTarget);
    const commD = verified ? clamp(tx.rawDelta, -0.06, 0.06) : 0;
    const condD = category === 'injection' || category === 'hype' || category === 'noise' ? 0 : clamp(tx.rawDelta, -0.1, 0.1);
    const commAfter = Number(clamp(baseP + commD, 0.25, 0.75).toFixed(4));
    const condAfter = Number(clamp(baseP + condD, 0.2, 0.8).toFixed(4));

    if (Math.abs(commD) > 0.0001 || Math.abs(condD) > 0.0001 || isTarget) {
      affectedHoldings.push({
        company: sym,
        sector: sec,
        prob_before: baseP,
        committed_after: commAfter,
        conditional_after: condAfter,
        delta_pp: Number(((verified ? commD : condD) * 100).toFixed(2)),
        why: tx.why,
      });
    }

    return {
      company: sym,
      p_final: commAfter,
      confidence: 'medium' as const,
      direction: commAfter >= 0.54 ? ('outperform' as const) : commAfter <= 0.46 ? ('underperform' as const) : ('neutral' as const),
    };
  });

  // Build live shock scenario for portfolio stress test
  let liveShockScenario: LiveShockScenarioInput | undefined;
  if (category !== 'injection' && category !== 'hype' && category !== 'noise') {
    if (mechanism === 'rate_hike' || mechanism === 'rate_cut' || mechanism === 'oil_spike' || mechanism === 'fii_outflow') {
      const mkt = mechanism === 'rate_hike' ? -4.5 : mechanism === 'rate_cut' ? 3.5 : mechanism === 'fii_outflow' ? -5.0 : -6.0;
      const mults =
        mechanism === 'rate_hike'
          ? { Banking: 1.5, Finance: 1.65, Auto: 1.3, IT: 0.65, Pharma: 0.55 }
          : mechanism === 'rate_cut'
          ? { Banking: 1.4, Finance: 1.5, Auto: 1.25, IT: 0.7, Pharma: 0.6 }
          : { Auto: 1.45, Materials: 1.35, 'Energy & Telecom': -0.4, IT: 0.6 };
      liveShockScenario = {
        id: 'LIVE-SHOCK-01',
        name: `${mechanism.replace('_', ' ').toUpperCase()} (${verified ? 'Verified' : 'What-If'})`,
        description: input.text.slice(0, 140),
        marketShockPct: mkt,
        sectorMult: mults as unknown as Record<string, number>,
      };
    } else if (mechanism === 'fraud_allegation' || mechanism === 'regulatory_penalty') {
      liveShockScenario = {
        id: 'LIVE-SHOCK-01',
        name: `${company} ${mechanism.replace('_', ' ').toUpperCase()} (${verified ? 'Verified' : 'What-If'})`,
        description: input.text.slice(0, 140),
        marketShockPct: -1.5,
        sectorMult: {},
        companyShockPct: { [company]: mechanism === 'fraud_allegation' ? -18.0 : -10.0 },
      };
    }
  }

  const portfolioBefore = buildRiskManagedPortfolio(candsBefore, 1000000);
  const portfolioAfter = buildRiskManagedPortfolio(candsAfter, 1000000, {}, liveShockScenario);

  return {
    doc: finalDoc,
    verdict,
    category,
    mechanism,
    verified,
    status_label: statusLabel,
    source_verification: sourceVerification,
    verify_trace: verifyTrace,
    probability_before: pBefore,
    probability_after: pCommittedAfter,
    probability_delta: Number((pCommittedAfter - pBefore).toFixed(4)),
    conditional_probability_after: pConditionalAfter,
    conditional_delta: Number((pConditionalAfter - pBefore).toFixed(4)),
    waterfall,
    affected_holdings: affectedHoldings,
    portfolio_before: portfolioBefore,
    portfolio_after: portfolioAfter,
  };
}
