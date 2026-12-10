import { describe, expect, it } from 'vitest';
import { sanitizeSpeechText, splitSpeechChunks, VOICE_MAP } from '../lib/speech';

describe('neural briefing text preparation', () => {
  it('removes markdown and citation labels while retaining the spoken claim', () => {
    const result = sanitizeSpeechText('## Briefing\n**HDFCBANK** rose 12.5%. [DOC-RBI-001] See [source](https://example.com).');
    expect(result).not.toContain('##');
    expect(result).not.toContain('**');
    expect(result).not.toContain('[DOC-RBI-001]');
    expect(result).toContain('HDFCBANK');
    expect(result).toContain('12.5%');
  });

  it('expands market shorthand and avoids raw markup being spoken', () => {
    const result = sanitizeSpeechText('Revenue grew 5% YoY and 2% QoQ; RBI added 25 bps. ₹ 100 & <speak>risk</speak>');
    expect(result).toContain('year on year');
    expect(result).toContain('quarter on quarter');
    expect(result).toContain('25 basis points');
    expect(result).toContain('Rupees 100');
    expect(result).not.toContain('<speak>');
    expect(result).not.toContain('&');
  });


  it('does not split decimal percentages or ratios at the decimal point', () => {
    const chunks = splitSpeechChunks('Revenue grew 12.5% YoY. Profit margin rose 2.7% QoQ.');
    expect(chunks).toEqual(['Revenue grew 12.5% year on year. Profit margin rose 2.7% quarter on quarter.']);
  });

  it('removes raw URLs rather than speaking URL punctuation', () => {
    expect(sanitizeSpeechText('Read https://example.com/research?id=1 for details.')).toBe('Read for details.');
  });

  it('splits long text into chunks no longer than 450 characters', () => {
    const text = Array.from({ length: 90 }, (_, index) => `Sentence ${index + 1} explains a financial risk clearly.`).join(' ');
    const chunks = splitSpeechChunks(text);
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.length <= 450)).toBe(true);
  });

  it('splits a single oversized token without exceeding the chunk size', () => {
    const chunks = splitSpeechChunks('X'.repeat(1_200));
    expect(chunks.length).toBe(3);
    expect(chunks.every((chunk) => chunk.length <= 450)).toBe(true);
    expect(chunks.join('')).toBe('X'.repeat(1_200));
  });

  it('maps all requested Indian neural voices', () => {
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
