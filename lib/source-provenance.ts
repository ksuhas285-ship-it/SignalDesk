import { lookupRegisteredSource } from './source-registry';

export function getApprovedPublisherHost(sourceUrl?: string): string | null {
  const result = lookupRegisteredSource(sourceUrl);
  if (!result.matched || !result.source || result.source.tier !== 3) return null;
  return result.host;
}
