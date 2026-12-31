// Zero-dependency security headers, CORS allowlist, and rate limiter (100% free)

const DEFAULT_ORIGINS = [
  'https://nri-language-learning.vercel.app',
  'http://localhost:8081',
  'http://localhost:19006',
  'http://localhost:3000',
];

function parseAllowedOrigins() {
  const raw = process.env.ALLOWED_ORIGINS;
  if (!raw) return DEFAULT_ORIGINS;
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
}

function securityHeaders(_req, res, next) {
  res.removeHeader('X-Powered-By');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(), payment=()');
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
  }
  next();
}

function createCorsOptions() {
  const allowed = new Set(parseAllowedOrigins());
  return {
    origin(origin, callback) {
      // Allow non-browser requests (health checks, mobile native apps without Origin header)
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, '');
      if (allowed.has(normalized)) return callback(null, true);
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 600,
  };
}

function createRateLimiter({ windowMs = 60_000, max = 60, keyGenerator, message } = {}) {
  const hits = new Map();
  const MAX_ENTRIES = 10_000;

  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (now >= entry.resetAt) hits.delete(key);
    }
  }, Math.max(windowMs, 30_000));
  if (typeof timer.unref === 'function') timer.unref();

  return function rateLimit(req, res, next) {
    const now = Date.now();
    const key = keyGenerator
      ? keyGenerator(req)
      : (req.user?.uid || req.ip || req.socket?.remoteAddress || 'unknown');

    if (hits.size > MAX_ENTRIES) {
      for (const [k, entry] of hits) {
        if (now >= entry.resetAt) hits.delete(k);
      }
    }

    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(max));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(Math.max(1, retryAfter)));
      return res.status(429).json({
        error: message || 'Too many requests. Please slow down and try again.',
      });
    }
    return next();
  };
}

module.exports = {
  parseAllowedOrigins,
  securityHeaders,
  createCorsOptions,
  createRateLimiter,
};
