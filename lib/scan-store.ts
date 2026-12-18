import type { ScanResult } from './scan-types';

export interface ScanStore {
  getLatest(): Promise<ScanResult | null>;
  setLatest(result: ScanResult): Promise<void>;
}

let latest: ScanResult | null = null;

class MemoryScanStore implements ScanStore {
  async getLatest() { return latest; }
  async setLatest(result: ScanResult) { latest = result; }
}

export function getScanStore(): ScanStore {
  // The interface is intentionally replaceable with Vercel KV, Postgres, or
  // Upstash Redis later. Without credentials, Vercel remains stateless-safe.
  return new MemoryScanStore();
}
