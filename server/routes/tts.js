// Zero-cost TTS proxy streaming native Indian-language audio MP3 with in-memory caching
const express = require('express');
const { createRateLimiter } = require('../middleware/security');
const { cleanText } = require('../middleware/validate');

const router = express.Router();

const TTS_LANG_MAP = {
  tamil: 'ta',
  ta: 'ta',
  'ta-in': 'ta',
  hindi: 'hi',
  hi: 'hi',
  'hi-in': 'hi',
  telugu: 'te',
  te: 'te',
  'te-in': 'te',
  malayalam: 'ml',
  ml: 'ml',
  'ml-in': 'ml',
  kannada: 'kn',
  kn: 'kn',
  'kn-in': 'kn',
  en: 'en',
  'en-in': 'en',
  'en-us': 'en',
};

const MAX_CACHE = 150;
const audioCache = new Map();

const ttsRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 60,
  message: 'Too many audio requests. Please wait a moment.',
});

router.get('/', ttsRateLimit, async (req, res) => {
  const rawLang = String(req.query.lang || 'tamil').toLowerCase().trim();
  const tl = TTS_LANG_MAP[rawLang];
  if (!tl) {
    return res.status(400).json({ error: 'Unsupported TTS language.' });
  }

  const text = cleanText(String(req.query.text || ''), 200);
  if (!text) {
    return res.status(400).json({ error: 'Text query parameter is required.' });
  }

  const slow = req.query.slow === '1' || req.query.slow === 'true';
  const cacheKey = `${tl}|${slow ? '1' : '0'}|${text}`;

  const cached = audioCache.get(cacheKey);
  if (cached) {
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(cached);
  }

  const url =
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=tw-ob` +
    `&tl=${encodeURIComponent(tl)}&ttsspeed=${slow ? '0.3' : '1'}&q=${encodeURIComponent(text)}`;

  try {
    const upstream = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NRIKids/1.0)',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!upstream.ok) {
      return res.status(502).json({ error: 'Audio voice service is temporarily unavailable.' });
    }

    const buf = Buffer.from(await upstream.arrayBuffer());
    if (buf.length === 0) {
      return res.status(502).json({ error: 'Empty audio response.' });
    }

    if (audioCache.size >= MAX_CACHE) {
      const oldestKey = audioCache.keys().next().value;
      if (oldestKey) audioCache.delete(oldestKey);
    }
    audioCache.set(cacheKey, buf);

    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    return res.send(buf);
  } catch (err) {
    console.error('GET /api/tts error:', err.message);
    return res.status(502).json({ error: 'Unable to fetch pronunciation audio.' });
  }
});

module.exports = router;
