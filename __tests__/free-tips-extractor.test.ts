import { describe, expect, it } from 'vitest';
import { extractFreeTips } from '@/lib/free-tips-extractor';

const source = 'https://approved.example/tips';

describe('strict free-tip extraction', () => {
  it('extracts only explicitly labelled free-tip content with provenance', () => {
    const tips = extractFreeTips('<main><section aria-label="Today’s free tips"><h2>Today’s free tips</h2><p>Alpha FC vs Beta FC — Pick: Home win — Odds: 1.80</p></section></main>', source, '2026-12-18T12:00:00.000Z');
    expect(tips).toHaveLength(1);
    expect(tips[0]).toMatchObject({ source_url: source, scraped_at: '2026-12-18T12:00:00.000Z', section_heading: 'Today’s free tips', fixture: 'Alpha FC vs Beta FC', pick: 'Home win', odds: '1.80' });
    expect(tips[0].raw_text).toContain('Alpha FC vs Beta FC');
    expect(tips[0].id).toMatch(/^[a-f0-9]{64}$/);
  });

  it('rejects VIP and paid blocks even when they contain free-tip words', () => {
    const tips = extractFreeTips('<section id="vip"><h2>VIP free tips</h2><p>Secret FC vs Hidden FC — Pick: Away</p></section><section><h2>Free picks</h2><p>Open FC vs Public FC — Pick: Draw</p></section>', source);
    expect(tips).toHaveLength(1);
    expect(tips[0].raw_text).toContain('Open FC vs Public FC');
  });

  it('returns an empty array when no free-tip section exists', () => {
    expect(extractFreeTips('<section><h2>Premium predictions</h2><p>Paid FC vs Member FC</p></section>', source)).toEqual([]);
  });
});
