import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import type { TipRecord } from './scan-types';

type ElementNode = any;

const FREE_MARKERS = /free\s+(tips?|picks?|predictions?)|today['’]?s\s+free|daily\s+free/i;
const PAID_MARKERS = /vip|premium|paid|subscription|fixed|buy|login|members?\s+only/i;

function clean(value: string) {
  return value.replace(/\s+/g, ' ').trim();
}

function headingFor($: ReturnType<typeof load>, node: ElementNode) {
  const current = $(node);
  const heading = current.is('h1,h2,h3,h4') ? current.text() : current.find('h1,h2,h3,h4').first().text();
  if (heading && FREE_MARKERS.test(clean(heading))) return clean(heading);
  const parentHeading = current.parents('section,article,div,table').first().find('h1,h2,h3,h4').first().text();
  return clean(parentHeading) || 'Free tips';
}

function hasPaidContext($: ReturnType<typeof load>, node: ElementNode) {
  const current = $(node);
  const attrs = [current.attr('id'), current.attr('class'), current.attr('aria-label')].filter(Boolean).join(' ');
  const ancestorAttrs = current.parents('section,article,div,table').slice(0, 3).toArray().map((parent) => {
    const item = $(parent);
    return [item.attr('id'), item.attr('class'), item.attr('aria-label')].filter(Boolean).join(' ');
  }).join(' ');
  return PAID_MARKERS.test(`${attrs} ${ancestorAttrs}`);
}

function parseFields(rawText: string) {
  const fixture = rawText.match(/\b[A-Z][\p{L}\d.'’' -]{1,40}\s+(?:vs\.?|v\.?|[-–])\s+[A-Z][\p{L}\d.'’' -]{1,40}\b/u)?.[0] || null;
  const pick = rawText.match(/(?:pick|prediction|tip)\s*[:\-]\s*([^|;.\n]+?)(?=\s*[—-]\s*(?:odds?|price)\b|$)/i)?.[1]?.trim() || null;
  const odds = rawText.match(/(?:odds?|price)\s*[:\-]?\s*(\d+(?:\.\d+)?)/i)?.[1] || null;
  return { fixture, pick, odds };
}

export function extractFreeTips(html: string, sourceUrl: string, scrapedAt = new Date().toISOString()): TipRecord[] {
  const $ = load(html);
  const records: TipRecord[] = [];
  const seen = new Set<string>();
  const candidates: ElementNode[] = [];

  $('h1,h2,h3,h4,section,article,div,table').each((_, node) => {
    const current = $(node);
    if (current.is('h1,h2,h3,h4') && current.parents('section,article,div,table').first().length) return;
    const attrs = [current.attr('id'), current.attr('class'), current.attr('aria-label')].filter(Boolean).join(' ');
    const heading = current.is('h1,h2,h3,h4') ? current.text() : current.find('h1,h2,h3,h4').first().text();
    const context = `${attrs} ${heading} ${current.text().slice(0, 800)}`;
    if (FREE_MARKERS.test(context) && !hasPaidContext($, node)) candidates.push(node);
  });

  for (const node of candidates) {
    const rawText = clean($(node).text());
    if (rawText.length < 8) continue;
    const normalized = `${sourceUrl}\n${rawText.toLowerCase()}`;
    const id = createHash('sha256').update(normalized).digest('hex');
    if (seen.has(id)) continue;
    seen.add(id);
    const sectionHeading = headingFor($, node);
    const fieldText = rawText.replace(sectionHeading, '').trim();
    const fields = parseFields(fieldText);
    records.push({
      id,
      source_url: sourceUrl,
      scraped_at: scrapedAt,
      section_heading: sectionHeading,
      raw_text: rawText,
      ...fields
    });
  }

  return records;
}
