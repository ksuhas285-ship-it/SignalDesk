import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sanitizeSpeechText, splitSpeechChunks, VOICE_MAP, type SpeechSpeed, type VoiceGender } from '@/lib/speech';
import type { SupportedLanguage } from '@/lib/translate';
import { pruneRateLimitMap, readRequestTextLimited, RequestBodyTooLargeError } from '@/lib/read-body';


const schema = z.object({
  text: z.string().trim().min(1).max(12_000),
  language: z.enum(['en', 'hi', 'kn', 'mr']).default('en'),
  gender: z.enum(['female', 'male']).default('female'),
  speed: z.enum(['0.9', '1.0', '1.15']).default('1.0'),
});

const requestWindow = new Map<string, { count: number; resetAt: number }>();

export async function POST(request: Request) {
  const ip = (request.headers.get('x-forwarded-for') ?? 'unknown').split(',')[0].trim().slice(0, 64) || 'unknown';
  const now = Date.now();
  const bucket = requestWindow.get(ip);
  if (!bucket || bucket.resetAt <= now) { pruneRateLimitMap(requestWindow); requestWindow.set(ip, { count: 1, resetAt: now + 60_000 }); }
  else if (bucket.count >= 10) return NextResponse.json({ error: 'Voice synthesis rate limit reached. Retry shortly.' }, { status: 429 });
  else bucket.count += 1;
  try {
    const rawBody = await readRequestTextLimited(request, 64_000);
    let raw: unknown;
    try { raw = JSON.parse(rawBody); }
    catch { return NextResponse.json({ error: 'Request body must be valid JSON' }, { status: 400 }); }
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid speech request', details: parsed.error.flatten() }, { status: 400 });
    const { text, language, gender, speed } = parsed.data;
    const chunks = splitSpeechChunks(text);
    if (!chunks.length) return NextResponse.json({ error: 'No speakable text remains after sanitization' }, { status: 400 });

    // Loaded only on the server. The client never receives the package or its WebSocket credentials.
    const module = await import('msedge-tts') as unknown as {
      MsEdgeTTS: new (options?: { connectionTimeoutMs?: number; synthesisTimeoutMs?: number }) => {
        setMetadata: (voice: string, format: string) => Promise<void>;
        toStream: (text: string, options?: { rate?: string }) => Promise<{ audioStream: AsyncIterable<Uint8Array> }> | { audioStream: AsyncIterable<Uint8Array> };
        close?: () => void;
      };
      OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: string };
    };

    const voice = VOICE_MAP[language as SupportedLanguage][gender as VoiceGender];
    const tts = new module.MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 45_000 });
    const audioParts: Buffer[] = [];
    let totalBytes = 0;
    const synthesis = (async () => {
      await tts.setMetadata(voice, module.OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
      for (const chunk of chunks) {
        const rate = speed === '0.9' ? '-10%' : speed === '1.15' ? '+15%' : '0%';
        const result = await tts.toStream(chunk, { rate });
        for await (const data of result.audioStream) {
          const part = Buffer.from(data);
          totalBytes += part.length;
          if (totalBytes > 12 * 1024 * 1024) throw new Error('Generated audio exceeds the 12 MB response limit');
          audioParts.push(part);
        }
      }
    })();
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        synthesis,
        new Promise<never>((_, reject) => {
          deadline = setTimeout(() => {
            tts.close?.();
            reject(new Error('Neural voice synthesis exceeded the 70 second request deadline'));
          }, 70_000);
        }),
      ]);
    } finally {
      if (deadline) clearTimeout(deadline);
      tts.close?.();
    }

    if (!audioParts.length) throw new Error('Speech provider returned no audio');
    return new Response(Buffer.concat(audioParts), {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(totalBytes),
        'Cache-Control': 'private, max-age=3600',
        'X-SignalDesk-Voice': voice,
        'X-SignalDesk-Segments': String(chunks.length),
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: error.message }, { status: 413 });
    return NextResponse.json(
      { error: 'Neural voice synthesis unavailable', message: error instanceof Error ? error.message : 'Unknown synthesis error' },
      { status: 502 }
    );
  }
}
