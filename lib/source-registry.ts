import type { SourceCategory, Tier } from './types';

export interface RegisteredSource {
  id: string;
  name: string;
  canonicalDomain: string;
  allowedHosts: string[];
  allowedUrlPatterns: RegExp[];
  sourceCategory: SourceCategory;
  tier: 1 | 3;
  expectedDocumentFormats: string[];
  identityVerificationProcedure: string;
  trustPolicy: string;
  supportedEventTypes: string[];
  issuerTicker?: string;
  parentOrganization?: string;
}

export const OFFICIAL_PRIMARY_REGISTRY: RegisteredSource[] = [
  {
    id: 'rbi',
    name: 'Reserve Bank of India (RBI)',
    canonicalDomain: 'rbi.org.in',
    allowedHosts: ['rbi.org.in', 'www.rbi.org.in'],
    allowedUrlPatterns: [
      /^\/scripts\/(bs_pressreleasedisplay|bs_viewcontent|notificationuser|bs_circularindexdisplay|publicationsview)/i,
      /^\/(commonman|pressreleases|notifications|notice|scripts)\//i,
      /^\/notice$/i,
    ],
    sourceCategory: 'regulator',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'application/pdf', 'application/xml', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + path allowlist + DNS public-IP check + visible text passage match',
    trustPolicy: 'Authoritative Indian central bank macro/policy primary source; subject to 14-day freshness window for live policy events.',
    supportedEventTypes: ['macro', 'rbi_policy', 'regulatory_circular'],
  },
  {
    id: 'sebi',
    name: 'Securities and Exchange Board of India (SEBI)',
    canonicalDomain: 'sebi.gov.in',
    allowedHosts: ['sebi.gov.in', 'www.sebi.gov.in'],
    allowedUrlPatterns: [
      /^\/(enforcement|legal|media|press-releases|reports-and-statistics|filings|sebi_data)\//i,
      /^\/notice$/i,
    ],
    sourceCategory: 'regulator',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'application/pdf', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + path allowlist + DNS public-IP check + exact passage & entity match',
    trustPolicy: 'Authoritative Indian securities regulator; required for regulatory enforcement/probe verification.',
    supportedEventTypes: ['filing', 'regulatory_order', 'enforcement'],
  },
  {
    id: 'nse',
    name: 'National Stock Exchange of India (NSE)',
    canonicalDomain: 'nseindia.com',
    allowedHosts: ['nseindia.com', 'www.nseindia.com', 'nsearchives.nseindia.com'],
    allowedUrlPatterns: [
      /^\/(corporates|companies-listing|market-data|get-quotes|content\/corporate|corporate)\//i,
      /^\/notice$/i,
    ],
    sourceCategory: 'exchange',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'application/xml', 'text/xml', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact exchange host allowlist + corporate/archive path pattern + exact issuer & passage match',
    trustPolicy: 'Authoritative Indian exchange filing endpoint for listed corporate disclosures and financial results.',
    supportedEventTypes: ['filing', 'result', 'corporate_announcement'],
  },
  {
    id: 'bse',
    name: 'BSE India (Bombay Stock Exchange)',
    canonicalDomain: 'bseindia.com',
    allowedHosts: ['bseindia.com', 'www.bseindia.com'],
    allowedUrlPatterns: [
      /^\/(xml-data|corporates|stock-share-price|markets|bseplus|downloads)\//i,
      /^\/notice$/i,
    ],
    sourceCategory: 'exchange',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'application/xml', 'text/xml', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact exchange host allowlist + corporate filing path pattern + exact issuer & passage match',
    trustPolicy: 'Authoritative Indian exchange filing endpoint for listed corporate disclosures and financial results.',
    supportedEventTypes: ['filing', 'result', 'corporate_announcement'],
  },
  {
    id: 'mca',
    name: 'Ministry of Corporate Affairs (MCA)',
    canonicalDomain: 'mca.gov.in',
    allowedHosts: ['mca.gov.in', 'www.mca.gov.in'],
    allowedUrlPatterns: [/^\/(content|Ministry|bin|mcafoportal)\//i, /^\/notice$/i],
    sourceCategory: 'regulator',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + DNS public-IP check + exact passage match',
    trustPolicy: 'Authoritative Indian corporate registry and statutory filings portal.',
    supportedEventTypes: ['filing', 'corporate_announcement'],
  },
  {
    id: 'pib',
    name: 'Press Information Bureau (Government of India)',
    canonicalDomain: 'pib.gov.in',
    allowedHosts: ['pib.gov.in', 'www.pib.gov.in'],
    allowedUrlPatterns: [/^\/(PressRelease|PressReleseDetail|newsite|indexd)/i, /^\/notice$/i],
    sourceCategory: 'regulator',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + DNS public-IP check + exact passage match',
    trustPolicy: 'Official Government of India press releases.',
    supportedEventTypes: ['macro', 'regulatory_circular'],
  },
  {
    id: 'nclt',
    name: 'National Company Law Tribunal (NCLT)',
    canonicalDomain: 'nclt.gov.in',
    allowedHosts: ['nclt.gov.in', 'www.nclt.gov.in'],
    allowedUrlPatterns: [/^\/(order-judgement|cause-list|case-status|sites\/default)\//i, /^\/notice$/i],
    sourceCategory: 'regulator',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + DNS public-IP check + exact passage match',
    trustPolicy: 'Authoritative insolvency and corporate adjudication tribunal.',
    supportedEventTypes: ['filing', 'enforcement'],
  },
  {
    id: 'cdsl',
    name: 'Central Depository Services (India) Ltd (CDSL)',
    canonicalDomain: 'cdslindia.com',
    allowedHosts: ['cdslindia.com', 'www.cdslindia.com'],
    allowedUrlPatterns: [/^\/(publications|downloads|common|corporate)\//i, /^\/notice$/i],
    sourceCategory: 'exchange',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + DNS public-IP check + exact passage match',
    trustPolicy: 'Authoritative Indian securities depository.',
    supportedEventTypes: ['filing'],
  },
  {
    id: 'nsdl',
    name: 'National Securities Depository Ltd (NSDL)',
    canonicalDomain: 'nsdl.co.in',
    allowedHosts: ['nsdl.co.in', 'www.nsdl.co.in'],
    allowedUrlPatterns: [/^\/(about|downloadables|circulars|publications)\//i, /^\/notice$/i],
    sourceCategory: 'exchange',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + exact host allowlist + DNS public-IP check + exact passage match',
    trustPolicy: 'Authoritative Indian securities depository.',
    supportedEventTypes: ['filing'],
  },
  // Official Corporate Investor Relations Endpoints
  {
    id: 'ir-tcs',
    name: 'Tata Consultancy Services Investor Relations',
    canonicalDomain: 'tcs.com',
    allowedHosts: ['tcs.com', 'www.tcs.com'],
    allowedUrlPatterns: [/^\/(investor-relations|who-we-are\/newsroom)\//i],
    sourceCategory: 'corporate_ir',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + issuer IR domain & path allowlist + issuer ticker match + exact passage match',
    trustPolicy: 'Official issuer IR disclosures for TCS only.',
    supportedEventTypes: ['filing', 'result', 'transcript'],
    issuerTicker: 'TCS',
  },
  {
    id: 'ir-reliance',
    name: 'Reliance Industries Investor Relations',
    canonicalDomain: 'ril.com',
    allowedHosts: ['ril.com', 'www.ril.com'],
    allowedUrlPatterns: [/^\/(investors|media|press-releases)\//i],
    sourceCategory: 'corporate_ir',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + issuer IR domain & path allowlist + issuer ticker match + exact passage match',
    trustPolicy: 'Official issuer IR disclosures for RELIANCE only.',
    supportedEventTypes: ['filing', 'result', 'transcript'],
    issuerTicker: 'RELIANCE',
  },
  {
    id: 'ir-hdfcbank',
    name: 'HDFC Bank Investor Relations',
    canonicalDomain: 'hdfcbank.com',
    allowedHosts: ['hdfcbank.com', 'www.hdfcbank.com'],
    allowedUrlPatterns: [/^\/(personal\/about-us\/investor-relations|aboutus\/investor-relations|investor-relations)\//i],
    sourceCategory: 'corporate_ir',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + issuer IR domain & path allowlist + issuer ticker match + exact passage match',
    trustPolicy: 'Official issuer IR disclosures for HDFCBANK only.',
    supportedEventTypes: ['filing', 'result', 'transcript'],
    issuerTicker: 'HDFCBANK',
  },
  {
    id: 'ir-infosys',
    name: 'Infosys Investor Relations',
    canonicalDomain: 'infosys.com',
    allowedHosts: ['infosys.com', 'www.infosys.com'],
    allowedUrlPatterns: [/^\/(investors|newsroom\/press-releases)\//i],
    sourceCategory: 'corporate_ir',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + issuer IR domain & path allowlist + issuer ticker match + exact passage match',
    trustPolicy: 'Official issuer IR disclosures for INFY only.',
    supportedEventTypes: ['filing', 'result', 'transcript'],
    issuerTicker: 'INFY',
  },
  {
    id: 'ir-icicibank',
    name: 'ICICI Bank Investor Relations',
    canonicalDomain: 'icicibank.com',
    allowedHosts: ['icicibank.com', 'www.icicibank.com'],
    allowedUrlPatterns: [/^\/(about-us\/investor-relations|investor-relations)\//i],
    sourceCategory: 'corporate_ir',
    tier: 1,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + issuer IR domain & path allowlist + issuer ticker match + exact passage match',
    trustPolicy: 'Official issuer IR disclosures for ICICIBANK only.',
    supportedEventTypes: ['filing', 'result', 'transcript'],
    issuerTicker: 'ICICIBANK',
  },
];

export const APPROVED_SECONDARY_REGISTRY: RegisteredSource[] = [
  {
    id: 'reuters',
    name: 'Reuters',
    canonicalDomain: 'reuters.com',
    allowedHosts: ['reuters.com', 'www.reuters.com'],
    allowedUrlPatterns: [/^\/(world|business|markets|technology|sustainability)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only; cannot override primary filings or independently confirm severe allegations.',
    supportedEventTypes: ['news'],
    parentOrganization: 'Thomson Reuters',
  },
  {
    id: 'moneycontrol',
    name: 'Moneycontrol',
    canonicalDomain: 'moneycontrol.com',
    allowedHosts: ['moneycontrol.com', 'www.moneycontrol.com'],
    allowedUrlPatterns: [/^\/(news|markets|india|business)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only (Network18 group).',
    supportedEventTypes: ['news'],
    parentOrganization: 'Network18 Media & Investments',
  },
  {
    id: 'economictimes',
    name: 'The Economic Times',
    canonicalDomain: 'economictimes.indiatimes.com',
    allowedHosts: ['economictimes.indiatimes.com', 'www.economictimes.indiatimes.com'],
    allowedUrlPatterns: [/^\/(markets|industry|news|tech|wealth)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only (Bennett, Coleman & Co. Ltd.).',
    supportedEventTypes: ['news'],
    parentOrganization: 'Bennett, Coleman & Co. Ltd.',
  },
  {
    id: 'livemint',
    name: 'Mint (Livemint)',
    canonicalDomain: 'livemint.com',
    allowedHosts: ['livemint.com', 'www.livemint.com'],
    allowedUrlPatterns: [/^\/(market|companies|industry|news|economy|money)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only (HT Media).',
    supportedEventTypes: ['news'],
    parentOrganization: 'HT Media',
  },
  {
    id: 'business-standard',
    name: 'Business Standard',
    canonicalDomain: 'business-standard.com',
    allowedHosts: ['business-standard.com', 'www.business-standard.com'],
    allowedUrlPatterns: [/^\/(markets|companies|economy|finance|industry|article)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only.',
    supportedEventTypes: ['news'],
    parentOrganization: 'Business Standard Pvt. Ltd.',
  },
  {
    id: 'cnbctv18',
    name: 'CNBC-TV18',
    canonicalDomain: 'cnbctv18.com',
    allowedHosts: ['cnbctv18.com', 'www.cnbctv18.com'],
    allowedUrlPatterns: [/^\/(market|business|finance|economy|earnings)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only (Network18 group — not independent from Moneycontrol).',
    supportedEventTypes: ['news'],
    parentOrganization: 'Network18 Media & Investments',
  },
  {
    id: 'ndtvprofit',
    name: 'NDTV Profit',
    canonicalDomain: 'ndtvprofit.com',
    allowedHosts: ['ndtvprofit.com', 'www.ndtvprofit.com'],
    allowedUrlPatterns: [/^\/(markets|business|quarterly-earnings|economy|law-and-policy)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only.',
    supportedEventTypes: ['news'],
    parentOrganization: 'AMG Media Networks',
  },
  {
    id: 'hindubusinessline',
    name: 'The Hindu BusinessLine',
    canonicalDomain: 'thehindubusinessline.com',
    allowedHosts: ['thehindubusinessline.com', 'www.thehindubusinessline.com'],
    allowedUrlPatterns: [/^\/(markets|companies|economy|money-and-banking|info-tech)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only.',
    supportedEventTypes: ['news'],
    parentOrganization: 'The Hindu Group',
  },
  {
    id: 'financialexpress',
    name: 'Financial Express',
    canonicalDomain: 'financialexpress.com',
    allowedHosts: ['financialexpress.com', 'www.financialexpress.com'],
    allowedUrlPatterns: [/^\/(market|business|economy|money|industry)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only.',
    supportedEventTypes: ['news'],
    parentOrganization: 'Indian Express Group',
  },
  {
    id: 'bloomberg',
    name: 'Bloomberg',
    canonicalDomain: 'bloomberg.com',
    allowedHosts: ['bloomberg.com', 'www.bloomberg.com'],
    allowedUrlPatterns: [/^\/(news|markets|opinion|economics)\//i],
    sourceCategory: 'secondary_news',
    tier: 3,
    expectedDocumentFormats: ['text/html', 'text/plain'],
    identityVerificationProcedure: 'HTTPS TLS + approved publisher host + publication date + primary corroboration required',
    trustPolicy: 'Secondary news context only.',
    supportedEventTypes: ['news'],
    parentOrganization: 'Bloomberg L.P.',
  },
];

export const ALL_REGISTERED_SOURCES: RegisteredSource[] = [
  ...OFFICIAL_PRIMARY_REGISTRY,
  ...APPROVED_SECONDARY_REGISTRY,
];

export interface RegistryLookupResult {
  matched: boolean;
  source: RegisteredSource | null;
  host: string | null;
  tier: Tier;
  pathMatched: boolean;
  reason: string;
}

/**
 * Strictly validates a URL against the centralized source registry.
 * Never trusts arbitrary subdomains; rejects HTTP, credentials, non-standard ports, and IP literals.
 */
export function lookupRegisteredSource(sourceUrl?: string | null, opts?: { requirePathMatch?: boolean }): RegistryLookupResult {
  if (!sourceUrl || typeof sourceUrl !== 'string') {
    return { matched: false, source: null, host: null, tier: 4, pathMatched: false, reason: 'Missing source URL' };
  }
  try {
    const parsed = new URL(sourceUrl);
    if (parsed.protocol !== 'https:') {
      return { matched: false, source: null, host: parsed.hostname.toLowerCase(), tier: 4, pathMatched: false, reason: 'Only HTTPS source URLs are permitted' };
    }
    if (parsed.username || parsed.password || parsed.port) {
      return { matched: false, source: null, host: parsed.hostname.toLowerCase(), tier: 4, pathMatched: false, reason: 'Source URL must not contain credentials or custom ports' };
    }
    const host = parsed.hostname.toLowerCase();
    // Reject IP literals (IPv4 or IPv6)
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost') {
      return { matched: false, source: null, host, tier: 4, pathMatched: false, reason: 'IP-literal and localhost URLs are forbidden' };
    }

    const entry = ALL_REGISTERED_SOURCES.find((item) => item.allowedHosts.includes(host));
    if (!entry) {
      return { matched: false, source: null, host, tier: 4, pathMatched: false, reason: `Domain '${host}' is not in the registered source allowlist` };
    }

    const pathMatched = entry.allowedUrlPatterns.some((pattern) => pattern.test(parsed.pathname));
    if (opts?.requirePathMatch && !pathMatched) {
      return {
        matched: false,
        source: entry,
        host,
        tier: 4,
        pathMatched: false,
        reason: `URL path '${parsed.pathname}' does not match an allowed disclosure/article path for ${entry.name}`,
      };
    }

    return {
      matched: true,
      source: entry,
      host,
      tier: entry.tier,
      pathMatched,
      reason: `Registered ${entry.sourceCategory} source (${entry.name})`,
    };
  } catch {
    return { matched: false, source: null, host: null, tier: 4, pathMatched: false, reason: 'Malformed source URL' };
  }
}
