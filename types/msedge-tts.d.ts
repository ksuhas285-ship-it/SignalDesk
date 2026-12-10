declare module 'msedge-tts' {
  export const OUTPUT_FORMAT: {
    readonly AUDIO_24KHZ_48KBITRATE_MONO_MP3: string;
  };
  export class MsEdgeTTS {
    constructor(options?: { connectionTimeoutMs?: number; synthesisTimeoutMs?: number });
    setMetadata(voice: string, format: string): Promise<void>;
    toStream(text: string, options?: { rate?: string }): Promise<{ audioStream: AsyncIterable<Uint8Array> }>;
    close?(): void;
  }
}
