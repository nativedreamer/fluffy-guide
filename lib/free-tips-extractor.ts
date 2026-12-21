import { createHash } from 'node:crypto';
import { load } from 'cheerio';
import type { TipRecord } from './scan-types';

type ElementNode = any;

const FREE_MARKERS = /free\s+(tips?|picks?|predictions?)|today['’]?s\s+free|daily\s+free/i;
const PAID_MARKERS = /vip|premium|paid|subscription|buy|login|members?\s+only/i;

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
  const hasSemanticMarker = (value: string, includeFixed: boolean) => value.toLowerCase().split(/\s+/).some((token) => {
    const normalized = token.replace(/[^a-z0-9_-]/g, '');
    if (/^(vip|premium|paid|subscription|buy|login)(?:[-_]|$)/.test(normalized)) return true;
    if (/^members?[-_]?only$/.test(normalized)) return true;
    return includeFixed && /^(?:fixed|fixed[-_]?(?:section|block|tips?))$/.test(normalized);
  });
  const headingText = clean(current.find('h1,h2,h3,h4').first().text());
  return hasSemanticMarker(attrs, true) || hasSemanticMarker(ancestorAttrs, false) || PAID_MARKERS.test(headingText);
}

function parseFields(rawText: string) {
  const fixture = rawText.match(/\bmatch\s*[:\-]\s*([^|;]+?)(?=\s+(?:prediction|pick|tip|bet|market|btts?|both\s+teams\s+to\s+score|odds?|odd|result|date|league)\s*[:\-]|$)/i)?.[1]?.trim()
    || rawText.match(/\b[A-Z][\p{L}\d.'’' -]{1,40}\s+(?:vs\.?|v\.?|[-–])\s+[A-Z][\p{L}\d.'’' -]{1,40}\b/u)?.[0]
    || null;
  const pick = rawText.match(/(?:pick|prediction|tip|bet|market|btts?|both\s+teams\s+to\s+score)\s*[:\-]\s*([^|;\n]+?)(?=\s*(?:\(\s*\d+(?:\.\d+)?\s*\)|[—-]\s*(?:odds?|price|odd)\b|\s+result\s*[:\-]|$))/i)?.[1]?.trim() || null;
  const odds = rawText.match(/(?:odds?|price|odd)\s*[:\-]?\s*(\d+(?:\.\d+)?)/i)?.[1]
    || rawText.match(/(?:pick|prediction|tip|bet|market|btts?)\s*[:\-][^|;\n]+?\(\s*(\d+(?:\.\d+)?)\s*\)/i)?.[1]
    || null;
  return { fixture, pick, odds };
}

function createRecord(sourceUrl: string, scrapedAt: string, sectionHeading: string, rawText: string, fields: Pick<TipRecord, 'fixture' | 'pick' | 'odds'>): TipRecord {
  const normalized = `${sourceUrl}\n${rawText.toLowerCase()}`;
  const id = createHash('sha256').update(normalized).digest('hex');
  return { id, source_url: sourceUrl, scraped_at: scrapedAt, section_heading: sectionHeading, raw_text: rawText, ...fields };
}

function extractTableRecords($: ReturnType<typeof load>, node: ElementNode, sourceUrl: string, scrapedAt: string, sectionHeading: string) {
  const records: TipRecord[] = [];
  const current = $(node);
  const tables = current.is('table') ? current : current.find('table');
  tables.each((_, table) => {
    const rows = $(table).find('tr').toArray();
    if (!rows.length) return;
    const headerCells = $(rows[0]).find('th,td').toArray().map((cell) => clean($(cell).text()).toLowerCase());
    const matchIndex = headerCells.findIndex((header) => /match|fixture|game/.test(header));
    const pickIndex = headerCells.findIndex((header) => /tip|pick|prediction|bet|market|btts?/.test(header));
    const oddsIndex = headerCells.findIndex((header) => /odd|odds|price/.test(header));
    if (matchIndex < 0 || pickIndex < 0) return;
    rows.slice(1).forEach((row) => {
      const cells = $(row).find('th,td').toArray().map((cell) => clean($(cell).text()));
      const fixture = cells[matchIndex] || '';
      const pick = cells[pickIndex] || '';
      if (!fixture || !pick || /^(match|fixture|game)$/i.test(fixture) || /^(tip|pick|prediction|bet|market)$/i.test(pick)) return;
      const odds = oddsIndex >= 0 ? cells[oddsIndex] || null : null;
      records.push(createRecord(sourceUrl, scrapedAt, sectionHeading, clean(cells.join(' | ')), { fixture, pick, odds }));
    });
  });
  return records;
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

  const candidateNodes = new Set(candidates);
  for (const node of candidates.filter((candidate) => !$(candidate).parents().toArray().some((parent) => candidateNodes.has(parent)))) {
    const sectionHeading = headingFor($, node);
    const tableRecords = extractTableRecords($, node, sourceUrl, scrapedAt, sectionHeading);
    const rawText = clean($(node).text());
    const genericRecords = tableRecords.length ? tableRecords : rawText.length >= 8
      ? [createRecord(sourceUrl, scrapedAt, sectionHeading, rawText.replace(sectionHeading, '').trim() || rawText, parseFields(rawText.replace(sectionHeading, '').trim()))]
      : [];
    for (const record of genericRecords) {
      if (seen.has(record.id)) continue;
      seen.add(record.id);
      records.push(record);
    }
  }

  return records;
}
