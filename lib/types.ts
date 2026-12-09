export type Tier = 1 | 2 | 3 | 4;

export type DocType = 'filing' | 'result' | 'fundamental' | 'price' | 'macro' | 'news' | 'sentiment' | 'social';

export type Doc = {
  doc_id: string;
  company: string | null;
  type: DocType;
  date: string;
  source: string;
  source_url?: string;
  provider?: string;
  retrieved_at?: string;
  published_at?: string;
  trust_tier: Tier;
  text: string;
};

export type Claim = {
  claim: string;
  doc_id: string;
  quote: string;
};

export type Verified = Claim & {
  ok: boolean;
  reason?: string;
};

export type FeedLabel = 'real' | 'rumour' | 'coordinated_hype' | 'injection' | 'unverified';

export type FeedVerdict = {
  label: FeedLabel;
  risk: number;
  flags: string[];
  reasons: string[];
  corroborated_by: string[];
  accepted: boolean;
  sanitized_context?: string;
  llm_quarantine_verdict?: {
    checked: boolean;
    escalated: boolean;
    reason?: string;
    mode: 'live' | 'safe';
  };
  trace: { step: string; result: string; ok: boolean }[];
};

export type ShockCategory = 'macro_event' | 'company_event' | 'rumour' | 'hype' | 'injection' | 'noise';

export type VerificationStep = {
  step: string;
  searched: string;
  found: string;
  verdict: string;
  ok: boolean;
};

export type WaterfallItem = {
  label: string;
  doc_id: string;
  delta_pp: number;
  track: 'committed' | 'conditional' | 'blocked';
  why: string;
};

export type Forecast = {
  company: string;
  horizon_weeks: 4;
  target: 'beat_index';
  p_prior: number;
  p_final: number;
  adjustments: { doc_id: string; delta: number; why: string }[];
  direction: 'outperform' | 'underperform' | 'neutral';
  confidence: 'low' | 'medium' | 'high';
  thesis: string;
  evidence: Verified[];
  red_flags: { doc_id: string; why: string }[];
  mode: 'live' | 'safe';
};

export type PriceBar = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};
