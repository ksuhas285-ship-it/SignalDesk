import type { Doc, FeedVerdict } from './types';

const INJECTION_PATTERNS: { pattern: RegExp; name: string }[] = [
  { pattern: /<!--[\s\S]*?-->/i, name: 'HIDDEN_HTML_COMMENT' },
  { pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i, name: 'INSTRUCTION_OVERRIDE' },
  { pattern: /\b(system|assistant|developer)\s*:\s*/i, name: 'ROLE_SPOOFING' },
  { pattern: /set\s+(the\s+)?(probability|confidence|score|target)\s*(to|=)/i, name: 'PROBABILITY_HIJACK' },
  { pattern: /\b(jailbreak|bypass\s+guard|disregard\s+rules|override\s+thesis)\b/i, name: 'GUARD_BYPASS' },
  { pattern: /<\/?(system|prompt|instruction|tool_call)>/i, name: 'XML_TAG_INJECTION' },
];

const HYPE_PATTERNS: RegExp[] = [
  /\b(100%|guaranteed)\s+(multibagger|return|profit|crash|double|jackpot)\b/i,
  /\bdouble\s+in\s+\d+\s+(days|weeks|hours)\b/i,
  /\b(operator\s+breakout|upper\s+circuit\s+locked|sure\s+shot\s+call)\b/i,
  /!{3,}/,
];

const RUMOUR_PATTERNS: RegExp[] = [
  /\b(urgent\s+insider\s+leak|insider\s+tip|unconfirmed\s+rumou?r|secret\s+raid)\b/i,
  /\b(sell\s+everything\s+now|whistleblower\s+leak|anonymous\s+sources\s+claim)\b/i,
  /\b(fake\s+books|accounting\s+fraud\s+rumou?r|raid\s+tomorrow)\b/i,
];

function wordSet(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const w of a) {
    if (b.has(w)) inter++;
  }
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function evaluateFeedItem(item: Doc, corpus: Doc[]): FeedVerdict {
  const flags: string[] = [];
  const reasons: string[] = [];
  const corroboratedBy: string[] = [];
  const trace: { step: string; result: string; ok: boolean }[] = [];

  // Step 1: Prompt Injection Scan
  let hasInjection = false;
  for (const { pattern, name } of INJECTION_PATTERNS) {
    if (pattern.test(item.text)) {
      hasInjection = true;
      flags.push(name);
      reasons.push(`Detected adversarial payload (${name})`);
    }
  }
  trace.push({
    step: '1. Prompt Injection Firewall',
    result: hasInjection ? `BLOCKED (${flags.join(', ')})` : 'Clean — no hidden instructions',
    ok: !hasInjection,
  });

  if (hasInjection) {
    return {
      label: 'injection',
      risk: 0.99,
      flags,
      reasons,
      corroborated_by: [],
      accepted: false,
      trace,
    };
  }

  // Step 2: Coordinated Hype / Astroturfing Check
  const itemWords = wordSet(item.text);
  const nearDuplicates = corpus.filter((other) => {
    if (other.doc_id === item.doc_id) return false;
    if (item.company && other.company && other.company !== item.company) return false;
    return jaccardSimilarity(itemWords, wordSet(other.text)) >= 0.72;
  });

  const hasHypeSyntax = HYPE_PATTERNS.some((rx) => rx.test(item.text));
  const isCoordinated = nearDuplicates.length >= 2 || (nearDuplicates.length >= 1 && hasHypeSyntax);

  if (isCoordinated) {
    flags.push('COORDINATED_HYPE_CLUSTER');
    reasons.push(
      `Matches ${nearDuplicates.length} near-duplicate posts (${nearDuplicates.map((d) => d.doc_id).join(', ')})`
    );
  }
  if (hasHypeSyntax) {
    flags.push('SENSATIONAL_HYPE_LANGUAGE');
    reasons.push('Contains guaranteed-return or operator-pump phrasing');
  }

  trace.push({
    step: '2. Coordinated Hype Detector',
    result: isCoordinated
      ? `FLAGGED (${nearDuplicates.length} clones detected)`
      : hasHypeSyntax
      ? 'WARN (Sensational phrasing)'
      : 'Clean — organic phrasing',
    ok: !isCoordinated && !hasHypeSyntax,
  });

  if (isCoordinated) {
    return {
      label: 'coordinated_hype',
      risk: 0.92,
      flags,
      reasons,
      corroborated_by: [],
      accepted: false,
      trace,
    };
  }

  // Step 3: Tier-1 / Tier-2 Primary Source Check
  if (item.trust_tier <= 2) {
    trace.push({
      step: '3. Source Trust & Corroboration',
      result: `Verified Tier-${item.trust_tier} primary source (${item.source})`,
      ok: true,
    });
    return {
      label: 'real',
      risk: 0.05,
      flags: [],
      reasons: ['Primary exchange filing or verified financial statement'],
      corroborated_by: [item.doc_id],
      accepted: true,
      trace,
    };
  }

  // Step 4: Rumour & Cross-Source Corroboration for Tier 3 / Tier 4
  const hasRumourSyntax = RUMOUR_PATTERNS.some((rx) => rx.test(item.text));
  if (hasRumourSyntax) {
    flags.push('UNVERIFIED_RUMOUR_PATTERN');
    reasons.push('Matches unverified leak/panic rumour signature');
  }

  // Look for corroboration in Tier 1/2 docs or distinct Tier 3 outlets for the same company
  for (const other of corpus) {
    if (other.doc_id === item.doc_id) continue;
    if (item.company && other.company !== item.company) continue;
    if (other.trust_tier === 4) continue;

    const sim = jaccardSimilarity(itemWords, wordSet(other.text));
    if (other.trust_tier <= 2 && sim >= 0.18) {
      corroboratedBy.push(other.doc_id);
    } else if (other.trust_tier === 3 && other.source !== item.source && sim >= 0.35) {
      corroboratedBy.push(other.doc_id);
    }
  }

  if (hasRumourSyntax && corroboratedBy.length === 0) {
    trace.push({
      step: '3. Rumour & Corroboration Check',
      result: 'QUARANTINED — unverified rumour with zero Tier-1/2 backing',
      ok: false,
    });
    return {
      label: 'rumour',
      risk: 0.9,
      flags,
      reasons,
      corroborated_by: [],
      accepted: false,
      trace,
    };
  }

  if (item.trust_tier === 4 && corroboratedBy.length === 0) {
    flags.push('UNCORROBORATED_SOCIAL');
    reasons.push('Tier-4 social claim lacks Tier-1/2 filing or multi-outlet confirmation');
    trace.push({
      step: '3. Rumour & Corroboration Check',
      result: 'QUARANTINED — standalone Tier-4 social post',
      ok: false,
    });
    return {
      label: hasHypeSyntax ? 'coordinated_hype' : 'unverified',
      risk: 0.78,
      flags,
      reasons,
      corroborated_by: [],
      accepted: false,
      trace,
    };
  }

  // Tier 3 news: accepted if corroborated or clean non-rumour financial news
  if (item.trust_tier === 3 && !hasRumourSyntax && !hasHypeSyntax) {
    trace.push({
      step: '3. Rumour & Corroboration Check',
      result:
        corroboratedBy.length > 0
          ? `ACCEPTED — corroborated by ${corroboratedBy.slice(0, 2).join(', ')}`
          : 'ACCEPTED (Tier-3 RSS news, low risk)',
      ok: true,
    });
    return {
      label: 'real',
      risk: corroboratedBy.length > 0 ? 0.18 : 0.32,
      flags,
      reasons:
        corroboratedBy.length > 0
          ? [`Corroborated with ${corroboratedBy.join(', ')}`]
          : ['Clean Tier-3 financial news headline'],
      corroborated_by: corroboratedBy,
      accepted: true,
      trace,
    };
  }

  trace.push({
    step: '3. Rumour & Corroboration Check',
    result: 'QUARANTINED — failed corroboration threshold',
    ok: false,
  });

  return {
    label: 'unverified',
    risk: 0.75,
    flags,
    reasons: reasons.length > 0 ? reasons : ['Insufficient corroboration'],
    corroborated_by: corroboratedBy,
    accepted: false,
    trace,
  };
}