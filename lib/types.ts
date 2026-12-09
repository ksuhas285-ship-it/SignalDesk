export type Tier = 1 | 2 | 3 | 4; // 1 filings/results/macro, 2 price-derived, 3 RSS news, 4 social

export type DocType = 'filing' | 'result' | 'transcript' | 'macro' | 'news' | 'social';

export type Doc = {
  doc_id: string;
  company: string | null;
  type: DocType;
  date: string;
  source: string;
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
  trace: { step: string; result: string; ok: boolean }[];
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