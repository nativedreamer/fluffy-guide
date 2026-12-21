'use client';

import { useEffect, useMemo, useState } from 'react';
import type { LinkBuckets, ScanResult, TipRecord } from '@/lib/scan-types';

const EMPTY_LINKS: LinkBuckets = { content: [], quarantined: [], dropped: [] };
const EMPTY_RESULT: ScanResult = { run_summary: { pages_scanned: 0, tips_extracted: 0, duplicates_skipped: 0, quarantined_links: 0, errors: 0, started_at: '', finished_at: '' }, tips: [], link_buckets: EMPTY_LINKS, discovered_domains: [], errors: [], pages: [] };

type View = 'tips' | 'mailroom' | 'feed';

function saveFile(name: string, type: string, body: string) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click(); URL.revokeObjectURL(url);
}

function escapeCsv(value: string | null) { return `"${String(value ?? '').replaceAll('"', '""')}"`; }
function csv(tips: TipRecord[]) { const fields = ['id','source_url','scraped_at','section_heading','raw_text','fixture','pick','odds']; return [fields.join(','), ...tips.map((tip) => fields.map((field) => escapeCsv(tip[field as keyof TipRecord] as string | null)).join(','))].join('\n'); }

export default function Home() {
  const [seedText, setSeedText] = useState('');
  const [result, setResult] = useState<ScanResult>(EMPTY_RESULT);
  const [view, setView] = useState<View>('tips');
  const [query, setQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [message, setMessage] = useState('No scan has run yet. Add a source you approve.');
  const [offline, setOffline] = useState(false);
  const [approvedDomains, setApprovedDomains] = useState<string[]>([]);

  useEffect(() => {
    setOffline(!navigator.onLine);
    const cached = localStorage.getItem('tipharvest-latest-scan');
    if (cached) { try { setResult(JSON.parse(cached) as ScanResult); setMessage('Showing your last locally saved scan.'); } catch { localStorage.removeItem('tipharvest-latest-scan'); } }
    const onOnline = () => setOffline(false); const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline); window.addEventListener('offline', onOffline);
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    return () => { window.removeEventListener('online', onOnline); window.removeEventListener('offline', onOffline); };
  }, []);

  const filteredTips = useMemo(() => result.tips.filter((tip) => `${tip.raw_text} ${tip.section_heading} ${tip.source_url}`.toLowerCase().includes(query.toLowerCase())), [result.tips, query]);
  const seeds = seedText.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);

  async function runScan() {
    setMessage(approvedDomains.length ? `Scanning seeds, then crawling ${approvedDomains.length} approved domain${approvedDomains.length === 1 ? '' : 's'}…` : 'Fetching only the approved seed pages…'); setRunning(true);
    try {
      const response = await fetch('/api/scan', { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({ seedUrls: seeds, approvedDomains }) });
      const payload = await response.json() as ScanResult;
      setResult(payload); localStorage.setItem('tipharvest-latest-scan', JSON.stringify(payload));
      setMessage(payload.tips.length ? `${payload.tips.length} verified free tip${payload.tips.length === 1 ? '' : 's'} extracted.` : 'No verified free tips found. Nothing was synthesized.');
    } catch { setResult(EMPTY_RESULT); setMessage('The scan failed before a result was returned. No tips are shown.'); }
    finally { setRunning(false); }
  }

  function resetBoard() {
    setResult(EMPTY_RESULT);
    setApprovedDomains([]);
    setQuery('');
    setMessage('Board cleared. Add approved sources and run a new scan.');
    localStorage.removeItem('tipharvest-latest-scan');
  }

  const summary = result.run_summary;
  return <main className="shell">
    <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-6 sm:px-8">
      <div><div className="eyebrow">TipHarvest / Mailroom</div><h1 className="mt-2 text-2xl font-semibold tracking-[-.05em] sm:text-3xl">Free tips, verified quietly.</h1></div>
      <div className="flex items-center gap-2 text-xs text-[#9ca9a0]"><span className="status-dot" />{offline ? 'Offline shell' : 'Scanner ready'}</div>
    </header>

    <section className="mx-auto grid w-full max-w-7xl gap-6 px-5 pb-8 sm:px-8 lg:grid-cols-[1.2fr_.8fr]">
      <div className="panel rounded-[28px] p-6 sm:p-8"><div className="eyebrow">01 / Approved sources</div><h2 className="mt-4 max-w-xl text-4xl font-semibold leading-[.95] tracking-[-.07em] sm:text-6xl">Your seed list.<br /><span className="text-[#c7ff3d]">Your rules.</span></h2><p className="mt-5 max-w-xl text-sm leading-6 text-[#b6c1ba]">TipHarvest looks only inside sections clearly labelled free tips, free picks, or free predictions. It never clicks an ad, follows a shortener, or invents a result.</p>
        <textarea value={seedText} onChange={(event) => setSeedText(event.target.value)} placeholder={'https://approved-site.example/free-tips\nhttps://another-site.example/today-free'} className="mt-7 min-h-32 w-full resize-y rounded-2xl border border-white/12 bg-black/20 p-4 text-sm text-white outline-none ring-[#c7ff3d] placeholder:text-[#718078] focus:ring-2" aria-label="Approved seed URLs" />
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="mono text-[11px] text-[#84938a]">{seeds.length}/5 HTTP(S) seeds</span><button disabled={running || seeds.length === 0} onClick={runScan} className="scan-button rounded-full px-5 py-3 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-40">{running ? 'Scanning…' : 'Run scan →'}</button></div>
      </div>
      <div className="panel rounded-[28px] p-6 sm:p-8"><div className="flex items-center justify-between gap-3"><div className="eyebrow">02 / Run summary</div><button onClick={resetBoard} className="ghost-button rounded-full px-3 py-2 text-xs">Reset board</button></div><div className="mt-6 grid grid-cols-2 gap-3"><Metric label="Pages scanned" value={summary.pages_scanned} /><Metric label="Tips extracted" value={summary.tips_extracted} accent /><Metric label="Duplicates skipped" value={summary.duplicates_skipped} /><Metric label="Quarantined links" value={summary.quarantined_links} /><Metric label="Errors" value={summary.errors} warn /><Metric label="Sources approved" value={result.discovered_domains.length} /></div><div className="mt-6 rounded-2xl border border-white/10 bg-white/[.03] p-4 text-sm leading-6 text-[#cbd3ce]">{message}</div></div>
    </section>

    <section className="mx-auto w-full max-w-7xl px-5 pb-16 sm:px-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div className="flex gap-2"><Tab active={view === 'tips'} onClick={() => setView('tips')}>Verified tips <b>{result.tips.length}</b></Tab><Tab active={view === 'mailroom'} onClick={() => setView('mailroom')}>Link mailroom</Tab><Tab active={view === 'feed'} onClick={() => setView('feed')}>Agent feed</Tab></div>{view === 'tips' && <div className="flex gap-2"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search verified tips" className="w-52 rounded-full border border-white/12 bg-white/[.04] px-4 py-2 text-xs outline-none focus:ring-2 focus:ring-[#c7ff3d]" /><button className="ghost-button rounded-full px-3 py-2 text-xs" onClick={() => saveFile('tipharvest-tips.json','application/json',JSON.stringify(result.tips,null,2))}>Export JSON</button><button className="ghost-button rounded-full px-3 py-2 text-xs" onClick={() => saveFile('tipharvest-tips.csv','text/csv',csv(result.tips))}>Export CSV</button></div>}</div>
      {view === 'tips' && <TipsTable tips={filteredTips} />}
      {view === 'mailroom' && <Mailroom links={result.link_buckets} domains={result.discovered_domains} approvedDomains={approvedDomains} setApprovedDomains={setApprovedDomains} />}
      {view === 'feed' && <FeedPanel count={result.tips.length} />}
      {result.errors.length > 0 && <div className="mt-5 rounded-2xl border border-[#ff7f66]/30 bg-[#ff7f66]/10 p-4"><div className="eyebrow text-[#ff9a87]">Explicit scan errors</div>{result.errors.map((error, index) => <div key={`${error.source_url}-${index}`} className="mt-2 text-sm text-[#ffd1c8]"><span className="mono text-xs">{error.status}</span> · {error.source_url || 'request'} · {error.reason}</div>)}</div>}
    </section>
    <footer className="mx-auto flex w-full max-w-7xl justify-between gap-4 border-t border-white/10 px-5 py-6 text-[11px] text-[#75827a] sm:px-8"><span>TipHarvest only displays verified page content.</span><span className="mono">downstream feed: /api/agent-feed</span></footer>
  </main>;
}

function Metric({ label, value, accent, warn }: { label: string; value: number; accent?: boolean; warn?: boolean }) { return <div className="rounded-2xl border border-white/10 bg-black/15 p-4"><div className="text-[10px] uppercase tracking-[.14em] text-[#84938a]">{label}</div><strong className={`mt-2 block text-2xl tabular-nums ${warn ? 'text-[#ff9a87]' : accent ? 'text-[#c7ff3d]' : 'text-white'}`}>{value}</strong></div>; }
function Tab({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) { return <button onClick={onClick} className={`rounded-full px-3 py-2 text-xs font-semibold ${active ? 'bg-[#c7ff3d] text-[#0b130d]' : 'ghost-button'}`}>{children}</button>; }
function TipsTable({ tips }: { tips: TipRecord[] }) { return <div className="panel rounded-2xl"><div className="table-wrap"><table><thead><tr><th>Section</th><th>Fixture</th><th>Pick</th><th>Odds</th><th>Source / time</th></tr></thead><tbody>{tips.map((tip) => <tr key={tip.id}><td className="font-semibold text-[#c7ff3d]">{tip.section_heading}</td><td className="text-sm text-[#b9c4bc]">{tip.fixture || '—'}</td><td className="text-sm text-[#b9c4bc]">{tip.pick || '—'}</td><td className="text-sm text-[#b9c4bc]">{tip.odds || '—'}</td><td className="text-xs text-[#8f9c93]"><a className="break-all text-[#c7ff3d] underline" href={tip.source_url} target="_blank" rel="noreferrer">{tip.source_url}</a><br />{new Date(tip.scraped_at).toLocaleString()}</td></tr>)}</tbody></table></div>{tips.length === 0 && <div className="p-12 text-center"><div className="eyebrow">No verified tips</div><p className="mt-3 text-sm text-[#9ca9a0]">Add approved seed URLs and run a scan. Empty results stay empty.</p></div>}</div>; }
function Mailroom({ links, domains, approvedDomains, setApprovedDomains }: { links: LinkBuckets; domains: string[]; approvedDomains: string[]; setApprovedDomains: (domains: string[]) => void }) { const groups = [['content', links.content], ['quarantined', links.quarantined], ['dropped', links.dropped]] as const; return <div className="grid gap-4 lg:grid-cols-3">{groups.map(([name, items]) => <div key={name} className="panel rounded-2xl p-5"><div className="flex justify-between"><div className="eyebrow">{name}</div><span className="mono text-xs text-[#9ca9a0]">{items.length}</span></div><div className="mt-4 max-h-80 space-y-3 overflow-y-auto pr-1">{items.slice(0,20).map((item, index) => <div key={`${item.href}-${index}`} className="rounded-xl border border-white/8 bg-black/15 p-3 text-xs"><div className="line-clamp-2 break-all text-[#d7ddd8]" title={item.href}>{item.href}</div><div className="mt-2 text-[#9ca9a0]">{item.reason}</div>{item.unwrapped_url && <div className="mt-2 line-clamp-2 break-all text-[#c7ff3d]" title={item.unwrapped_url}>unwrapped: {item.unwrapped_url}</div>}</div>)}{items.length === 0 && <div className="text-sm text-[#7f8c84]">Nothing recorded.</div>}</div></div>)}<div className="panel rounded-2xl p-5 lg:col-span-3"><div className="eyebrow">Discovered domains — approval list</div><p className="mt-2 text-sm leading-6 text-[#9ca9a0]">Select legitimate betting-platform domains to crawl one hop on the next scan. Ads, trackers, shorteners, and redirectors are never queued, even if selected.</p><div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{domains.map((domain) => <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[.04] px-3 py-3 text-xs" key={domain}><input type="checkbox" checked={approvedDomains.includes(domain)} onChange={(event) => setApprovedDomains(event.target.checked ? [...approvedDomains, domain] : approvedDomains.filter((item) => item !== domain))} className="accent-[#c7ff3d]" /><span className="break-all">{domain}</span></label>)}{domains.length === 0 && <span className="text-sm text-[#7f8c84]">No domains discovered yet.</span>}</div><div className="mt-4 text-[11px] text-[#84938a]">{approvedDomains.length} domain{approvedDomains.length === 1 ? '' : 's'} approved · maximum crawl depth: 1 · no page-count cap</div></div></div>; }
function FeedPanel({ count }: { count: number }) { const url = typeof window === 'undefined' ? '/api/agent-feed' : `${window.location.origin}/api/agent-feed`; return <div className="panel rounded-2xl p-6"><div className="eyebrow">Machine-readable output</div><h3 className="mt-3 text-2xl font-semibold tracking-[-.04em]">The agent feed stays boring on purpose.</h3><p className="mt-3 max-w-2xl text-sm leading-6 text-[#aeb9b1]">Only records from the latest verified scan are returned. With no scan, the feed is an empty array. Parsed fields remain null when the page did not state them clearly.</p><div className="mt-6 rounded-2xl border border-white/10 bg-black/25 p-4"><div className="mono break-all text-sm text-[#c7ff3d]">GET {url}</div><pre className="mt-4 overflow-auto text-xs leading-6 text-[#c6d0c8]">{JSON.stringify({ tips: count ? [{ id: 'sha256…', source_url: 'https://approved.example/free-tips', scraped_at: 'ISO-8601 UTC', section_heading: 'Free tips', raw_text: 'verbatim page text', fixture: null, pick: null, odds: null }] : [], generated_at: count ? 'ISO-8601 UTC' : null, count }, null, 2)}</pre></div><button className="ghost-button mt-4 rounded-full px-4 py-2 text-xs" onClick={() => navigator.clipboard.writeText(`curl -H 'x-api-key: $AGENT_FEED_API_KEY' '${url}'`)}>Copy curl snippet</button></div>; }
