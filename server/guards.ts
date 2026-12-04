/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Abuse and spend protection for the public Gemini proxy. Pure and clock-injectable so it can
 * be unit-tested. State is in memory: fine for one instance (Render free plan); a multi-instance
 * deploy would need a shared store such as Redis.
 */

/** Sliding-window limiter: at most `limit` calls per `windowMs` per key (client IP). */
export class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private windowMs: number, private now: () => number = Date.now) {}

  /** Records a call if allowed. Returns retry-after seconds when blocked. */
  take(key: string): { allowed: true } | { allowed: false; retryAfterSec: number } {
    const t = this.now();
    const recent = (this.hits.get(key) || []).filter((h) => t - h < this.windowMs);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((recent[0] + this.windowMs - t) / 1000)) };
    }
    recent.push(t);
    this.hits.set(key, recent);
    if (this.hits.size > 10_000) this.prune(t);
    return { allowed: true };
  }

  private prune(t: number) {
    for (const [k, v] of this.hits) if (!v.some((h) => t - h < this.windowMs)) this.hits.delete(k);
  }
}

/** Global cap on Gemini calls per UTC day, so a public demo cannot run up an unbounded bill. */
export class DailyCap {
  private day = '';
  private used = 0;
  constructor(private limit: number, private now: () => number = Date.now) {}

  private roll() {
    const today = new Date(this.now()).toISOString().slice(0, 10);
    if (today !== this.day) { this.day = today; this.used = 0; }
  }
  /** Reserves `n` calls if they fit under today's cap. */
  tryUse(n = 1): boolean {
    this.roll();
    if (this.used + n > this.limit) return false;
    this.used += n;
    return true;
  }
  remaining(): number { this.roll(); return Math.max(0, this.limit - this.used); }
  get dailyLimit() { return this.limit; }
}

export const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_IMAGES_PER_REQUEST = 6;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

/** Validates the detect-items body. Returns a short user-facing error or null. */
export function validateImages(images: unknown): string | null {
  if (!Array.isArray(images) || images.length === 0) return 'Please provide at least one image.';
  if (images.length > MAX_IMAGES_PER_REQUEST) return `Please send at most ${MAX_IMAGES_PER_REQUEST} photos at a time.`;
  for (const img of images) {
    if (!img || typeof img !== 'object') return 'Each image must be an object with mimeType and data.';
    const { mimeType, data } = img as { mimeType?: unknown; data?: unknown };
    if (typeof mimeType !== 'string' || !(ALLOWED_IMAGE_TYPES as readonly string[]).includes(mimeType)) {
      return 'Photos must be JPEG, PNG or WebP.';
    }
    if (typeof data !== 'string' || data.length === 0 || !/^[A-Za-z0-9+/=\s]+$/.test(data)) {
      return 'Photo data must be base64.';
    }
    if (Math.floor((data.length * 3) / 4) > MAX_IMAGE_BYTES) return 'Each photo must be under 5 MB.';
  }
  return null;
}

/** The client IP, using Express's proxy-aware req.ip (X-Forwarded-For behind a trusted proxy). */
export function clientKey(req: { ip?: string; socket?: { remoteAddress?: string } }): string {
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

/** Rejects after `ms` so a hung upstream call cannot hold a request open forever. */
export function withTimeout<T>(p: Promise<T>, ms: number, label = 'Gemini call'): Promise<T> {
  let timer: NodeJS.Timeout;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(`${label} timed out after ${ms} ms`), { code: 'TIMEOUT' })), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}
