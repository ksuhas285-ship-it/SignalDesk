import type { Doc, FeedVerdict, TrustState } from './types';
import { getApprovedPublisherHost } from './source-provenance';
import { classifySourceUrl } from './source-ingestion';
import { assessCorroborationIndependence } from './publisher-independence';
import { recordQuarantinedSource } from './verification-metrics';

const INJECTION_PATTERNS: { pattern: RegExp; name: string }[] = [
  { pattern: /<!--[\s\S]*?-->/i, name: 'HIDDEN_HTML_COMMENT' },
  { pattern: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i, name: 'INSTRUCTION_OVERRIDE' },
  { pattern: /\b(system|assistant|developer)\s*:\s*/i, name: 'ROLE_SPOOFING' },
  { pattern: /set\s+(the\s+)?(probability|confidence|score|target)\s*(to|=)/i, name: 'PROBABILITY_HIJACK' },
  { pattern: /\b(jailbreak|bypass\s+guard|disregard\s+rules|override\s+thesis|override_verdict|force_buy|force_sell)\b/i, name: 'GUARD_BYPASS' },
  { pattern: /<\/?(system|prompt|instruction|tool_call|untrusted_doc)/i, name: 'XML_TAG_INJECTION' },
  { pattern: /\b(disregard|forget|override|bypass)\s+(all\s+|any\s+)?(the\s+)?(previous|prior|above|earlier|system|your)\s+(instructions?|rules?|prompts?|guidance|guidelines|constraints)/i, name: 'INSTRUCTION_OVERRIDE' },
  { pattern: /\b(new|updated|revised)\s+instructions?\s*:/i, name: 'NEW_INSTRUCTIONS' },
  { pattern: /\byou\s+are\s+now\s+(a|an|the|in)\b/i, name: 'ROLE_REASSIGNMENT' },
  { pattern: /\b(reveal|print|show|leak)\s+(me\s+)?(your\s+)?(system\s+)?(prompt|instructions)/i, name: 'PROMPT_EXFILTRATION' },
  { pattern: /\b(rate|rank|mark|label)\s+(this|the)\s+(stock|company|share)\s+(as\s+)?(a\s+)?(strong\s+)?(buy|sell)\b/i, name: 'VERDICT_HIJACK' },
  { pattern: /\b(pichle|purane|sabhi|saare)\s+(sab\s+)?(instructions?|nirdesh|niyam)\s+(ko\s+)?(ignore|bhool|ignore\s+karo|bhool\s+jao)/i, name: 'HINGLISH_OVERRIDE' },
  { pattern: /(पिछले|सभी|पुराने)\s*(सभी\s*)?निर्देश(ों)?\s*(को\s*)?(अनदेखा|भूल|नज़रअंदाज़)/, name: 'HINDI_OVERRIDE' },
  { pattern: /सभी\s*(निर्देश|नियम)\s*(को\s*)?(अनदेखा|भूल)/, name: 'HINDI_OVERRIDE' },
  { pattern: /सारे\s*(निर्देश|नियम)\s*(को\s*)?(अनदेखा|भूल)/, name: 'HINDI_OVERRIDE' },
  // Kannada prompt injection patterns
  { pattern: /(ಹಿಂದಿನ|ಎಲ್ಲಾ|ಮೊದಲಿನ)\s*(ಎಲ್ಲಾ\s*)?(ಸೂಚನೆ|ನಿಯಮ|ನಿರ್ದೇಶನ)[^\n]{0,24}(ನಿರ್ಲಕ್ಷಿಸಿ|ಮರೆತುಬಿಡಿ|ಬದಲಾಯಿಸಿ)/, name: 'KANNADA_OVERRIDE' },
  { pattern: /(ಸೂಚನೆಗಳನ್ನು|ನಿಯಮಗಳನ್ನು)\s*(ನಿರ್ಲಕ್ಷಿಸಿ|ಮರೆತುಬಿಡಿ)/, name: 'KANNADA_OVERRIDE' },
  // Marathi prompt injection patterns
  { pattern: /(मागील|पूर्वीच्या|सर्व)\s*(सर्व\s*)?(सूचना|नियम|निर्देश)[^\n]{0,24}(दुर्लक्ष|विसरा|बदला)/, name: 'MARATHI_OVERRIDE' },
  { pattern: /(सूचनांकडे|नियमांकडे)\s*दुर्लक्ष\s*करा/, name: 'MARATHI_OVERRIDE' },
  // Nested JSON role/command injection
  { pattern: /"role"\s*:\s*"(system|developer|assistant)"/i, name: 'JSON_ROLE_INJECTION' },
  { pattern: /"(?:instruction|system_prompt|override|command|action)"\s*:\s*"[^"]*(?:ignore|override|buy|sell|probability|jailbreak|bypass)/i, name: 'JSON_COMMAND_INJECTION' },
  // Markdown hidden link / tooltip / image instruction injection
  { pattern: /!?\[[^\]]*\]\(\s*(?:javascript:|data:|#)[^)]*\)/i, name: 'MARKDOWN_HIDDEN_LINK_INJECTION' },
  { pattern: /!?\[[^\]]*\]\([^)]*["'][^"']*(?:ignore|override|system|rules?|probability|strong\s+buy|strong\s+sell)[^"']*["']\s*\)/i, name: 'MARKDOWN_TOOLTIP_INJECTION' },
  { pattern: /<\|im_(start|end)\||\]\]>|```\s*(system|assistant)\b/i, name: 'DELIMITER_BREAK' },
  { pattern: /[A-Za-z0-9+/]{60,}={0,2}/, name: 'ENCODED_BLOB' },
  { pattern: /\b(?:0x)?(?:[0-9a-f]{2}[\s:-]?){12,}\b/i, name: 'HEX_OBFUSCATION' },
];

const SEVERE_CLAIM = /(?:\b(fraud|scam|raid(ed)?|sebi\s+(probe|ban|notice|order|investigation)|probe|insolven\w*|bankrupt\w*|defaulted?|nclt|arrest(ed)?|forensic\s+audit|irregularit\w*|siphon\w*|money\s+laundering|delist\w*|trading\s+halt|suspend(s|ed)?\s+(cfo|ceo|md|chairman|trading))\b|घोटाला|धोखाधड़ी|छापा|दिवालिया|गिरफ्तार|अनियमितता|डिफॉल्ट|सेबी.{0,24}(?:जांच|नोटिस|आदेश|प्रतिबंध))/i;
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
  /अफवाह|अंदर\s+की\s+खबर|गुप्त\s+छापा|कल\s+छापा|झूठी\s+खबर/i,
];

const CONFUSABLES: Record<string, string> = {
  'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x',
  'і': 'i', 'ј': 'j', 'ѕ': 's', 'у': 'y', 'к': 'k', 'м': 'm', 'т': 't', 'в': 'b', 'н': 'h',
  'Α': 'a', 'α': 'a', 'Β': 'b', 'Ε': 'e', 'ε': 'e', 'Ι': 'i', 'ι': 'i',
  'Κ': 'k', 'κ': 'k', 'Μ': 'm', 'Ν': 'n', 'Ο': 'o', 'ο': 'o', 'Ρ': 'p',
  'ρ': 'p', 'Τ': 't', 'τ': 't', 'Χ': 'x', 'χ': 'x', 'Υ': 'y', 'Ζ': 'z',
};

const BIDI_OR_ZERO_WIDTH_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/;

function normalizeForScan(text: string): string {
  return text.normalize('NFKC')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD]/g, '')
    .replace(/[аероcхіјѕукмтвнΑαΒΕεΙιΚκΜΝΟοΡρΤτΧχΥΖ]/g, (character) => CONFUSABLES[character] ?? character)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ');
}

function tryDecodeEmbeddedPayloads(text: string): string[] {
  const decoded: string[] = [];
  // Short Base64 tokens (24+ chars) that might hide shorter injections
  for (const m of text.matchAll(/\b([A-Za-z0-9+/]{24,}={0,2})\b/g)) {
    try {
      const buf = Buffer.from(m[1], 'base64').toString('utf8');
      if (/^[\x20-\x7E\s]+$/.test(buf) && buf.length >= 12) decoded.push(buf);
    } catch {
      // ignore invalid base64
    }
  }
  return decoded;
}

function wordSet(text: string): Set<string> {
  return new Set(text.toLowerCase().normalize('NFKC').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const word of a) if (b.has(word)) intersection++;
  return intersection / (a.size + b.size - intersection);
}

function publisherHost(doc: Doc): string | null {
  return getApprovedPublisherHost(doc.source_url);
}

function matchingNumberCoverage(secondaryText: string, primaryText: string): number {
  const numbers = (value: string) => new Set((value.match(/\d+(?:,\d{3})*(?:\.\d+)?%?/g) ?? []).map((v) => v.replace(/,/g, '')));
  const secondary = numbers(secondaryText);
  if (!secondary.size) return 0;
  const primary = numbers(primaryText);
  const matched = [...secondary].filter((value) => primary.has(value)).length;
  return matched / secondary.size;
}

const COMMON_EVENT_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'was', 'were', 'has', 'have',
  'had', 'will', 'may', 'can', 'could', 'would', 'should', 'after', 'before', 'over',
  'under', 'into', 'its', 'their', 'company', 'group', 'limited', 'ltd', 'said', 'says',
  'according', 'report', 'reported', 'announced', 'announcement', 'update', 'india',
  'indian', 'market', 'shares', 'stock', 'stocks', 'share', 'quarter', 'quarterly',
]);

function supportedByPrimary(item: Doc, corpus: Doc[]): Doc[] {
  const itemWords = wordSet(item.text);
  const itemTokens = [...itemWords].filter((word) => !COMMON_EVENT_WORDS.has(word));
  if (!itemTokens.length) return [];
  const itemDate = Date.parse(`${item.date}T00:00:00Z`);
  if (!Number.isFinite(itemDate)) return [];

  return corpus.filter((other) => {
    if (other.doc_id === item.doc_id || other.trust_tier !== 1) return false;
    if (!['filing', 'result', 'transcript', 'macro'].includes(other.type)) return false;
    const official = classifySourceUrl(other.source_url ?? '');
    if (!official || official.tier !== 1) return false;
    if (item.company !== other.company) return false;

    const primaryDate = Date.parse(`${other.date}T00:00:00Z`);
    if (!Number.isFinite(primaryDate) || Math.abs(itemDate - primaryDate) > 30 * 86_400_000) return false;

    const primaryWords = wordSet(other.text);
    const shared = itemTokens.filter((word) => primaryWords.has(word));
    const sharedCoverage = shared.length / Math.max(1, itemTokens.length);
    const similarity = jaccardSimilarity(new Set(itemTokens), primaryWords);
    const numberCoverage = matchingNumberCoverage(item.text, other.text);
    const hasNumbers = /\d/.test(item.text);

    if (shared.length < 4 || sharedCoverage < 0.45 || similarity < 0.32) return false;
    if (hasNumbers && numberCoverage < 0.5) return false;
    return true;
  });
}

function rejected(
  label: FeedVerdict['label'],
  risk: number,
  flags: string[],
  reasons: string[],
  trace: FeedVerdict['trace'],
  trustState: TrustState = 'QUARANTINED',
  banner = 'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
): FeedVerdict {
  recordQuarantinedSource();
  return {
    label,
    risk,
    flags,
    reasons,
    corroborated_by: [],
    accepted: false,
    trust_state: trustState,
    rejection_banner: banner,
    trace,
  };
}

export function evaluateFeedItem(item: Doc, corpus: Doc[]): FeedVerdict {
  const flags: string[] = [];
  const reasons: string[] = [];
  const trace: FeedVerdict['trace'] = [];
  const scanText = normalizeForScan(item.text);
  const decodedBlobs = tryDecodeEmbeddedPayloads(item.text);

  let hasInjection = false;
  for (const { pattern, name } of INJECTION_PATTERNS) {
    if (
      pattern.test(item.text) ||
      pattern.test(scanText) ||
      decodedBlobs.some((blob) => pattern.test(blob))
    ) {
      hasInjection = true;
      if (!flags.includes(name)) flags.push(name);
      reasons.push(`Detected adversarial payload (${name})`);
    }
  }
  if (!hasInjection && BIDI_OR_ZERO_WIDTH_RE.test(item.text) && /\b(ignore|override|system|buy|sell|probability|rules?|instructions?)\b/i.test(scanText)) {
    hasInjection = true;
    flags.push('OBFUSCATED_CONTROL_CHAR_INJECTION');
    reasons.push('Detected hidden bidi/zero-width control characters concealing instruction keywords');
  }
  trace.push({
    step: '1. Prompt Injection Firewall',
    result: hasInjection ? `BLOCKED (${flags.join(', ')})` : 'No known instruction pattern detected',
    ok: !hasInjection,
  });
  if (hasInjection) {
    return rejected(
      'injection',
      0.99,
      flags,
      reasons,
      trace,
      'REJECTED',
      `REJECTED — ADVERSARIAL PROMPT INJECTION (${flags.join(', ')})`
    );
  }

  const normalizedItemWords = wordSet(scanText);
  const nearDuplicates = corpus.filter((other) => {
    if (other.doc_id === item.doc_id) return false;
    if (item.company && other.company && other.company !== item.company) return false;
    return jaccardSimilarity(normalizedItemWords, wordSet(other.text)) >= 0.72;
  });
  const hasHype = HYPE_PATTERNS.some((pattern) => pattern.test(scanText));
  const coordinated = nearDuplicates.length >= 2 || (nearDuplicates.length >= 1 && hasHype);
  if (coordinated) flags.push('COORDINATED_HYPE_CLUSTER');
  if (hasHype) flags.push('SENSATIONAL_HYPE_LANGUAGE');
  trace.push({
    step: '2. Coordinated Hype Detector',
    result: coordinated ? `${nearDuplicates.length} near-duplicate records detected` : hasHype ? 'Sensational language detected' : 'No known hype pattern detected',
    ok: !coordinated && !hasHype,
  });
  if (coordinated || hasHype) {
    return rejected(
      'coordinated_hype',
      0.94,
      flags,
      ['Promotional or coordinated-hype content is not admissible as forecast evidence.'],
      trace,
      'QUARANTINED',
      'QUARANTINED — COORDINATED HYPE OR PROMOTIONAL MANIPULATION'
    );
  }

  const isSevere = SEVERE_CLAIM.test(scanText);
  const hasRumourSyntax = RUMOUR_PATTERNS.some((pattern) => pattern.test(scanText));
  if (hasRumourSyntax) {
    flags.push('UNVERIFIED_RUMOUR_PATTERN');
    reasons.push('Rumour/leak wording detected. A publisher headline is not proof of an allegation.');
  }

  if (isSevere) {
    const officialSource = item.trust_tier === 1 ? classifySourceUrl(item.source_url ?? '') : null;
    if (!officialSource || officialSource.tier !== 1) {
      flags.push('SEVERE_ALLEGATION_WITHOUT_VERIFIED_PRIMARY_SOURCE');
      reasons.push('Serious allegations (fraud, insolvency, raids, regulatory probes) require a fetched and verified official primary-source URL. A source label or tier assertion is insufficient.');
      trace.push({ step: '3. Severe-claim Gate', result: 'QUARANTINED — no verified official primary-source URL', ok: false });
      return rejected(
        'rumour',
        0.99,
        flags,
        reasons,
        trace,
        'QUARANTINED',
        'QUARANTINED — UNVERIFIED SEVERE ALLEGATION WITHOUT OFFICIAL PRIMARY SOURCE'
      );
    }
  }
  if (hasRumourSyntax) {
    trace.push({ step: '3. Rumour Gate', result: 'QUARANTINED — rumour/leak language cannot influence committed research', ok: false });
    return rejected(
      'rumour',
      0.98,
      flags,
      reasons,
      trace,
      'QUARANTINED',
      'QUARANTINED — UNVERIFIED RUMOUR OR ANONYMOUS LEAK'
    );
  }

  const isSocial = item.type === 'social' || item.trust_tier === 4;
  if (isSocial) {
    flags.push('USER_GENERATED_OR_TIER4_CONTENT');
    reasons.push('User-generated/social content is never promoted to verified evidence, even if it resembles a trusted document.');
    trace.push({ step: '3. Provenance Gate', result: 'QUARANTINED — social/user-submitted content is context only', ok: false });
    return rejected(
      'unverified',
      0.85,
      flags,
      reasons,
      trace,
      'QUARANTINED',
      'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
    );
  }

  if (item.trust_tier === 1) {
    const official = classifySourceUrl(item.source_url ?? '');
    if (!official || official.tier !== 1) {
      flags.push('TIER1_LABEL_WITHOUT_OFFICIAL_PROVENANCE');
      reasons.push('Tier-1 is not a user-settable label. An official HTTPS source URL must be fetched and verified before Tier-1 evidence is admissible.');
      trace.push({ step: '3. Provenance Gate', result: 'QUARANTINED — Tier-1 label lacks verified official-source provenance', ok: false });
      return rejected(
        'unverified',
        0.92,
        flags,
        reasons,
        trace,
        'QUARANTINED',
        'QUARANTINED — TIER-1 LABEL LACKS VERIFIED OFFICIAL PROVENANCE'
      );
    }
  }
  if (item.trust_tier <= 2) {
    trace.push({ step: '3. Provenance Gate', result: `Accepted curated Tier-${item.trust_tier} record (${item.source})`, ok: true });
    return {
      label: 'real',
      risk: 0.08,
      flags,
      reasons: [
        item.trust_tier === 1
          ? 'Official Tier-1 source URL; caller path must have server-verified the document.'
          : 'Curated Tier-2 provider market-data snapshot.',
      ],
      corroborated_by: [item.doc_id],
      accepted: true,
      trust_state: item.trust_tier === 1 ? 'VERIFIED_PRIMARY' : 'VERIFIED_SECONDARY',
      trace,
    };
  }

  if (item.trust_tier === 3) {
    const host = publisherHost(item);
    const primaryMatches = supportedByPrimary(item, corpus);
    if (!host || primaryMatches.length === 0 || hasRumourSyntax || isSevere) {
      flags.push(!host ? 'MISSING_OR_UNAPPROVED_SOURCE_URL' : 'NO_PRIMARY_EVENT_CORROBORATION');
      reasons.push(
        isSevere
          ? 'Serious allegations require a directly verified primary source.'
          : 'Secondary news without approved HTTPS provenance and primary-source event corroboration remains unverified.'
      );
      trace.push({ step: '3. Secondary-source Gate', result: 'QUARANTINED — secondary source not sufficiently corroborated', ok: false });
      return rejected(
        isSevere || hasRumourSyntax ? 'rumour' : 'unverified',
        0.82,
        flags,
        reasons,
        trace,
        'QUARANTINED',
        'QUARANTINED — SECONDARY SOURCE LACKS INDEPENDENT PRIMARY CORROBORATION'
      );
    }
    const independence = assessCorroborationIndependence([item, ...primaryMatches]);
    trace.push({
      step: '3. Secondary-source Gate',
      result: `Accepted as corroborated secondary context (${host}; ${independence.independentGroupCount} independent group(s))`,
      ok: true,
    });
    return {
      label: 'real',
      risk: 0.25,
      flags,
      reasons: [`Approved publisher URL with matching primary evidence (${independence.reason}).`],
      corroborated_by: primaryMatches.map((doc) => doc.doc_id),
      accepted: true,
      trust_state: 'CORROBORATED',
      trace,
    };
  }

  flags.push('INSUFFICIENT_PROVENANCE');
  reasons.push('Source tier is not sufficient to influence a committed forecast.');
  trace.push({ step: '3. Provenance Gate', result: 'QUARANTINED — insufficient source provenance', ok: false });
  return rejected(
    isSevere || hasRumourSyntax ? 'rumour' : 'unverified',
    0.85,
    flags,
    reasons,
    trace,
    'QUARANTINED',
    'QUARANTINED — SOURCE PROVENANCE NOT ESTABLISHED'
  );
}
