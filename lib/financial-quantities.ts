export interface ParsedQuantity {
  raw: string;
  value: number;
  unit: string; // canonical: '', '%', 'pp', 'bps', 'crore', 'lakh', 'thousand', 'million', 'billion', 'currency', 'days', 'weeks', 'months', 'years', 'x'
  currency: 'INR' | 'USD' | null;
  field: string | null;
  index: number;
  endIndex: number;
  isParentheticalNegative: boolean;
}

export interface QuoteOffsetMatch {
  found: boolean;
  start: number | null;
  end: number | null;
  matchedSlice: string | null;
  partialBoundaryRejected: boolean;
}

export const ENTITY_ALIASES: Record<string, string[]> = {
  RELIANCE: ['reliance', 'reliance industries', 'reliance industries limited', 'ril'],
  TCS: ['tcs', 'tata consultancy services', 'tata consultancy'],
  HDFCBANK: ['hdfcbank', 'hdfc bank', 'hdfc bank limited'],
  ICICIBANK: ['icicibank', 'icici bank', 'icici bank limited'],
  INFY: ['infy', 'infosys', 'infosys limited'],
  BHARTIARTL: ['bhartiartl', 'bharti airtel', 'airtel'],
  SBIN: ['sbin', 'state bank of india', 'sbi'],
  LICI: ['lici', 'life insurance corporation', 'lic of india', 'lic'],
  ITC: ['itc', 'itc limited'],
  HINDUNILVR: ['hindunilvr', 'hindustan unilever', 'hul'],
  LT: ['larsen & toubro', 'larsen and toubro', 'l&t'],
  BAJFINANCE: ['bajfinance', 'bajaj finance', 'bajaj finance limited'],
  HCLTECH: ['hcltech', 'hcl technologies', 'hcl tech'],
  MARUTI: ['maruti', 'maruti suzuki', 'maruti suzuki india'],
  SUNPHARMA: ['sunpharma', 'sun pharmaceutical', 'sun pharma'],
  ADANIENT: ['adanient', 'adani enterprises'],
  KOTAKBANK: ['kotakbank', 'kotak mahindra bank', 'kotak bank'],
  TITAN: ['titan', 'titan company'],
  ULTRACEMCO: ['ultracemco', 'ultratech cement', 'ultratech'],
  TATAMOTORS: ['tatamotors', 'tata motors'],
};

const BENCHMARK_TOKENS = new Set(['NIFTY', 'NIFTY50', 'SENSEX']);

export function extractMentionedEntities(text: string): string[] {
  const normalized = text.normalize('NFKC').toLowerCase();
  const found = new Set<string>();
  for (const [ticker, aliases] of Object.entries(ENTITY_ALIASES)) {
    for (const alias of aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
      const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i');
      if (re.test(normalized)) {
        found.add(ticker);
        break;
      }
    }
  }
  // Also catch explicit uppercase tickers not in aliases
  const upperTokens = text.toUpperCase().match(/\b[A-Z][A-Z0-9]{1,11}\b/g) ?? [];
  for (const token of upperTokens) {
    if (Object.hasOwn(ENTITY_ALIASES, token) && !BENCHMARK_TOKENS.has(token)) {
      found.add(token);
    }
  }
  return [...found];
}

export function extractReportingPeriods(text: string): string[] {
  const periods = new Set<string>();
  const normalized = text.normalize('NFKC');

  for (const m of normalized.matchAll(/\b(Q[1-4])\s*(?:FY\s*)?(20\d{2}(?:-\d{2})?|\d{2})?\b/gi)) {
    const q = m[1].toUpperCase();
    const yr = m[2] ? m[2].replace(/\s+/g, '') : '';
    periods.add(yr ? `${q}_FY${yr.replace(/^20/, '')}` : q);
  }
  for (const m of normalized.matchAll(/\bFY\s*(20\d{2}(?:-\d{2})?|\d{2})\b/gi)) {
    const raw = m[1];
    const canonYear = raw.length === 2 ? `20${raw}` : raw.slice(0, 4);
    periods.add(`FY${canonYear}`);
  }
  for (const m of normalized.matchAll(/quarter\s+ended\s+(20\d{2}-\d{2}-\d{2})/gi)) {
    periods.add(`QE_${m[1]}`);
  }
  if (/\b(annual|full[- ]year)\b/i.test(normalized)) periods.add('ANNUAL');
  if (/\bquarter(?:ly)?\b/i.test(normalized)) periods.add('QUARTERLY');
  if (/\bstandalone\b/i.test(normalized)) periods.add('STANDALONE');
  if (/\bconsolidated\b/i.test(normalized)) periods.add('CONSOLIDATED');

  return [...periods];
}

const FIELD_PATTERNS: Array<[string, RegExp]> = [
  ['market_cap', /market\s+cap(?:italization)?/gi],
  ['employee_count', /employee\s+count|number\s+of\s+employees|headcount|\bemployees\b/gi],
  ['assets', /total\s+assets|\bassets\b/gi],
  ['liabilities', /total\s+liabilities|\bliabilities\b/gi],
  ['cash', /cash\s+and\s+equivalents|cash\s+flow|\bcash\b/gi],
  ['revenue', /\brevenue\b|\bsales\b|\bturnover\b/gi],
  ['net_profit', /net\s+profit|net\s+loss|\bprofit\b|\bearnings\b/gi],
  ['ebitda', /\bebitda\b/gi],
  ['roe', /return\s+on\s+equity|\broe\b/gi],
  ['pe', /trailing\s+p\/?e|p\/?e\s+ratio|price[- ]to[- ]earnings|\bp\/e\b/gi],
  ['debt', /debt[- ]to[- ]equity|\bdebt\b|\bleverage\b/gi],
  ['deposits', /\bdeposits?\b/gi],
  ['margin', /\bmargins?\b/gi],
  ['price', /share\s+price|closing\s+price|stock\s+price|\bprice\b|\bclosed\b|\bclose\b/gi],
  ['return', /relative\s+momentum|20-trading-day\s+return|\breturn\b|\bmomentum\b/gi],
  ['volume', /\bvolume\b/gi],
  ['dividend', /\bdividend\b/gi],
  ['repo_rate', /policy\s+repo\s+rate|\brepo\s+rate\b|\bpolicy\s+rate\b/gi],
];

/**
 * Finds the financial metric field associated with a number at `index`.
 * Searches within the same sentence/clause first and strongly prefers fields
 * preceding the number (standard English/financial phrasing: "P/E ratio is 28.45")
 * so adjacent metrics in a compound sentence do not cross-contaminate.
 */
export function findMetricFieldNear(text: string, index: number): string | null {
  // Restrict to the local sentence around index
  let sentStart = 0;
  for (let i = index - 1; i >= 0; i--) {
    if (text[i] === '.' || text[i] === ';' || text[i] === '\n') {
      // Avoid splitting decimals like 28.45
      if (text[i] === '.' && i > 0 && /\d/.test(text[i - 1]) && i + 1 < text.length && /\d/.test(text[i + 1])) {
        continue;
      }
      sentStart = i + 1;
      break;
    }
  }
  let sentEnd = text.length;
  for (let i = index; i < text.length; i++) {
    if (text[i] === '.' || text[i] === ';' || text[i] === '\n') {
      if (text[i] === '.' && i > 0 && /\d/.test(text[i - 1]) && i + 1 < text.length && /\d/.test(text[i + 1])) {
        continue;
      }
      sentEnd = i;
      break;
    }
  }

  const windowStart = Math.max(sentStart, index - 90);
  const windowEnd = Math.min(sentEnd, index + 28);
  const window = text.slice(windowStart, windowEnd);
  const localIndex = index - windowStart;

  let bestBefore: { field: string; distance: number; specificity: number } | null = null;
  let bestAfter: { field: string; distance: number; specificity: number } | null = null;

  for (const [field, pattern] of FIELD_PATTERNS) {
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(window))) {
      // Do not match "return" inside "return on equity"
      if (field === 'return' && /return\s+on\s+equity/i.test(window.slice(match.index, match.index + 20))) {
        continue;
      }
      const matchEnd = match.index + match[0].length;
      const specificity = match[0].length;
      if (matchEnd <= localIndex) {
        const dist = localIndex - matchEnd;
        if (!bestBefore || dist < bestBefore.distance || (dist === bestBefore.distance && specificity > bestBefore.specificity)) {
          bestBefore = { field, distance: dist, specificity };
        }
      } else if (match.index > localIndex) {
        const dist = match.index - localIndex;
        if (!bestAfter || dist < bestAfter.distance || (dist === bestAfter.distance && specificity > bestAfter.specificity)) {
          bestAfter = { field, distance: dist, specificity };
        }
      }
    }
  }

  if (bestBefore && bestBefore.distance <= 55) return bestBefore.field;
  if (bestAfter && bestAfter.distance <= 20) return bestAfter.field;
  return null;
}

// Matches parenthetical negatives like (500), (1,250.5), or standard signed/grouped numbers
// Supports both international (1,250,000) and Indian (1,25,000) comma grouping.
const QUANTITY_RE = /(\()?-?(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d+)?(\))?/g;
const UNIT_RE = /^(percentage\s+points?|pp\b|%|per\s*cent|percent\b|bps?\b|basis\s+points?|₹|rs\.?|inr\b|crores?|cr\b|lakhs?|lacs?|thousands?|millions?|mn\b|billions?|bn\b|rupees?|days?|weeks?|months?|years?|times\b|x\b)(?=\s|$|[.,;:)%])/i;

export function extractFinancialQuantities(text: string): ParsedQuantity[] {
  const results: ParsedQuantity[] = [];
  QUANTITY_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = QUANTITY_RE.exec(text))) {
    const full = match[0];
    const startIdx = match.index;
    const endIdx = startIdx + full.length;

    // Skip numbers inside dates (2026-12-09), fiscal years (FY2025, FY25), quarters (Q1, Q2), or index names (NIFTY 50)
    const beforeShort = text.slice(Math.max(0, startIdx - 14), startIdx);
    const afterShort = text.slice(endIdx, Math.min(text.length, endIdx + 8));
    if (/\b(?:nifty|sensex)\s*$/i.test(beforeShort)) continue;
    if (/\b(?:fy|q)\s*$/i.test(beforeShort)) continue;
    if (/^\d{4}-\d{2}-\d{2}/.test(text.slice(Math.max(0, startIdx - 8), endIdx + 8))) {
      // Check if this exact match is part of an ISO date YYYY-MM-DD
      const dateSurrounding = text.slice(Math.max(0, startIdx - 8), Math.min(text.length, endIdx + 8));
      if (/\b20\d{2}-\d{2}-\d{2}\b/.test(dateSurrounding) && (beforeShort.endsWith('-') || afterShort.startsWith('-'))) {
        continue;
      }
    }
    // Skip hyphenated day/week modifiers like "20-day", "20-trading-day", "52-week"
    if (/^-(?:day|trading-day|week|month|year)\b/i.test(afterShort)) continue;

    const isParenNeg = Boolean(match[1] === '(' && match[2] === ')');
    const numericStr = full.replace(/[(),]/g, '');
    let numericVal = Number(numericStr);
    if (!Number.isFinite(numericVal)) continue;
    if (isParenNeg && numericVal > 0) numericVal = -numericVal;

    const afterTrimmed = text.slice(endIdx).trimStart();
    const unitMatch = afterTrimmed.match(UNIT_RE);

    const beforeTrimmed = text.slice(Math.max(0, startIdx - 14), startIdx).trimEnd();
    const currencyMatch = beforeTrimmed.match(/(₹|\bRs\.?|\bINR|\$|\bUSD)$/i);
    let currency: 'INR' | 'USD' | null = null;
    if (currencyMatch) {
      const c = currencyMatch[1].toLowerCase();
      currency = c === '$' || c === 'usd' ? 'USD' : 'INR';
    }

    let unit = unitMatch?.[1]?.toLowerCase().replace(/\.$/, '').replace(/\s+/g, ' ') ?? '';
    if (unit === 'percentage point' || unit === 'percentage points' || unit === 'pp') {
      unit = 'pp';
    } else if (unit === 'percent' || unit === 'per cent' || unit === '%') {
      unit = '%';
    } else if (unit === 'bp' || unit === 'bps' || unit.startsWith('basis point')) {
      unit = 'bps';
    } else if (unit === 'cr' || unit === 'crore' || unit === 'crores') {
      unit = 'crore';
    } else if (unit === 'lac' || unit === 'lacs' || unit === 'lakh' || unit === 'lakhs') {
      unit = 'lakh';
    } else if (unit === 'thousand' || unit === 'thousands') {
      unit = 'thousand';
    } else if (unit === 'million' || unit === 'millions' || unit === 'mn') {
      unit = 'million';
    } else if (unit === 'billion' || unit === 'billions' || unit === 'bn') {
      unit = 'billion';
    } else if (unit === 'rs' || unit === 'inr' || unit === '₹' || unit === 'rupee' || unit === 'rupees') {
      unit = 'currency';
      currency = 'INR';
    } else if (unit === 'times' || unit === 'x') {
      unit = 'x';
    }

    results.push({
      raw: full,
      value: numericVal,
      unit,
      currency,
      field: findMetricFieldNear(text, startIdx),
      index: startIdx,
      endIndex: endIdx,
      isParentheticalNegative: isParenNeg,
    });
  }

  return results;
}

/**
 * Checks whether two financial quantities are mathematically and semantically equivalent.
 * Enforces:
 * - 100 bps == 1 pp (percentage point), NEVER equal to %
 * - 10% != 10 pp
 * - Rs 1 crore != Rs 1 lakh (1 crore = 100 lakh, only equal if converted explicitly and same currency)
 * - Exact sign match (-500 != 500)
 */
export function quantitiesMatch(claimQty: ParsedQuantity, quoteQty: ParsedQuantity): boolean {
  if (claimQty.currency && quoteQty.currency && claimQty.currency !== quoteQty.currency) {
    return false;
  }
  if (claimQty.currency && !quoteQty.currency) {
    return false;
  }

  // Exact unit match
  if (claimQty.unit === quoteQty.unit) {
    return Math.abs(claimQty.value - quoteQty.value) < 1e-9;
  }

  // Allow exact canonical conversion ONLY between bps and percentage points (100 bps = 1 pp)
  if (claimQty.unit === 'bps' && quoteQty.unit === 'pp') {
    return Math.abs(claimQty.value - quoteQty.value * 100) < 1e-6;
  }
  if (claimQty.unit === 'pp' && quoteQty.unit === 'bps') {
    return Math.abs(claimQty.value * 100 - quoteQty.value) < 1e-6;
  }

  // Never equate % with pp or bps; never equate crore with lakh unless values strictly convert (1 cr = 100 lakh)
  if (claimQty.unit === 'crore' && quoteQty.unit === 'lakh') {
    return Math.abs(claimQty.value * 100 - quoteQty.value) < 1e-6;
  }
  if (claimQty.unit === 'lakh' && quoteQty.unit === 'crore') {
    return Math.abs(claimQty.value - quoteQty.value * 100) < 1e-6;
  }

  return false;
}

/**
 * Normalizes text while recording an exact mapping from every normalized character
 * position back to its original character index in `input`.
 */
function normalizeWithOffsetMap(input: string): { norm: string; map: number[] } {
  const chars: string[] = [];
  const map: number[] = [];
  let prevWasSpace = true;

  for (let i = 0; i < input.length; i++) {
    let ch = input[i];
    // Normalize smart quotes
    if (ch === '\u2018' || ch === '\u2019') ch = "'";
    else if (ch === '\u201c' || ch === '\u201d') ch = '"';
    else ch = ch.normalize('NFKC').toLowerCase();

    for (const c of ch) {
      const kept = /[a-z0-9.%₹-]/.test(c);
      if (kept) {
        chars.push(c);
        map.push(i);
        prevWasSpace = false;
      } else if (!prevWasSpace) {
        chars.push(' ');
        map.push(i);
        prevWasSpace = true;
      }
    }
  }

  while (chars.length > 0 && chars[chars.length - 1] === ' ') {
    chars.pop();
    map.pop();
  }

  return { norm: chars.join(''), map };
}

/**
 * Finds the exact contiguous passage in `sourceText` matching `quoteText`,
 * returning original character `[start, end]` offsets and rejecting partial word/number/unit cuts.
 */
export function findExactQuoteOffsets(sourceText: string, quoteText: string): QuoteOffsetMatch {
  const src = normalizeWithOffsetMap(sourceText);
  const q = normalizeWithOffsetMap(quoteText);

  if (!q.norm || q.norm.length < 12) {
    return { found: false, start: null, end: null, matchedSlice: null, partialBoundaryRejected: false };
  }

  let sawPartial = false;
  let searchFrom = 0;
  while (searchFrom <= src.norm.length - q.norm.length) {
    const idx = src.norm.indexOf(q.norm, searchFrom);
    if (idx === -1) break;

    const endNormIdx = idx + q.norm.length;
    const before = src.norm.slice(0, idx);
    const after = src.norm.slice(endNormIdx);

    // Reject splitting inside a word, number, decimal, or currency/unit token
    const badLeft = /[a-z0-9-]$|\d\.$/.test(before);
    const badRight = /^([a-z0-9%]|\.\d)/.test(after);
    const truncatedUnit = /\d$/.test(q.norm) && /^ (crores?|cr|lakhs?|lacs?|million|billion|thousand|percent|percentage|pp|bps|basis)\b/.test(after);

    if (badLeft || badRight || truncatedUnit) {
      sawPartial = true;
      searchFrom = idx + 1;
      continue;
    }

    const origStart = src.map[idx];
    const origLastChar = src.map[endNormIdx - 1];
    // Include trailing punctuation if quote ended with one in original text
    let origEnd = origLastChar + 1;
    while (origEnd < sourceText.length && /[.)%'"’”]/.test(sourceText[origEnd]) && quoteText.trimEnd().endsWith(sourceText[origEnd])) {
      origEnd++;
    }

    return {
      found: true,
      start: origStart,
      end: origEnd,
      matchedSlice: sourceText.slice(origStart, origEnd),
      partialBoundaryRejected: false,
    };
  }

  return {
    found: false,
    start: null,
    end: null,
    matchedSlice: null,
    partialBoundaryRejected: sawPartial,
  };
}
