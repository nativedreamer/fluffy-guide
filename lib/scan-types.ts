export type ScanStatus = 'ok' | 'no_free_tips' | 'blocked' | 'fetch_failed' | 'requires_js_rendering' | 'invalid_input';
export type LinkBucket = 'content' | 'quarantined' | 'dropped';

export interface TipRecord {
  id: string;
  source_url: string;
  scraped_at: string;
  section_heading: string;
  raw_text: string;
  fixture: string | null;
  pick: string | null;
  odds: string | null;
}

export interface ClassifiedLink {
  href: string;
  normalized_url: string | null;
  category: 'content' | 'ad_network' | 'tracking' | 'shortener' | 'redirector' | 'invalid';
  unwrapped_url: string | null;
  reason: string;
}

export interface LinkBuckets {
  content: ClassifiedLink[];
  quarantined: ClassifiedLink[];
  dropped: ClassifiedLink[];
}

export interface PageResult {
  source_url: string;
  status: ScanStatus;
  tips: TipRecord[];
  links: LinkBuckets;
  discovered_domains: string[];
  error: string | null;
  depth?: 0 | 1;
  crawled_from?: string;
  requires_js_rendering?: boolean;
}

export interface RunSummary {
  pages_scanned: number;
  tips_extracted: number;
  duplicates_skipped: number;
  quarantined_links: number;
  errors: number;
  started_at: string;
  finished_at: string;
}

export interface ScanResult {
  run_summary: RunSummary;
  tips: TipRecord[];
  link_buckets: LinkBuckets;
  discovered_domains: string[];
  errors: Array<{ source_url: string; status: ScanStatus; reason: string }>;
  pages: PageResult[];
}
