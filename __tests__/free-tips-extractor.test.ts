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

  it('accepts WordPress free-tip articles with fixed-match metadata tags', () => {
    const html = '<article class="post category-free-tips tag-free-fixed-matches"><header><h2 class="entry-title"><a>Free Tips</a></h2></header><div class="entry-content"><p><strong>Welcome to our FREE TIPS for Today</strong></p><p>Date: 18.12.2026 League: Netherlands Eredivisie Match: Telstar – Willem II Prediction: Over 2.5 (1.75) Result: ?:?</p></div></article>';
    const tips = extractFreeTips(html, 'https://validfixedmatches.com/', '2026-12-18T12:00:00.000Z');
    expect(tips).toHaveLength(1);
    expect(tips[0]).toMatchObject({ section_heading: 'Free Tips', fixture: 'Telstar – Willem II', pick: 'Over 2.5', odds: '1.75' });
  });

  it('keeps every qualifying table row, including BTS and BTTS markets', () => {
    const html = '<section aria-label="Today’s free tips"><h2>Today’s free tips</h2><table><thead><tr><th>Date</th><th>Match</th><th>Tip</th><th>Odds</th></tr></thead><tbody><tr><td>Today</td><td>Alpha FC – Beta FC</td><td>BTS</td><td>1.90</td></tr><tr><td>Today</td><td>Gamma FC – Delta FC</td><td>BTTS: Yes</td><td>1.75</td></tr></tbody></table></section>';
    const tips = extractFreeTips(html, source, '2026-12-18T12:00:00.000Z');
    expect(tips).toHaveLength(2);
    expect(tips.map((tip) => tip.pick)).toEqual(['BTS', 'BTTS: Yes']);
    expect(tips.map((tip) => tip.odds)).toEqual(['1.90', '1.75']);
  });

  it('returns an empty array when no free-tip section exists', () => {
    expect(extractFreeTips('<section><h2>Premium predictions</h2><p>Paid FC vs Member FC</p></section>', source)).toEqual([]);
  });
});
