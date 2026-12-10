// Checks a quote against the full source sentence it was cut from.
const canon = (s: string) => s.normalize('NFKC')
  .replace(/(\d),(?=\d)/g, '$1')            // 5,000 -> 5000
  .replace(/\((\d+(?:\.\d+)?)\)/g, '-$1')   // (500) -> -500
  .toLowerCase().replace(/[^a-z0-9.%₹\s-]/g, ' ').replace(/\s+/g, ' ').trim().replace(/\.$/, '');

// Qualifiers that change meaning if the quote or claim loses them.
const GUARDED: [string, RegExp][] = [
  ['NEGATION', /\b(not|no|never|denied|denies)\b/i],
  ['HEDGE', /\b(may|might|could|expects?|expected|forecasts?|estimates?|estimated|alleged(ly)?|rumou?r(ed)?)\b/i],
];
const EXCLUSIVE: [RegExp, RegExp][] = [
  [/\bquarter(ly)?\b|\bQ[1-4]/i, /\bannual\b|\bfull[- ]year\b/i],
  [/\bstandalone\b/i, /\bconsolidated\b/i],
];

export function checkQuoteContext(claim: string, quote: string, source: string): string | null {
  const q = canon(quote);
  let sawPartial = false;
  for (const sentence of source.split(/(?<=[.!?।])\s+(?=[A-Z₹])|\n+/)) {
    const s = canon(sentence);
    for (let i = s.indexOf(q); i >= 0; i = s.indexOf(q, i + 1)) {
      const before = s.slice(0, i), after = s.slice(i + q.length);
      if (/[a-z0-9-]$|\d\.$/.test(before) || /^([a-z0-9%]|\.\d)/.test(after)) { sawPartial = true; continue; }
      if (/\d$/.test(q) && /^ (crores?|cr|lakhs?|million|billion|thousand|percent|percentage|bps|basis)\b/.test(after)) {
        return 'UNIT_TRUNCATED: quote cuts off the unit that follows the number';
      }
      for (const [name, re] of GUARDED) {
        if (re.test(sentence) && !re.test(claim)) return `${name}_OMITTED: source sentence is qualified but the claim is not`;
      }
      for (const [a, b] of EXCLUSIVE) {
        if ((a.test(claim) && b.test(sentence)) || (b.test(claim) && a.test(sentence))) return 'PERIOD_OR_BASIS_MISMATCH';
      }
      return null;
    }
  }
  // Quotes spanning several sentences were already matched against the whole document.
  return sawPartial || /\(\d/.test(source) ? 'PARTIAL_TOKEN_MATCH: quote splits a word or number' : null;
}
