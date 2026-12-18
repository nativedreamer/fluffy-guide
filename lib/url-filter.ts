import { load } from 'cheerio';
import type { ClassifiedLink, LinkBuckets } from './scan-types';

const AD_DOMAINS = new Set([
  'doubleclick.net', 'googlesyndication.com', 'googleadservices.com', 'adnxs.com',
  'adsrvr.org', 'taboola.com', 'outbrain.com', 'propellerads.com', 'popads.net',
  'adsterra.com', 'clickadu.com', 'trafficjunky.com'
]);
const TRACKING_DOMAINS = new Set([
  'google-analytics.com', 'analytics.google.com', 'facebook.com', 'connect.facebook.net',
  'pixel.mathtag.com', 'scorecardresearch.com', 'hotjar.com', 'segment.io'
]);
const SHORTENER_DOMAINS = new Set([
  'bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'buff.ly', 'is.gd', 'cutt.ly',
  'rb.gy', 'lnkd.in', 'shorturl.at'
]);
const TRACKING_PARAMS = /^(utm_.+|gclid|dclid|fbclid|msclkid|aff_id|affid|clickid|click_id|ref|referrer|campaign|source)$/i;
const REDIRECT_PARAMS = /^(url|u|target|redirect|dest|to|r|link|out|next)$/i;
const REDIRECT_PATH = /\/(out|go|redirect|click|aff|track)(\/|$)/i;

function hostMatches(host: string, domains: Set<string>) {
  return [...domains].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

function safeUrl(value: string, base?: string) {
  try {
    const url = new URL(value, base);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    return url;
  } catch {
    return null;
  }
}

function nestedTarget(url: URL) {
  for (const [key, value] of url.searchParams.entries()) {
    if (REDIRECT_PARAMS.test(key)) {
      const target = safeUrl(value);
      if (target) return target;
    }
  }
  return null;
}

export function classifyUrl(href: string, sourceUrl?: string): ClassifiedLink {
  const parsed = safeUrl(href, sourceUrl);
  if (!parsed) {
    return { href, normalized_url: null, category: 'invalid', unwrapped_url: null, reason: 'Not an HTTP or HTTPS URL.' };
  }

  const host = parsed.hostname.toLowerCase();
  const nested = nestedTarget(parsed);
  const isRedirect = Boolean(nested || REDIRECT_PATH.test(parsed.pathname));
  const baseResult = nested || parsed;
  const category = hostMatches(host, AD_DOMAINS)
    ? 'ad_network'
    : hostMatches(host, TRACKING_DOMAINS)
      ? 'tracking'
      : hostMatches(host, SHORTENER_DOMAINS)
        ? 'shortener'
        : isRedirect
          ? 'redirector'
          : 'content';

  for (const key of [...baseResult.searchParams.keys()]) {
    if (TRACKING_PARAMS.test(key)) baseResult.searchParams.delete(key);
  }
  baseResult.hash = '';
  const normalized = baseResult.toString();
  const unwrapped = nested ? normalized : null;
  const reason = category === 'content'
    ? 'Allowed content URL with tracking parameters removed.'
    : category === 'redirector'
      ? 'Quarantined redirect wrapper; target was unwrapped without fetching.'
      : category === 'shortener'
        ? 'Quarantined URL shortener; destination was not followed.'
        : category === 'ad_network'
          ? 'Dropped known advertising network URL.'
          : 'Dropped known tracking URL.';

  return { href, normalized_url: normalized, category, unwrapped_url: unwrapped, reason };
}

export function collectLinks(html: string, sourceUrl: string): { buckets: LinkBuckets; discovered_domains: string[] } {
  const $ = load(html);
  const buckets: LinkBuckets = { content: [], quarantined: [], dropped: [] };
  const seen = new Set<string>();
  const domains = new Set<string>();

  $('a[href]').each((_, node) => {
    const href = String($(node).attr('href') || '').trim();
    if (!href) return;
    const result = classifyUrl(href, sourceUrl);
    const key = result.normalized_url || `${result.category}:${href}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (result.normalized_url) {
      try { domains.add(new URL(result.normalized_url).hostname); } catch { /* invalid already classified */ }
    }
    if (result.category === 'content') buckets.content.push(result);
    else if (result.category === 'shortener' || result.category === 'redirector') buckets.quarantined.push(result);
    else buckets.dropped.push(result);
  });

  return { buckets, discovered_domains: [...domains].sort() };
}
