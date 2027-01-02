// Server-side Gemini AI proxy with live model discovery + winning-model caching
// Keeps GEMINI_API_KEY completely off client bundles.
const express = require('express');
const { requireAuth } = require('../middleware/auth');
const { createRateLimiter } = require('../middleware/security');
const { cleanText, validateLanguage, validateTier } = require('../middleware/validate');

const router = express.Router();

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const MODEL_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const PER_MODEL_TIMEOUT_MS = 7_500;
const TOTAL_BUDGET_MS = 22_000; // comfortably below client's 30s timeout

const PREFERRED_FAST_CHAT = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-2.5-flash',
  'gemini-flash-lite-latest',
  'gemini-flash-latest',
];
const PREFERRED_FAST_JSON = [
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash-lite',
  'gemini-flash-lite-latest',
  'gemini-2.5-flash',
  'gemini-flash-latest',
];

const EXCLUDED_NAME_PARTS = [
  'embedding',
  'imagen',
  'veo',
  'tts',
  'audio',
  'live',
  'robotics',
  'computer-use',
  'deep-research',
  'aqa',
  'gemma',
  'learnlm',
  'image',
  'thinking',
  'nano-banana',
  'customtools',
];

let cachedModels = null;
let cachedModelsAt = 0;
let lastWorkingModel = { chat: null, json: null };

const aiRateLimit = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  message: 'AI tutor needs a short breather! Please try again in a minute.',
});

async function discoverAvailableModels(apiKey) {
  const now = Date.now();
  if (cachedModels && now - cachedModelsAt < MODEL_CACHE_TTL_MS) {
    return cachedModels;
  }

  try {
    const res = await fetch(`${GEMINI_BASE}/models?key=${encodeURIComponent(apiKey)}`, {
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) {
      const data = await res.json();
      const discovered = (Array.isArray(data?.models) ? data.models : [])
        .filter(
          (m) =>
            Array.isArray(m?.supportedGenerationMethods) &&
            m.supportedGenerationMethods.includes('generateContent')
        )
        .map((m) => String(m.name || '').replace(/^models\//, ''))
        .filter(
          (n) =>
            n.startsWith('gemini-') &&
            !EXCLUDED_NAME_PARTS.some((bad) => n.toLowerCase().includes(bad))
        );

      if (discovered.length > 0) {
        cachedModels = Array.from(new Set(discovered));
        cachedModelsAt = now;
        console.log('AI discovered models count:', cachedModels.length);
        return cachedModels;
      }
    }
  } catch (err) {
    console.warn('AI model discovery error:', err.message);
  }

  return [];
}

function buildCandidateList(discovered, preferLite) {
  const kind = preferLite ? 'json' : 'chat';
  const preferred = preferLite ? PREFERRED_FAST_JSON : PREFERRED_FAST_CHAT;
  const discoveredSet = new Set(discovered);
  const candidates = [];

  if (lastWorkingModel[kind]) candidates.push(lastWorkingModel[kind]);

  // Prioritize known fast GA flash-lite/flash models present in discovered list
  for (const name of preferred) {
    if (discoveredSet.size === 0 || discoveredSet.has(name)) {
      candidates.push(name);
    }
  }

  // Fallback to remaining discovered flash models if needed
  for (const name of discovered) {
    if (name.includes('flash') && !name.includes('preview')) {
      candidates.push(name);
    }
  }

  return Array.from(new Set(candidates)).slice(0, 5);
}

async function callSingleModel({ apiKey, model, prompt, json, timeoutMs }) {
  const body = {
    contents: [{ parts: [{ text: prompt }] }],
    ...(json ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
  };

  const res = await fetch(
    `${GEMINI_BASE}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    }
  );

  if (!res.ok) {
    const err = new Error(`Model ${model} returned ${res.status}`);
    err.status = res.status;
    throw err;
  }

  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof text !== 'string' || !text.trim()) {
    const err = new Error(`Model ${model} returned empty output`);
    err.status = 502;
    throw err;
  }
  return text;
}

async function callGemini({ preferLite = false, prompt, json = false }) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('AI service is not configured on the server.');
    err.status = 503;
    throw err;
  }

  const kind = preferLite ? 'json' : 'chat';
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const discovered = await discoverAvailableModels(apiKey);
  const models = buildCandidateList(discovered, preferLite);

  let lastErr = null;
  let quotaHits = 0;

  for (const model of models) {
    const remaining = deadline - Date.now();
    if (remaining < 1500) break;
    const timeoutMs = Math.min(PER_MODEL_TIMEOUT_MS, remaining);

    try {
      const text = await callSingleModel({ apiKey, model, prompt, json, timeoutMs });
      if (lastWorkingModel[kind] !== model) {
        console.log(`AI active ${kind} model: ${model}`);
        lastWorkingModel[kind] = model;
      }
      return text;
    } catch (err) {
      lastErr = err;
      const status = err?.status;
      if (lastWorkingModel[kind] === model) lastWorkingModel[kind] = null;
      if (status === 429) quotaHits += 1;
      console.warn(`AI fallback: ${model} failed (${status || err.message}), trying next...`);
      if (status === 401 || status === 403) {
        const keyErr = new Error('AI API key was rejected by Google. Please check GEMINI_API_KEY on Render.');
        keyErr.status = 502;
        throw keyErr;
      }
      if (status === 404) {
        cachedModelsAt = 0;
      }
    }
  }

  const finalErr = new Error(
    quotaHits > 0 && quotaHits === models.length
      ? 'Free AI limit reached for this minute. Please wait a few seconds and try again!'
      : 'AI tutor is busy right now. Please try again in a few seconds!'
  );
  finalErr.status = lastErr?.status === 429 ? 429 : 503;
  throw finalErr;
}

function parseJsonResponse(rawText) {
  const cleaned = rawText.replace(/```json/gi, '').replace(/```/g, '').trim();
  return JSON.parse(cleaned);
}

router.use(requireAuth, aiRateLimit);

router.post('/assessment', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language);
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const language = langCheck.value;

  const prompt = `Generate exactly 10 multiple-choice questions for learning ${language}.
- Questions 1 to 3 (id 0-2): Easy (basic vocabulary, simple greetings)
- Questions 4 to 7 (id 3-6): Intermediate (sentence structure, common phrases)
- Questions 8 to 10 (id 7-9): Hard (complex grammar, idioms, advanced vocabulary)
Seed: ${Math.random()}
The 'question' text MUST be in English. The 4 'options' MUST be in native ${language} script.
Output JSON array. Keys: id (0-9), question (string), options (4 strings), correctOption (0-3), type ("text").`;

  try {
    const raw = await callGemini({ preferLite: true, prompt, json: true });
    const parsed = parseJsonResponse(raw);
    if (!Array.isArray(parsed)) return res.status(502).json({ error: 'Invalid AI question format.' });
    return res.json(parsed.slice(0, 10));
  } catch (err) {
    console.error('AI /assessment error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || 'Could not generate assessment right now.' });
  }
});

router.post('/tutor', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language || 'tamil');
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const userMessage = cleanText(req.body?.userMessage, 300);
  if (!userMessage) return res.status(400).json({ error: 'Message is required.' });
  const chatHistory = cleanText(req.body?.chatHistory, 2000);
  const userLevel = cleanText(req.body?.userLevel || 'Beginner - Level 1', 40);

  const prompt = `You are a friendly, witty, kid-safe AI language tutor for children!
The user is learning ${langCheck.value} at proficiency level: ${userLevel}.
Keep responses strictly child-friendly, encouraging, and fun.
Recent chat history:
${chatHistory}

User said: "${userMessage}"

Requirements:
- Maximum 12-18 words total (ONE short friendly sentence + ask them to try a word).
- Always include the native script for ${langCheck.value} next to any transliterated word, e.g. "Nandri (நன்றி)".
- Use 1-2 cheerful emojis.`;

  try {
    const text = await callGemini({ preferLite: false, prompt, json: false });
    return res.json({ text: text.trim() });
  } catch (err) {
    console.error('AI /tutor error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || "I'm having trouble thinking right now. Please try again soon!" });
  }
});

router.post('/practice', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language || 'tamil');
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const skill = cleanText(req.body?.skill || 'general practice', 120);
  const level = cleanText(req.body?.level || 'Beginner - Level 1', 40);

  const prompt = `You are an expert kid-friendly language tutor teaching ${langCheck.value}.
Proficiency level: ${level}.
Create exactly 20 multiple-choice practice questions focused on [${skill}].
Seed: ${Math.random()}
The 'question' text MUST be in English. The 4 'options' MUST be written in native ${langCheck.value} script.
Output JSON array. Keys: id (0-19), question (string), options (4 strings), correctOption (0-3), type ("text").`;

  try {
    const raw = await callGemini({ preferLite: true, prompt, json: true });
    const parsed = parseJsonResponse(raw);
    if (!Array.isArray(parsed)) return res.status(502).json({ error: 'Invalid AI practice format.' });
    return res.json(parsed.slice(0, 20));
  } catch (err) {
    console.error('AI /practice error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || 'Could not load practice questions right now.' });
  }
});

router.post('/sentence', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language || 'tamil');
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const level = cleanText(req.body?.level || 'Beginner - Level 1', 40);

  const prompt = `You are a kid-friendly language tutor teaching ${langCheck.value}. Level: ${level}.
Create 5 sentence-building exercises. Seed: ${Math.random()}
For each exercise provide:
1. 'english': sentence in English
2. 'correctOrder': array of ${langCheck.value} words in exact order
3. 'scrambledWords': same words plus 2-3 distractor words in ${langCheck.value}, scrambled.
Output JSON array with keys: id (0-4), english, correctOrder, scrambledWords.`;

  try {
    const raw = await callGemini({ preferLite: true, prompt, json: true });
    const parsed = parseJsonResponse(raw);
    if (!Array.isArray(parsed)) return res.status(502).json({ error: 'Invalid AI sentence format.' });
    return res.json(parsed.slice(0, 5));
  } catch (err) {
    console.error('AI /sentence error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || 'Could not load sentence exercises right now.' });
  }
});

router.post('/flashcards', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language || 'tamil');
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const skill = cleanText(req.body?.skill || 'vocabulary', 80);
  const level = cleanText(req.body?.level || 'Beginner - Level 1', 40);

  const prompt = `You are a kid-friendly language teacher teaching ${langCheck.value}. Level: ${level}.
Create 10 flashcards for [${skill}]. Seed: ${Math.random()}
'term' MUST be in native ${langCheck.value} script, 'translation' in English, 'emoji' a single colorful Unicode emoji.
Output JSON array of EXACTLY 10 objects with keys: id (0-9), term, translation, emoji.`;

  try {
    const raw = await callGemini({ preferLite: true, prompt, json: true });
    const parsed = parseJsonResponse(raw);
    if (!Array.isArray(parsed)) return res.status(502).json({ error: 'Invalid AI flashcard format.' });
    return res.json(parsed.slice(0, 10));
  } catch (err) {
    console.error('AI /flashcards error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || 'Could not load flashcards right now.' });
  }
});

router.post('/reading', async (req, res) => {
  const langCheck = validateLanguage(req.body?.language || 'tamil');
  if (langCheck.error) return res.status(400).json({ error: langCheck.error });
  const levelCheck = validateTier(req.body?.level?.split(' - ')[0] || 'Beginner');
  const level = levelCheck.error ? 'Beginner' : levelCheck.value;

  const prompt = `You are a kid-friendly language teacher teaching ${langCheck.value}. Level: ${level}.
Write a fun, creative, child-safe short story. Seed: ${Math.random()}
Return ONE JSON object with:
1. 'title': title in ${langCheck.value}
2. 'titleEnglish': English title
3. 'paragraphs': array of { native, english }
4. 'questions': exactly 3 comprehension questions with { question, options (4 English strings), correctOption (0-3) }.`;

  try {
    const raw = await callGemini({ preferLite: true, prompt, json: true });
    const parsed = parseJsonResponse(raw);
    if (!parsed || !Array.isArray(parsed.paragraphs) || !Array.isArray(parsed.questions)) {
      return res.status(502).json({ error: 'Invalid AI story format.' });
    }
    return res.json(parsed);
  } catch (err) {
    console.error('AI /reading error:', err.message);
    return res.status(err.status || 502).json({ error: err.message || 'Could not generate a story right now.' });
  }
});

module.exports = router;
