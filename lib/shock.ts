import type { Doc } from './types';
import { classifySourceUrl } from './source-ingestion';
import { evaluateFeedItem } from './guard';
import { extractMentionedEntities } from './financial-quantities';

export interface VerifiedMacroShockAdjustment {
  doc_id: string;
  delta: number;
  event: 'rbi_repo_hike' | 'rbi_repo_cut';
  sector: string;
  published_date: string;
  bps: number;
  explanation: string;
  methodology: 'illustrative_sector_sensitivity_not_empirically_estimated';
}

export interface VerifiedRegulatoryShockEvent {
  doc_id: string;
  company: string;
  event: 'verified_regulatory_fraud_action';
  publisher: string;
  source_url: string;
  published_date: string;
  explanation: string;
}

const SECTOR_SENSITIVITY: Record<string, number> = {
  Banking: 0.005,
  Finance: 0.006,
  Auto: 0.004,
  'Real Estate': 0.006,
  Consumer: 0.003,
  FMCG: 0.002,
};

const BLOCKED_TRUST_STATES = new Set(['UNTRUSTED', 'QUARANTINED', 'REJECTED', 'EXPIRED']);

const REPO_CONTEXT_RE = /\b(repo rate|policy repo rate|policy rate)\b/i;
const HIKE_ACTION_RE = /\b(raised|raises|increased|increases|hiked|hikes|increase of|hike of)\b/i;
const CUT_ACTION_RE = /\b(cut|cuts|reduced|reduces|lowered|lowers|reduction of|slashed|slashes)\b/i;
const UNCHANGED_RE = /\b(unchanged|status quo|no change|kept\b[^.;]{0,30}\b(at|unchanged)|held\b[^.;]{0,30}\b(at|steady|unchanged)|maintained\b[^.;]{0,30}\b(at|unchanged))\b/i;
const NEGATED_RATE_ACTION_RE = /\b(not|no|never|neither|nor|didn't|doesn't|don't|did not|does not|do not|has not|have not|will not|won't|refrained from|declined to|refused to|ruled out|denied|denies|dismissed|dismisses|false|unfounded|rumour|rumor|speculation)\b[^.;]{0,55}\b(rais\w*|increas\w*|hik\w*|cut\w*|reduc\w*|lower\w*|slash\w*)\b/i;
const CONDITIONAL_RATE_RE = /\b(if the rbi|if the mpc|could raise|could cut|may raise|may cut|might raise|might cut|analysts expect|market expects|rumoured to|rumored to)\b/i;

const FRAUD_ACTION_RE = /\b(fraud|accounting fraud|misappropriation|embezzlement|siphoning|financial irregularities|enforcement order|show[- ]cause notice|debarred|penalty imposed|forensic audit ordered|adjudication order)\b/i;
const NEGATED_FRAUD_RE = /\b(no fraud|not guilty|cleared of|exonerated|dismissed|closed without action|no irregularities|no evidence of fraud|denied|denies|baseless|unfounded|fake|false)\b[^.;]{0,55}\b(fraud|allegation|irregularities|probe|enforcement|wrongdoing|misappropriation)\b|\b(fraud|allegation|irregularities|probe|wrongdoing)\b[^.;]{0,40}\b(dismissed|unfounded|baseless|cleared|false|denied|closed without)\b/i;

const REGULATOR_EXCHANGE_HOSTS = new Set([
  'sebi.gov.in', 'www.sebi.gov.in',
  'nseindia.com', 'www.nseindia.com', 'nsearchives.nseindia.com',
  'bseindia.com', 'www.bseindia.com',
  'rbi.org.in', 'www.rbi.org.in',
  'mca.gov.in', 'www.mca.gov.in',
  'nclt.gov.in', 'www.nclt.gov.in',
]);

function clamp(value: number, lower: number, upper: number): number {
  return Math.max(lower, Math.min(upper, value));
}

function splitSentences(text: string): string[] {
  return text
    .normalize('NFKC')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

type RepoSignal = 'hike' | 'cut' | 'unchanged' | 'ambiguous' | 'none';

function classifyRbiPolicySignal(text: string): { signal: RepoSignal; bps: number | null } {
  const sentences = splitSentences(text);
  let sawHike = false;
  let sawCut = false;
  let sawUnchanged = false;
  let extractedBps: number | null = null;

  for (const sentence of sentences) {
    if (!REPO_CONTEXT_RE.test(sentence)) continue;

    // Negated or conditional/speculative statements must not trigger a directional shock.
    if (NEGATED_RATE_ACTION_RE.test(sentence) || CONDITIONAL_RATE_RE.test(sentence)) {
      if (UNCHANGED_RE.test(sentence)) sawUnchanged = true;
      continue;
    }

    if (UNCHANGED_RE.test(sentence)) {
      sawUnchanged = true;
      continue;
    }

    const hike = HIKE_ACTION_RE.test(sentence);
    const cut = CUT_ACTION_RE.test(sentence);
    if (hike && cut) return { signal: 'ambiguous', bps: null };

    if (hike || cut) {
      if (hike) sawHike = true;
      if (cut) sawCut = true;
      const bpsMatch = sentence.match(/\b(\d{1,3})\s*(?:bps?|basis\s+points?)\b/i);
      if (bpsMatch && extractedBps === null) {
        const parsedBps = Number(bpsMatch[1]);
        if (Number.isFinite(parsedBps) && parsedBps > 0 && parsedBps <= 200) {
          extractedBps = parsedBps;
        }
      }
    }
  }

  // Conflicting signals within the same document -> abstain
  if ((sawHike && sawCut) || (sawUnchanged && (sawHike || sawCut))) {
    return { signal: 'ambiguous', bps: null };
  }
  if (sawHike) return { signal: 'hike', bps: extractedBps ?? 25 };
  if (sawCut) return { signal: 'cut', bps: extractedBps ?? 25 };
  if (sawUnchanged) return { signal: 'unchanged', bps: null };
  return { signal: 'none', bps: null };
}

/**
 * Detects a recent RBI policy repo-rate event only from a Tier-1 official RBI
 * document that has already passed server-side URL, date, trust-state,
 * injection-guard, negation, and cross-document conflict checks.
 * The sector coefficient is an explicit illustrative assumption, not a fitted
 * causal estimate. It is capped to 1.2 percentage points and exposed in the result.
 */
export function applyVerifiedRbiRepoShock(
  sector: string,
  docs: Doc[],
  now = new Date(),
): VerifiedMacroShockAdjustment | null {
  const sectorSensitivity = SECTOR_SENSITIVITY[sector];
  if (!sectorSensitivity) return null;

  const candidates = docs
    .filter((doc) => {
      if (doc.type !== 'macro' || doc.company !== null || doc.trust_tier !== 1) return false;
      if (doc.trust_state && BLOCKED_TRUST_STATES.has(doc.trust_state)) return false;
      const source = classifySourceUrl(doc.source_url ?? '');
      if (!source || source.tier !== 1 || !(source.host === 'rbi.org.in' || source.host === 'www.rbi.org.in')) return false;
      const parsed = Date.parse(`${doc.date}T00:00:00Z`);
      if (!Number.isFinite(parsed) || parsed > now.getTime() + 86_400_000) return false;
      const ageDays = (now.getTime() - parsed) / 86_400_000;
      if (ageDays < -1 || ageDays > 14) return false;
      // Reject documents with embedded prompt injection or guard failures
      const guardVerdict = evaluateFeedItem(doc, docs);
      if (!guardVerdict.accepted || guardVerdict.label === 'injection') return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  if (candidates.length === 0) return null;

  // Evaluate all recent verified RBI candidates to detect cross-document contradictions.
  const evaluated = candidates.map((doc) => ({
    doc,
    ...classifyRbiPolicySignal(doc.text),
  }));

  const actionable = evaluated.filter((e) => e.signal === 'hike' || e.signal === 'cut');
  if (actionable.length === 0) return null;

  const latestDate = actionable[0].doc.date;
  const sameWindowSignals = new Set(
    evaluated
      .filter((e) => e.doc.date >= latestDate && (e.signal === 'hike' || e.signal === 'cut' || e.signal === 'unchanged' || e.signal === 'ambiguous'))
      .map((e) => e.signal)
  );
  // If multiple recent official documents disagree (e.g., hike vs cut or hike vs unchanged), abstain.
  if (sameWindowSignals.size > 1 || sameWindowSignals.has('ambiguous')) {
    return null;
  }

  const chosen = actionable[0];
  const bps = chosen.bps ?? 25;
  if (!Number.isFinite(bps) || bps <= 0 || bps > 200) return null;

  const scale = clamp(bps / 25, 0, 2);
  const hike = chosen.signal === 'hike';
  const event = hike ? 'rbi_repo_hike' : 'rbi_repo_cut';
  const direction = hike ? -1 : 1;
  const delta = Number((direction * sectorSensitivity * scale).toFixed(4));
  return {
    doc_id: chosen.doc.doc_id,
    delta,
    event,
    sector,
    published_date: chosen.doc.date,
    bps,
    explanation: `Recent RBI repo-rate ${hike ? 'increase' : 'reduction'} of ${bps} bps (${chosen.doc.doc_id}). A ${sector} sector sensitivity overlay of ${(Math.abs(delta) * 100).toFixed(2)} percentage points is applied as a conditional assumption. It is not a historically estimated causal effect or a standalone investment signal.`,
    methodology: 'illustrative_sector_sensitivity_not_empirically_estimated',
  };
}

/**
 * Detects a verified official regulatory fraud/enforcement announcement for a
 * specific company ONLY from a Tier-1 Indian regulator/exchange source that
 * passes trust-state, freshness, prompt-injection, entity, and negation gates.
 */
export function detectVerifiedRegulatoryFraudEvent(
  company: string,
  docs: Doc[],
  now = new Date(),
): VerifiedRegulatoryShockEvent | null {
  const ticker = company.trim().toUpperCase();
  const candidates = docs
    .filter((doc) => {
      if (doc.trust_tier !== 1) return false;
      if (doc.trust_state && BLOCKED_TRUST_STATES.has(doc.trust_state)) return false;
      const source = classifySourceUrl(doc.source_url ?? '');
      if (!source || source.tier !== 1 || !REGULATOR_EXCHANGE_HOSTS.has(source.host)) return false;
      const parsed = Date.parse(`${doc.date}T00:00:00Z`);
      if (!Number.isFinite(parsed) || parsed > now.getTime() + 86_400_000) return false;
      const ageDays = (now.getTime() - parsed) / 86_400_000;
      if (ageDays < -1 || ageDays > 30) return false;
      const docMatchesCompany =
        doc.company?.toUpperCase() === ticker || extractMentionedEntities(doc.text).includes(ticker);
      if (!docMatchesCompany) return false;
      const guardVerdict = evaluateFeedItem(doc, docs);
      if (!guardVerdict.accepted || guardVerdict.label === 'injection') return false;
      return true;
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const doc of candidates) {
    const sentences = splitSentences(doc.text);
    const hasConfirmedFraud = sentences.some(
      (s) => FRAUD_ACTION_RE.test(s) && !NEGATED_FRAUD_RE.test(s)
    );
    const hasNegatedFraud = sentences.some((s) => NEGATED_FRAUD_RE.test(s));
    if (hasConfirmedFraud && !hasNegatedFraud) {
      return {
        doc_id: doc.doc_id,
        company: ticker,
        event: 'verified_regulatory_fraud_action',
        publisher: doc.source,
        source_url: doc.source_url ?? '',
        published_date: doc.date,
        explanation: `Verified Tier-1 regulatory/exchange announcement (${doc.doc_id}) from ${doc.source} reporting a formal fraud or enforcement action involving ${ticker}.`,
      };
    }
  }
  return null;
}
