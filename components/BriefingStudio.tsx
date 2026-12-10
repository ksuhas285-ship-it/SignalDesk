'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Languages, Pause, Play, Volume2 } from 'lucide-react';
import type { FullAnalysisResult } from '@/lib/agents';
import type { SupportedLanguage } from '@/lib/translate';
import type { VoiceGender } from '@/lib/speech';

const LANGUAGES: { value: SupportedLanguage; label: string; locale: string }[] = [
  { value: 'en', label: 'English', locale: 'en-IN' },
  { value: 'hi', label: 'हिंदी', locale: 'hi-IN' },
  { value: 'kn', label: 'ಕನ್ನಡ', locale: 'kn-IN' },
  { value: 'mr', label: 'मराठी', locale: 'mr-IN' },
];
const CACHE_MAX_ENTRIES = 12;
const CACHE_MAX_BYTES = 20 * 1024 * 1024;
const audioCache = new Map<string, Blob>();
let audioCacheBytes = 0;

function hashText(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index++) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

const COPY: Record<
  SupportedLanguage,
  {
    title: string;
    subtitle: string;
    translate: string;
    voice: string;
    female: string;
    male: string;
    speed: string;
    play: string;
    stop: string;
  }
> = {
  en: {
    title: 'Investor Briefing',
    subtitle: 'Verified research summary with protected citations and numeric tokens',
    translate: 'Language',
    voice: 'Voice',
    female: 'Female',
    male: 'Male',
    speed: 'Speed',
    play: 'Play briefing',
    stop: 'Stop',
  },
  hi: {
    title: 'निवेशक ब्रीफिंग',
    subtitle: 'सत्यापित रिसर्च सारांश · स्रोत और संख्याएँ सुरक्षित हैं',
    translate: 'भाषा',
    voice: 'आवाज़',
    female: 'महिला',
    male: 'पुरुष',
    speed: 'गति',
    play: 'ब्रीफिंग सुनें',
    stop: 'रोकें',
  },
  kn: {
    title: 'ಹೂಡಿಕೆದಾರರ ಮಾಹಿತಿ',
    subtitle: 'ಪರಿಶೀಲಿಸಿದ ಸಂಶೋಧನಾ ಸಾರಾಂಶ · ಉಲ್ಲೇಖಗಳು ಮತ್ತು ಸಂಖ್ಯೆಗಳು ಬದಲಾಗುವುದಿಲ್ಲ',
    translate: 'ಭಾಷೆ',
    voice: 'ಧ್ವನಿ',
    female: 'ಮಹಿಳೆ',
    male: 'ಪುರುಷ',
    speed: 'ವೇಗ',
    play: 'ಬ್ರೀಫಿಂಗ್ ಕೇಳಿ',
    stop: 'ನಿಲ್ಲಿಸಿ',
  },
  mr: {
    title: 'गुंतवणूकदार माहिती',
    subtitle: 'सत्यापित संशोधन सारांश · संदर्भ आणि आकडे सुरक्षित आहेत',
    translate: 'भाषा',
    voice: 'आवाज',
    female: 'महिला',
    male: 'पुरुष',
    speed: 'वेग',
    play: 'माहिती ऐका',
    stop: 'थांबवा',
  },
};

function buildBriefing(analysis: FullAnalysisResult): string {
  const sections = [
    `${analysis.company_name} (${analysis.company}) research briefing.`,
    `Forecast direction: ${analysis.direction}. Probability of beating NIFTY 50 over four weeks: ${(
      analysis.p_final * 100
    ).toFixed(1)} percent. Forecast confidence: ${analysis.confidence}.`,
    analysis.thesis,
    analysis.plain_english_summary,
    ...analysis.debate.map(
      (turn) =>
        `${turn.agent}. ${turn.summary} ${turn.claims
          .map((claim) => `${claim.claim} [${claim.doc_id}]`)
          .join(' ')}`
    ),
    `Guardrail: ${analysis.guardrail_notice}`,
    'This is educational market research, not investment advice. Paper portfolio only. Past performance does not predict future results.',
  ];
  return sections.filter(Boolean).join('\n\n').slice(0, 6_000);
}

export default function BriefingStudio({ analysis }: { analysis: FullAnalysisResult }) {
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [gender, setGender] = useState<VoiceGender>('female');
  const [speed, setSpeed] = useState(1);
  const [translated, setTranslated] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [status, setStatus] = useState('');
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const speechRef = useRef<SpeechSynthesisUtterance | null>(null);
  const briefing = useMemo(() => buildBriefing(analysis), [analysis]);
  const displayedText = language === 'en' ? briefing : translated ?? briefing;
  const copy = COPY[language];

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      setTranslated(null);
      if (language === 'en') {
        setTranslating(false);
        return;
      }
      setTranslating(true);
      setStatus('Translating verified briefing…');
      fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, texts: [briefing] }),
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(`Translation unavailable (${response.status})`);
          return response.json() as Promise<{ translations: string[] }>;
        })
        .then((payload) => {
          if (cancelled) return;
          const value = payload.translations?.[0];
          if (typeof value !== 'string' || !value) throw new Error('Translation response was empty');
          setTranslated(value);
          setStatus(
            'Translation ready. Protected citations, tickers and numeric values were preserved.'
          );
        })
        .catch((error: unknown) => {
          if (!cancelled)
            setStatus(
              error instanceof Error
                ? error.message
                : 'Translation unavailable. English briefing remains available.'
            );
        })
        .finally(() => {
          if (!cancelled) setTranslating(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [briefing, language]);

  useEffect(
    () => () => {
      audioRef.current?.pause();
      window.speechSynthesis?.cancel();
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    },
    []
  );

  function stopPlayback() {
    audioRef.current?.pause();
    audioRef.current = null;
    window.speechSynthesis?.cancel();
    speechRef.current = null;
    setPlaying(false);
    setStatus('Playback stopped.');
  }

  function browserSpeechFallback(text: string) {
    if (!('speechSynthesis' in window))
      throw new Error('Browser speech synthesis is not supported in this browser.');
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    const locale = LANGUAGES.find((item) => item.value === language)?.locale ?? 'en-IN';
    const voices = window.speechSynthesis.getVoices();
    utterance.voice =
      voices.find((voice) => voice.lang.toLowerCase() === locale.toLowerCase()) ??
      voices.find((voice) => voice.lang.toLowerCase().startsWith(language)) ??
      null;
    utterance.lang = locale;
    utterance.rate = speed;
    utterance.onend = () => {
      setPlaying(false);
      setStatus('Browser voice briefing complete.');
    };
    utterance.onerror = () => {
      setPlaying(false);
      setStatus('Browser voice playback failed.');
    };
    speechRef.current = utterance;
    window.speechSynthesis.speak(utterance);
    setPlaying(true);
    setStatus(
      'Using browser speech synthesis fallback. Voice availability depends on the operating system.'
    );
  }

  async function startPlayback() {
    if (translating || !displayedText) return;
    stopPlayback();
    const key = `${language}|${gender}|${speed}|${hashText(displayedText)}`;
    try {
      let blob = audioCache.get(key);
      if (!blob) {
        setStatus('Generating neural voice briefing…');
        const response = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ language, gender, speed, text: displayedText.slice(0, 2_400) }),
        });
        if (!response.ok)
          throw new Error(
            (await response.json().catch(() => ({}))).error ??
              `Voice synthesis failed (${response.status})`
          );
        blob = await response.blob();
        if (blob.size <= CACHE_MAX_BYTES) {
          audioCache.set(key, blob);
          audioCacheBytes += blob.size;
        }
        while (audioCache.size > CACHE_MAX_ENTRIES || audioCacheBytes > CACHE_MAX_BYTES) {
          const oldest = audioCache.keys().next().value;
          if (!oldest) break;
          const previous = audioCache.get(oldest);
          if (previous) audioCacheBytes -= previous.size;
          audioCache.delete(oldest);
        }
      }
      const objectUrl = URL.createObjectURL(blob);
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = objectUrl;
      const audio = new Audio(objectUrl);
      audio.playbackRate = speed;
      audio.onended = () => {
        setPlaying(false);
        setStatus('Neural voice briefing complete.');
      };
      audio.onerror = () => {
        setPlaying(false);
        setStatus('Audio playback failed.');
      };
      audioRef.current = audio;
      await audio.play();
      setPlaying(true);
      setStatus('Playing Indian neural voice briefing.');
    } catch (error) {
      try {
        browserSpeechFallback(displayedText);
      } catch (fallbackError) {
        setStatus(
          `${error instanceof Error ? error.message : 'Neural voice unavailable'}; ${
            fallbackError instanceof Error ? fallbackError.message : 'browser voice unavailable'
          }`
        );
      }
    }
  }

  return (
    <section
      aria-label="Multilingual investor briefing and voice studio"
      className="pt-6 border-t border-sd-border space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold text-sd-text flex items-center gap-2">
            <Languages className="h-4 w-4 text-sd-info" aria-hidden="true" />
            {copy.title}
          </h2>
          <p className="mt-0.5 text-sm text-sd-muted">{copy.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor="briefing-language">
            {copy.translate}
          </label>
          <select
            id="briefing-language"
            value={language}
            onChange={(event) => {
              stopPlayback();
              setLanguage(event.target.value as SupportedLanguage);
            }}
            className="rounded-md border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs text-sd-text"
          >
            {LANGUAGES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="briefing-gender">
            {copy.voice}
          </label>
          <select
            id="briefing-gender"
            value={gender}
            onChange={(event) => setGender(event.target.value as VoiceGender)}
            className="rounded-md border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs text-sd-text"
          >
            <option value="female">{copy.female}</option>
            <option value="male">{copy.male}</option>
          </select>

          <label className="sr-only" htmlFor="briefing-speed">
            {copy.speed}
          </label>
          <select
            id="briefing-speed"
            value={speed}
            onChange={(event) => setSpeed(Number(event.target.value))}
            className="rounded-md border border-sd-border bg-sd-surface px-2.5 py-1.5 text-xs font-mono text-sd-text"
          >
            <option value="0.9">0.9×</option>
            <option value="1">1.0×</option>
            <option value="1.15">1.15×</option>
          </select>

          <button
            type="button"
            onClick={playing ? stopPlayback : startPlayback}
            disabled={translating}
            aria-label={playing ? copy.stop : copy.play}
            className="inline-flex items-center gap-1.5 rounded-md bg-sd-pos px-3 py-1.5 text-xs font-semibold text-sd-bg hover:bg-sd-pos/90 disabled:cursor-not-allowed disabled:opacity-50 transition"
          >
            {playing ? (
              <Pause size={14} aria-hidden="true" />
            ) : (
              <Play size={14} aria-hidden="true" />
            )}
            {playing ? copy.stop : copy.play}
          </button>
        </div>
      </div>

      <div
        className="max-h-64 overflow-y-auto whitespace-pre-wrap border-l-2 border-sd-border bg-sd-surface/60 px-4 py-3.5 text-sm leading-6 text-sd-text"
        lang={LANGUAGES.find((item) => item.value === language)?.locale}
      >
        {translating ? 'Translating the verified research briefing…' : displayedText}
      </div>

      <div
        className="flex items-center gap-2 text-xs text-sd-muted"
        aria-live="polite"
        aria-atomic="true"
      >
        <Volume2 size={13} aria-hidden="true" />
        <span>
          {status || 'Numbers, source IDs and market tickers are preserved during translation.'}
        </span>
      </div>
    </section>
  );
}
