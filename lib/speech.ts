export const VOICE_MAP = {
  en: { female: 'en-IN-NeerjaNeural', male: 'en-IN-PrabhatNeural', locale: 'en-IN' },
  hi: { female: 'hi-IN-SwaraNeural', male: 'hi-IN-MadhurNeural', locale: 'hi-IN' },
  kn: { female: 'kn-IN-SapnaNeural', male: 'kn-IN-GaganNeural', locale: 'kn-IN' },
  mr: { female: 'mr-IN-AarohiNeural', male: 'mr-IN-ManoharNeural', locale: 'mr-IN' },
} as const;
export type SpeechLanguage = keyof typeof VOICE_MAP;
export type VoiceGender = 'female' | 'male';

export function sanitizeSpeechText(input: string): string {
  return input
    .replace(/\[(?:DOC-)?[A-Z0-9][A-Z0-9-]{2,}\]/gi, ' cited source ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[`*_>#|]/g, ' ')
    .replace(/\b(bps?)\b/gi, 'basis points')
    .replace(/\bYoY\b/gi, 'year on year')
    .replace(/\bQoQ\b/gi, 'quarter on quarter')
    .replace(/₹\s?/g, 'Rupees ')
    .replace(/\$\s?/g, 'US dollars ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function chunkSpeechText(input: string, maxLength = 450): string[] {
  const text = sanitizeSpeechText(input);
  if (!text) return [];
  const sentences = text.match(/[^.!?।]+[.!?।]?/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
  const chunks: string[] = [];
  let current = '';
  for (const sentence of sentences) {
    if (sentence.length > maxLength) {
      if (current) { chunks.push(current); current = ''; }
      let remaining = sentence;
      while (remaining.length > maxLength) {
        let split = remaining.lastIndexOf(' ', maxLength);
        if (split < maxLength * 0.55) split = maxLength;
        chunks.push(remaining.slice(0, split).trim());
        remaining = remaining.slice(split).trim();
      }
      if (remaining) current = remaining;
      continue;
    }
    const next = current ? `${current} ${sentence}` : sentence;
    if (next.length > maxLength && current) {
      chunks.push(current);
      current = sentence;
    } else current = next;
  }
  if (current) chunks.push(current);
  return chunks;
}
