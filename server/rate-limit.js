// Sliding-window rate limiter: at most `limit` hits per `windowMs` per key (e.g. per client IP).

export class RateLimiter {
  #hits = new Map(); // key -> ascending timestamps of accepted hits
  #timer;

  constructor({ limit, windowMs, maxKeys = 50_000 }) {
    this.limit = limit;
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
    this.#timer = setInterval(() => this.prune(), Math.min(windowMs, 60_000));
    this.#timer.unref();
  }

  /** Record a hit for `key` if allowed. Returns { allowed, remaining, retryAfter (seconds) }. */
  hit(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    let stamps = this.#hits.get(key);
    if (stamps) {
      while (stamps.length > 0 && stamps[0] <= cutoff) stamps.shift();
    } else {
      if (this.#hits.size >= this.maxKeys) {
        this.prune(now);
        // Still full: forget the oldest key rather than growing without bound.
        if (this.#hits.size >= this.maxKeys) this.#hits.delete(this.#hits.keys().next().value);
      }
      stamps = [];
      this.#hits.set(key, stamps);
    }
    if (stamps.length >= this.limit) {
      const retryAfter = Math.max(1, Math.ceil((stamps[0] + this.windowMs - now) / 1000));
      return { allowed: false, remaining: 0, retryAfter };
    }
    stamps.push(now);
    return { allowed: true, remaining: this.limit - stamps.length, retryAfter: 0 };
  }

  prune(now = Date.now()) {
    const cutoff = now - this.windowMs;
    for (const [key, stamps] of this.#hits) {
      while (stamps.length > 0 && stamps[0] <= cutoff) stamps.shift();
      if (stamps.length === 0) this.#hits.delete(key);
    }
  }

  stop() {
    clearInterval(this.#timer);
  }
}
