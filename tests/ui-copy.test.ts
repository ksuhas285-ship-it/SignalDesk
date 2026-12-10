import { describe, expect, it } from 'vitest';
import { getUiText } from '../lib/ui-copy';

describe('localized institutional UI headings', () => {
  it('provides market, calibration, risk and security panel labels for all four languages', () => {
    for (const language of ['en', 'hi', 'kn', 'mr'] as const) {
      expect(getUiText(language, 'marketTitle').length).toBeGreaterThan(0);
      expect(getUiText(language, 'calibrationCurve').length).toBeGreaterThan(0);
      expect(getUiText(language, 'tailRiskStress').length).toBeGreaterThan(0);
      expect(getUiText(language, 'quarantineShield').length).toBeGreaterThan(0);
    }
  });

  it('keeps English labels stable and preserves technical market units', () => {
    expect(getUiText('en', 'rbiRate25')).toBe('RBI +25 bps');
    expect(getUiText('hi', 'rbiRate25')).toBe('RBI +25 bps');
    expect(getUiText('kn', 'crude15')).toBe('ಕ್ರೂಡ್ +15%');
    expect(getUiText('mr', 'fiiOutflow')).toBe('FII आउटफ्लो');
  });
});
