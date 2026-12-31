// Shared curriculum & language constants (single source of truth across app)

export const LEARNING_MODULES = [
  'foundations',
  'vocabulary',
  'communication',
  'reading',
  'pronunciation',
  'assessment',
] as const;

export type LearningModuleId = (typeof LEARNING_MODULES)[number];

export const TOTAL_LEARNING_MODULES = LEARNING_MODULES.length;

export const TIER_ORDER = ['Beginner', 'Intermediate', 'Pro'] as const;
export type Tier = (typeof TIER_ORDER)[number];

export const SUPPORTED_LANGUAGES = [
  'tamil',
  'hindi',
  'telugu',
  'malayalam',
  'kannada',
] as const;
export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

export function getTierFromLevel(levelStr?: string | null): Tier {
  if (typeof levelStr === 'string' && levelStr.includes('Pro')) return 'Pro';
  if (typeof levelStr === 'string' && levelStr.includes('Intermediate')) return 'Intermediate';
  return 'Beginner';
}

export function getModuleCompletionPercent(completedModules?: string[] | null): number {
  if (!Array.isArray(completedModules) || completedModules.length === 0) return 0;
  const uniqueValid = new Set(
    completedModules.filter((m): m is LearningModuleId =>
      (LEARNING_MODULES as readonly string[]).includes(m)
    )
  );
  return Math.min(100, Math.round((uniqueValid.size / TOTAL_LEARNING_MODULES) * 100));
}

export function countValidCompletedModules(completedModules?: string[] | null): number {
  if (!Array.isArray(completedModules)) return 0;
  return new Set(
    completedModules.filter((m) => (LEARNING_MODULES as readonly string[]).includes(m))
  ).size;
}
