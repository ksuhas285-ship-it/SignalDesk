import { createRequire } from 'node:module';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { consumeRateLimit, readLimitedBody, requestClientKey, RequestBodyTooLargeError } from '@/lib/rate-limit';
import { chunkSpeechText, VOICE_MAP } from '@/lib/speech';

const RequestSchema = z.object({
  language: z.enum(['en', 'hi', 'kn', 'mr']),
  gender: z.enum(['female', 'male']).default('female'),
  speed: z.number().min(0.9).max(1.15).default(1),
  text: z.string().trim().min(1).max(2_400),
}).strict();

type EdgeTtsModule = {
  MsEdgeTTS: new (options?: { connectionTimeoutMs?: number; synthesisTimeoutMs?: number }) => {
    setMetadata(voice: string, format: string): Promise<void>;
    toStream(text: string, prosody?: { rate?: string }): Promise<{ audioStream: AsyncIterable<Uint8Array> }>;
  };
  OUTPUT_FORMAT: { AUDIO_24KHZ_48KBITRATE_MONO_MP3: string };
};

const require = createRequire(`${process.cwd()}/package.json`);
const packageName = ['msedge', 'tts'].join('-');

export async function POST(request: Request) {
  const rate = consumeRateLimit(`tts:${requestClientKey(request)}`, 8, 60_000);
  if (!rate.allowed) return NextResponse.json({ error: 'Speech synthesis rate limit exceeded' }, { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } });
  try {
    const raw = await readLimitedBody(request, 12_000);
    let body: unknown;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Malformed JSON' }, { status: 400 }); }
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: 'Invalid speech request', details: parsed.error.flatten() }, { status: 400 });

    let edge: EdgeTtsModule;
    try {
      edge = require(packageName) as EdgeTtsModule;
    } catch {
      return NextResponse.json({ error: 'Neural voice package is not installed. Run npm run install:voice; browser speech synthesis remains available.' }, { status: 503 });
    }

    const voice = VOICE_MAP[parsed.data.language][parsed.data.gender];
    const chunks = chunkSpeechText(parsed.data.text, 450);
    if (chunks.length === 0 || chunks.length > 8) return NextResponse.json({ error: 'Speech text must fit within eight synthesis chunks' }, { status: 413 });
    const audioParts: Uint8Array[] = [];
    const format = edge.OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3;
    for (const chunk of chunks) {
      const client = new edge.MsEdgeTTS({ connectionTimeoutMs: 10_000, synthesisTimeoutMs: 20_000 });
      await client.setMetadata(voice, format);
      const rateDelta = Math.round((parsed.data.speed - 1) * 100);
      const rate = rateDelta > 0 ? `+${rateDelta}%` : `${rateDelta}%`;
      const response = await client.toStream(chunk, { rate });
      for await (const part of response.audioStream) audioParts.push(new Uint8Array(part));
    }
    const totalBytes = audioParts.reduce((sum, part) => sum + part.byteLength, 0);
    if (!totalBytes || totalBytes > 8_000_000) return NextResponse.json({ error: 'Speech provider returned empty or oversized audio' }, { status: 502 });
    const audio = new Uint8Array(totalBytes);
    let offset = 0;
    for (const part of audioParts) { audio.set(part, offset); offset += part.byteLength; }
    return new Response(audio, {
      headers: {
        'Content-Type': 'audio/mpeg',
        'Content-Length': String(audio.byteLength),
        'Cache-Control': 'private, max-age=3600',
        'X-Voice-Name': voice,
        'X-RateLimit-Remaining': String(rate.remaining),
      },
    });
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) return NextResponse.json({ error: 'Speech payload too large' }, { status: 413 });
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Speech synthesis failed' }, { status: 502 });
  }
}
