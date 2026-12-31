// Input validation and kid-safe chat moderation (zero external cost/deps)

const VALID_LANGUAGES = new Set(['tamil', 'hindi', 'telugu', 'malayalam', 'kannada']);
const VALID_AVATARS = new Set(['tiger', 'panda', 'monkey', 'elephant', 'lion', 'koala', 'giraffe', 'penguin']);
const VALID_TIERS = new Set(['Beginner', 'Intermediate', 'Pro']);
const VALID_MODULES = new Set([
  'foundations',
  'vocabulary',
  'communication',
  'reading',
  'pronunciation',
  'assessment',
]);

// Compact local profanity list for kid-safe chat moderation (no paid API required)
const BLOCKED_WORDS = [
  'fuck', 'shit', 'bitch', 'asshole', 'bastard', 'damn', 'crap', 'idiot', 'stupid',
  'slut', 'whore', 'dick', 'pussy', 'porn', 'sex', 'nude', 'kill', 'suicide', 'hate',
];

const URL_REGEX = /(https?:\/\/|www\.|[a-z0-9-]+\.(com|net|org|io|app|in|co|xyz|gg|me)\b)/i;
const EMAIL_REGEX = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_REGEX = /(\+?\d[\d\s().-]{7,}\d)/;

function cleanText(value, maxLen = 100) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
}

function validateDisplayName(raw) {
  const name = cleanText(raw, 40);
  if (!name || name.length < 1) {
    return { error: 'Display name is required (1-40 characters).' };
  }
  if (URL_REGEX.test(name) || EMAIL_REGEX.test(name)) {
    return { error: 'Display name cannot contain links or email addresses.' };
  }
  const lower = name.toLowerCase();
  if (BLOCKED_WORDS.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
    return { error: 'Please choose a friendly, kid-safe display name.' };
  }
  return { value: name };
}

function validateAvatar(raw) {
  const avatar = cleanText(raw, 20).toLowerCase();
  if (!VALID_AVATARS.has(avatar)) {
    return { error: 'Invalid avatar choice.' };
  }
  return { value: avatar };
}

function validateLanguage(raw) {
  const lang = cleanText(raw, 20).toLowerCase();
  if (!VALID_LANGUAGES.has(lang)) {
    return { error: 'Unsupported language. Choose tamil, hindi, telugu, malayalam, or kannada.' };
  }
  return { value: lang };
}

function validateTier(raw) {
  const tier = cleanText(raw, 20);
  if (!VALID_TIERS.has(tier)) {
    return { error: 'Invalid tier. Choose Beginner, Intermediate, or Pro.' };
  }
  return { value: tier };
}

function validateModuleId(raw) {
  if (raw === undefined || raw === null || raw === '') return { value: null };
  const id = cleanText(raw, 30).toLowerCase();
  if (!VALID_MODULES.has(id)) {
    return { error: 'Invalid module identifier.' };
  }
  return { value: id };
}

function validateXpGained(raw) {
  if (raw === undefined || raw === null) return { value: 0 };
  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0 || num > 500) {
    return { error: 'xpGained must be an integer between 0 and 500.' };
  }
  return { value: num };
}

function validateChatMessage(raw) {
  const text = cleanText(raw, 150);
  if (!text) return { error: 'Message cannot be empty.' };
  if (URL_REGEX.test(text)) {
    return { error: 'For safety, links are not allowed in chat.' };
  }
  if (EMAIL_REGEX.test(text) || PHONE_REGEX.test(text)) {
    return { error: 'For safety, please do not share emails or phone numbers in chat.' };
  }
  const lower = text.toLowerCase();
  if (BLOCKED_WORDS.some((w) => new RegExp(`\\b${w}\\b`, 'i').test(lower))) {
    return { error: 'Let us keep the Friend Zone kind and respectful!' };
  }
  return { value: text };
}

module.exports = {
  VALID_LANGUAGES,
  VALID_AVATARS,
  VALID_TIERS,
  VALID_MODULES,
  cleanText,
  validateDisplayName,
  validateAvatar,
  validateLanguage,
  validateTier,
  validateModuleId,
  validateXpGained,
  validateChatMessage,
};
