import type { SupportedLanguage } from './translate';

export type VoiceGender = 'female' | 'male';
export type SpeechSpeed = '0.9' | '1.0' | '1.15';

export const VOICE_MAP: Record<SupportedLanguage, Record<VoiceGender, string>> = {
  en: { female: 'en-IN-NeerjaNeural', male: 'en-IN-PrabhatNeural' },
  hi: { female: 'hi-IN-SwaraNeural', male: 'hi-IN-MadhurNeural' },
  kn: { female: 'kn-IN-SapnaNeural', male: 'kn-IN-GaganNeural' },
  mr: { female: 'mr-IN-AarohiNeural', male: 'mr-IN-ManoharNeural' },
};

export function sanitizeSpeechText(value: string): string {
  return value
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/https?:\/\/\S+|www\.\S+/gi, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[DOC-[A-Z0-9_-]+\]/gi, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]*>/g, ' ')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_~>|]/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/[<>]/g, ' ')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ')
    .replace(/\bbps\b/gi, 'basis points')
    .replace(/\bYoY\b/gi, 'year on year')
    .replace(/\bQoQ\b/gi, 'quarter on quarter')
    .replace(/₹\s?(?=\d)/g, 'Rupees ')
    .replace(/\s+([,.;!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function splitSpeechChunks(value: string, maxChars = 450): string[] {
  const text = sanitizeSpeechText(value);
  if (!text) return [];
  // Split on sentence punctuation, but never on a decimal point (for example, 12.5%).
  const sentences: string[] = [];
  let sentenceStart = 0;
  for (let index = 0; index < text.length; index += 1) {
    const punctuation = text[index];
    if (punctuation !== '.' && punctuation !== '!' && punctuation !== '?' && punctuation !== '।') continue;
    if (punctuation === '.' && /\d/.test(text[index - 1] ?? '') && /\d/.test(text[index + 1] ?? '')) continue;
    if (index + 1 < text.length && !/\s/.test(text[index + 1])) continue;
    const sentence = text.slice(sentenceStart, index + 1).trim();
    if (sentence) sentences.push(sentence);
    sentenceStart = index + 1;
    while (sentenceStart < text.length && /\s/.test(text[sentenceStart])) sentenceStart += 1;
  }
  const remainder = text.slice(sentenceStart).trim();
  if (remainder) sentences.push(remainder);
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current) chunks.push(current);
    if (sentence.length <= maxChars) {
      current = sentence;
    } else {
      const words = sentence.split(/\s+/);
      current = '';
      for (const word of words) {
        if (word.length > maxChars) {
          if (current) chunks.push(current);
          current = '';
          for (let offset = 0; offset < word.length; offset += maxChars) {
            const part = word.slice(offset, offset + maxChars);
            if (part.length === maxChars) chunks.push(part);
            else current = part;
          }
          continue;
        }
        const next = current ? `${current} ${word}` : word;
        if (next.length > maxChars && current) {
          chunks.push(current);
          current = word;
        } else {
          current = next;
        }
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
