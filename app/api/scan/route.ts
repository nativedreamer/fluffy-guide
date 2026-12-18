import { NextResponse } from 'next/server';
import { collectLinks } from '@/lib/url-filter';
import { extractFreeTips } from '@/lib/free-tips-extractor';
import { getScanStore } from '@/lib/scan-store';
import type { LinkBuckets, PageResult, ScanResult } from '@/lib/scan-types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_SEEDS = 5;
const MAX_APPROVED_DOMAINS = 20;
const TIMEOUT_MS = 10_000;
const MIN_DOMAIN_GAP_MS = 800;
const USER_AGENT = 'TipHarvest/1.0 (+https://vercel.com; free-tip section scanner)';

type CrawlTarget = { url: string; depth: 0 | 1; crawledFrom?: string };

function validHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  try { return ['http:', 'https:'].includes(new URL(value).protocol); } catch { return false; }
}

function emptyBuckets(): LinkBuckets {
  return { content: [], quarantined: [], dropped: [] };
}

function hostname(value: string) {
  try { return new URL(value).hostname.toLowerCase(); } catch { return ''; }
}

function domainApproved(url: string, approvedDomains: Set<string>) {
  const host = hostname(url);
  return Boolean(host) && [...approvedDomains].some((domain) => host === domain || host.endsWith(`.${domain}`));
}

async function waitForDomain(hostLastRequest: Map<string, number>, url: string) {
  const host = hostname(url);
  const elapsed = Date.now() - (hostLastRequest.get(host) || 0);
  if (elapsed < MIN_DOMAIN_GAP_MS) await new Promise((resolve) => setTimeout(resolve, MIN_DOMAIN_GAP_MS - elapsed));
  hostLastRequest.set(host, Date.now());
}

async function fetchHtml(url: string, hostLastRequest: Map<string, number>) {
  await waitForDomain(hostLastRequest, url);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: { accept: 'text/html,application/xhtml+xml', 'user-agent': USER_AGENT }
    });
    const html = await response.text();
    if (response.status === 429) return { html: '', status: 'fetch_failed' as const, error: 'Source rate-limited the scanner (HTTP 429); no retry was attempted.' };
    if (response.status === 401 || response.status === 403 || response.status === 451) {
      return { html: '', status: 'blocked' as const, error: `Source returned HTTP ${response.status}.` };
    }
    if (!response.ok) return { html: '', status: 'fetch_failed' as const, error: `Source returned HTTP ${response.status}.` };
    return { html, status: 'ok' as const, error: null };
  } catch (error) {
    const reason = error instanceof Error && error.name === 'AbortError' ? 'Request timed out after 10 seconds.' : error instanceof Error ? error.message : 'Unknown fetch error.';
    return { html: '', status: 'fetch_failed' as const, error: reason };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithOptionalHeadless(url: string, html: string) {
  if (html || !process.env.HEADLESS_FETCH_URL) return { html, usedHeadless: false, error: null as string | null };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(process.env.HEADLESS_FETCH_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        ...(process.env.HEADLESS_FETCH_TOKEN ? { authorization: `Bearer ${process.env.HEADLESS_FETCH_TOKEN}` } : {})
      },
      body: JSON.stringify({ url })
    });
    if (!response.ok) return { html: '', usedHeadless: true, error: `Headless fetch returned HTTP ${response.status}.` };
    const payload = await response.json() as { html?: string };
    return { html: typeof payload.html === 'string' ? payload.html : '', usedHeadless: true, error: null };
  } catch (error) {
    return { html: '', usedHeadless: true, error: error instanceof Error ? error.message : 'Headless fetch failed.' };
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const started = new Date().toISOString();
  let body: unknown;
  try { body = await request.json(); } catch { body = null; }
  const rawBody = body && typeof body === 'object' ? body as { seedUrls?: unknown; approvedDomains?: unknown } : {};
  const rawSeeds = rawBody.seedUrls;
  const rawApprovedDomains = rawBody.approvedDomains;
  const seedUrls = Array.isArray(rawSeeds) ? rawSeeds.filter(validHttpUrl).map((url) => url.trim()) : [];
  const approvedDomains = Array.isArray(rawApprovedDomains)
    ? rawApprovedDomains.filter((domain): domain is string => typeof domain === 'string' && /^[a-z0-9.-]+$/i.test(domain.trim())).map((domain) => domain.trim().toLowerCase())
    : [];
  const invalidApprovedDomains = rawApprovedDomains !== undefined && (!Array.isArray(rawApprovedDomains) || approvedDomains.length !== rawApprovedDomains.length);
  if (!Array.isArray(rawSeeds) || seedUrls.length === 0 || seedUrls.length > MAX_SEEDS || seedUrls.length !== rawSeeds.length || approvedDomains.length > MAX_APPROVED_DOMAINS || invalidApprovedDomains) {
    return NextResponse.json({
      run_summary: { pages_scanned: 0, tips_extracted: 0, duplicates_skipped: 0, quarantined_links: 0, errors: 1, started_at: started, finished_at: new Date().toISOString() },
      tips: [], link_buckets: emptyBuckets(), discovered_domains: [], errors: [{ source_url: '', status: 'invalid_input', reason: `Provide 1-${MAX_SEEDS} valid HTTP(S) seedUrls and at most ${MAX_APPROVED_DOMAINS} valid approvedDomains.` }], pages: []
    } satisfies ScanResult, { status: 400 });
  }

  const pages: PageResult[] = [];
  const allTips = [] as PageResult['tips'];
  const linkBuckets = emptyBuckets();
  const discovered = new Set<string>();
  const errors: ScanResult['errors'] = [];
  const approved = new Set(approvedDomains);
  const hostLastRequest = new Map<string, number>();
  const queue: CrawlTarget[] = [...new Set(seedUrls)].map((url) => ({ url, depth: 0 }));
  const queued = new Set(queue.map((target) => target.url));
  let duplicatesSkipped = 0;

  while (queue.length) {
    const target = queue.shift()!;
    const fetched = await fetchHtml(target.url, hostLastRequest);
    const headless = fetched.status === 'ok' ? await fetchWithOptionalHeadless(target.url, fetched.html) : { html: '', usedHeadless: false, error: null };
    const html = headless.html || fetched.html;
    const links = html ? collectLinks(html, target.url) : { buckets: emptyBuckets(), discovered_domains: [] };
    const linkCounts = Object.keys(linkBuckets) as Array<keyof LinkBuckets>;
    for (const bucket of linkCounts) linkBuckets[bucket].push(...links.buckets[bucket]);
    links.discovered_domains.forEach((domain) => discovered.add(domain));

    let pageStatus: PageResult['status'] = fetched.status;
    let error = fetched.error;
    let tips: PageResult['tips'] = [];
    let requiresJs = false;
    if (html && fetched.status === 'ok') {
      tips = extractFreeTips(html, target.url);
      if (!tips.length) {
        pageStatus = 'no_free_tips';
        error = headless.usedHeadless ? 'No matching free-tip section was found after headless rendering.' : 'No matching free-tip section was found in the fetched HTML.';
        requiresJs = !headless.usedHeadless;
        if (requiresJs && !process.env.HEADLESS_FETCH_URL) pageStatus = 'requires_js_rendering';
      }
    } else if (fetched.status === 'ok' && headless.error) {
      pageStatus = 'requires_js_rendering';
      error = headless.error;
      requiresJs = true;
    }
    if (pageStatus !== 'ok') errors.push({ source_url: target.url, status: pageStatus, reason: error || 'No free tips found.' });

    const seenIds = new Set(allTips.map((tip) => tip.id));
    const uniqueTips = tips.filter((tip) => {
      if (seenIds.has(tip.id)) { duplicatesSkipped += 1; return false; }
      seenIds.add(tip.id); return true;
    });
    allTips.push(...uniqueTips);
    pages.push({ source_url: target.url, status: pageStatus, tips: uniqueTips, links: links.buckets, discovered_domains: links.discovered_domains, error, depth: target.depth, ...(target.crawledFrom ? { crawled_from: target.crawledFrom } : {}), ...(requiresJs ? { requires_js_rendering: true } : {}) });

    if (target.depth === 0 && approved.size) {
      for (const link of links.buckets.content) {
        const nextUrl = link.normalized_url;
        if (!nextUrl || queued.has(nextUrl) || !domainApproved(nextUrl, approved)) continue;
        queued.add(nextUrl);
        queue.push({ url: nextUrl, depth: 1, crawledFrom: target.url });
      }
    }
  }

  const finished = new Date().toISOString();
  const result: ScanResult = {
    run_summary: { pages_scanned: pages.length, tips_extracted: allTips.length, duplicates_skipped: duplicatesSkipped, quarantined_links: linkBuckets.quarantined.length, errors: errors.length, started_at: started, finished_at: finished },
    tips: allTips,
    link_buckets: linkBuckets,
    discovered_domains: [...discovered].sort(),
    errors,
    pages
  };
  await getScanStore().setLatest(result);
  return NextResponse.json(result, { status: 200, headers: { 'Cache-Control': 'no-store' } });
}
