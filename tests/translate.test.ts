import { afterEach, describe, expect, it } from 'vitest';
import {
  assertProtectedTokenIntegrity,
  clearTranslationCache,
  getTranslationCacheSize,
  maskProtectedTokens,
  restoreProtectedTokens,
} from '../lib/translate';

afterEach(() => clearTranslationCache());

describe('multilingual translation protection', () => {
  it('masks citations, NSE tickers, currency and numeric tokens', () => {
    const source = 'RELIANCE and HDFCBANK moved 12.5%; repo rate changed by 25 bps. Value: ₹ 1,25,000 [DOC-RBI_001].';
    const { masked, tokens } = maskProtectedTokens(source);
    expect(masked).not.toContain('[DOC-RBI_001]');
    expect(masked).not.toContain('RELIANCE');
    expect(masked).not.toContain('12.5%');
    expect(masked).not.toContain('₹ 1,25,000');
    expect(tokens.size).toBeGreaterThanOrEqual(6);
  });

  it('restores every protected token byte-for-byte after a translation round trip', () => {
    const source = 'RELIANCE returned -12.5% after RBI changed repo rate by +25 bps. See [DOC-NSE-002].';
    const { masked, tokens } = maskProtectedTokens(source);
    const simulatedTranslation = `अनुवादित पाठ ${masked}`;
    const restored = restoreProtectedTokens(simulatedTranslation, tokens);
    for (const value of tokens.values()) expect(restored).toContain(value);
    expect(restored).toContain('[DOC-NSE-002]');
    expect(restored).toContain('-12.5%');
    expect(restored).toContain('+25 bps');
    expect(restored).toContain('RELIANCE');
  });

  it('rejects removed, duplicated, or reordered protected placeholders', () => {
    const { masked, tokens } = maskProtectedTokens('RELIANCE moved 12.5% [DOC-NSE-001] after RBI comments.');
    expect(() => assertProtectedTokenIntegrity(masked, tokens)).not.toThrow();
    const placeholders = [...tokens.keys()];
    const reordered = masked.replace(placeholders[0], '__TEMP__').replace(placeholders[1], placeholders[0]).replace('__TEMP__', placeholders[1]);
    expect(() => assertProtectedTokenIntegrity(reordered, tokens)).toThrow(/PROTECTED_TOKEN_INTEGRITY/);
    expect(() => assertProtectedTokenIntegrity(masked.replace(placeholders[0], ''), tokens)).toThrow(/PROTECTED_TOKEN_INTEGRITY/);
    expect(() => assertProtectedTokenIntegrity(masked.replace(placeholders[0], `${placeholders[0]} ${placeholders[0]}`), tokens)).toThrow(/PROTECTED_TOKEN_INTEGRITY/);
  });

  it('keeps the bounded cache empty until values are inserted by translation', () => {
    expect(getTranslationCacheSize()).toBe(0);
  });
});
