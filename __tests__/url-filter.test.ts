import { describe, expect, it } from 'vitest';
import { classifyUrl, collectLinks } from '@/lib/url-filter';

describe('TipHarvest URL mailroom', () => {
  it('strips tracking parameters from content URLs without fetching them', () => {
    const result = classifyUrl('https://example.com/free-tips?utm_source=newsletter&match=1#section');
    expect(result.category).toBe('content');
    expect(result.normalized_url).toBe('https://example.com/free-tips?match=1');
  });

  it('quarantines redirectors and passively unwraps their target', () => {
    const result = classifyUrl('https://publisher.example/go?url=https%3A%2F%2Ftips.example%2Ffree');
    expect(result.category).toBe('redirector');
    expect(result.unwrapped_url).toBe('https://tips.example/free');
  });

  it('drops ad networks and trackers and deduplicates normalized links', () => {
    const { buckets } = collectLinks('<a href="https://doubleclick.net/ad?id=1">ad</a><a href="https://example.com/tips?utm_source=x">one</a><a href="https://example.com/tips">two</a><a href="https://google-analytics.com/pixel">pixel</a>', 'https://source.example');
    expect(buckets.dropped).toHaveLength(2);
    expect(buckets.content).toHaveLength(1);
  });
});
