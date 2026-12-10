import { describe, expect, it } from 'vitest';
import { chunkSpeechText, sanitizeSpeechText, VOICE_MAP } from '../lib/speech';

describe('speech briefing preparation', () => {
  it('removes markdown, source citation brackets and URLs', () => {
    const output = sanitizeSpeechText('## HDFCBANK rose 2.5% [DOC-HDFC-001]. Read https://example.com.');
    expect(output).not.toMatch(/\[DOC-/i);
    expect(output).not.toContain('https://');
    expect(output).not.toContain('#');
    expect(output).toContain('HDFCBANK');
    expect(output).toContain('2.5%');
  });

  it('expands financial shorthand without changing the magnitude', () => {
    const output = sanitizeSpeechText('RBI raised rates by 25 bps, revenue grew YoY and QoQ; value ₹1,250.');
    expect(output).toContain('25 basis points');
    expect(output).toContain('year on year');
    expect(output).toContain('quarter on quarter');
    expect(output).toContain('Rupees 1,250');
  });

  it('chunks long text at or below the provider limit', () => {
    const chunks = chunkSpeechText(`${'HDFCBANK revenue rose. '.repeat(80)}`, 450);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 450)).toBe(true);
  });

  it('defines eight Indian neural voice mappings', () => {
    expect(VOICE_MAP.en.female).toBe('en-IN-NeerjaNeural');
    expect(VOICE_MAP.en.male).toBe('en-IN-PrabhatNeural');
    expect(VOICE_MAP.hi.female).toBe('hi-IN-SwaraNeural');
    expect(VOICE_MAP.hi.male).toBe('hi-IN-MadhurNeural');
    expect(VOICE_MAP.kn.female).toBe('kn-IN-SapnaNeural');
    expect(VOICE_MAP.kn.male).toBe('kn-IN-GaganNeural');
    expect(VOICE_MAP.mr.female).toBe('mr-IN-AarohiNeural');
    expect(VOICE_MAP.mr.male).toBe('mr-IN-ManoharNeural');
  });
});
