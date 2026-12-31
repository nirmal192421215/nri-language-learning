// Pure, unit-testable progress, streak, and serialization helpers

const ALL_MODULES = [
  'foundations',
  'vocabulary',
  'communication',
  'reading',
  'pronunciation',
  'assessment',
];

const TIER_ORDER = ['Beginner', 'Intermediate', 'Pro'];

function getTier(levelStr) {
  if (typeof levelStr === 'string' && levelStr.includes('Pro')) return 'Pro';
  if (typeof levelStr === 'string' && levelStr.includes('Intermediate')) return 'Intermediate';
  return 'Beginner';
}

function utcDayNumber(date) {
  const d = date instanceof Date ? date : new Date(date);
  return Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000);
}

function computeNextStreak(currentStreak, lastLoginDate, now = new Date()) {
  const safeStreak = Math.max(0, Number(currentStreak) || 0);
  if (!lastLoginDate) return 1;
  const diffDays = utcDayNumber(now) - utcDayNumber(lastLoginDate);
  if (diffDays <= 0) return Math.max(1, safeStreak);
  if (diffDays === 1) return safeStreak + 1;
  return 1;
}

function applyModuleAndXpUpdate(user, { xpGained = 0, completedModule = null }) {
  const safeXpGained = Math.max(0, Math.min(500, Math.floor(Number(xpGained) || 0)));
  const newXp = Math.max(0, Number(user.xp) || 0) + safeXpGained;

  let currentCompleted = Array.isArray(user.completedModules)
    ? Array.from(new Set(user.completedModules.filter((m) => ALL_MODULES.includes(m))))
    : [];

  let currentTier = getTier(user.level);
  let leveledUp = false;

  if (completedModule && ALL_MODULES.includes(completedModule) && !currentCompleted.includes(completedModule)) {
    currentCompleted = [...currentCompleted, completedModule];
  }

  const allDone = ALL_MODULES.every((m) => currentCompleted.includes(m));
  let newLevel = `${currentTier} - Level ${Math.min(100, Math.max(1, Math.floor((newXp % 1000) / 100) + 1))}`;

  if (allDone) {
    const idx = TIER_ORDER.indexOf(currentTier);
    if (idx < TIER_ORDER.length - 1) {
      currentTier = TIER_ORDER[idx + 1];
      newLevel = `${currentTier} - Level 1`;
      currentCompleted = [];
      leveledUp = true;
    } else {
      newLevel = 'Pro - Level 10';
    }
  }

  return {
    xp: newXp,
    level: newLevel,
    levelProgress: Math.round((currentCompleted.length / ALL_MODULES.length) * 100),
    completedModules: currentCompleted,
    leveledUp,
    newTier: currentTier,
  };
}

function serializePrivateUser(user) {
  return {
    id: String(user._id),
    name: user.name || 'Champion',
    email: user.email,
    avatar: user.avatar || 'tiger',
    xp: Number(user.xp) || 0,
    streak: Number(user.streak) || 1,
    level: user.level || 'Beginner - Level 1',
    levelProgress: Number(user.levelProgress) || 0,
    learningLanguage: user.learningLanguage || 'tamil',
    completedModules: Array.isArray(user.completedModules) ? user.completedModules : [],
  };
}

function serializePublicLeaderboardUser(user) {
  return {
    id: String(user._id),
    name: user.name || 'Champion',
    avatar: user.avatar || 'tiger',
    xp: Number(user.xp) || 0,
    level: user.level || 'Beginner - Level 1',
  };
}

module.exports = {
  ALL_MODULES,
  TIER_ORDER,
  getTier,
  utcDayNumber,
  computeNextStreak,
  applyModuleAndXpUpdate,
  serializePrivateUser,
  serializePublicLeaderboardUser,
};
