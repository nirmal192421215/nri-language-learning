// Client wrapper calling our authenticated server-side Gemini proxy (/api/ai/*)
// Zero API keys are bundled in the browser.
import { apiFetch } from './api';

export const hasApiKey = () => true;

export type AssessmentQuestion = {
  id: number;
  question: string;
  options: string[];
  correctOption: number;
  type: 'text';
};

export type SentenceQuestion = {
  id: number;
  english: string;
  correctOrder: string[];
  scrambledWords: string[];
};

export type Flashcard = {
  id: number;
  term: string;
  translation: string;
  emoji: string;
};

export type ReadingStory = {
  title: string;
  titleEnglish: string;
  paragraphs: Array<{ native: string; english: string }>;
  questions: Array<{ question: string; options: string[]; correctOption: number }>;
};

export async function generateAssessmentQuestions(language: string): Promise<AssessmentQuestion[]> {
  return apiFetch<AssessmentQuestion[]>(
    '/ai/assessment',
    { method: 'POST', body: JSON.stringify({ language }) },
    30_000
  );
}

export async function generateTutorResponse(
  chatHistory: string,
  userMessage: string,
  userLevel: string = 'Beginner - Level 1',
  userLanguage: string = 'tamil'
): Promise<string> {
  const data = await apiFetch<{ text: string }>(
    '/ai/tutor',
    {
      method: 'POST',
      body: JSON.stringify({
        chatHistory,
        userMessage,
        userLevel,
        language: userLanguage.toLowerCase(),
      }),
    },
    30_000
  );
  return data.text;
}

export async function generatePracticeLesson(
  skill: string,
  level: string,
  language: string
): Promise<AssessmentQuestion[]> {
  return apiFetch<AssessmentQuestion[]>(
    '/ai/practice',
    {
      method: 'POST',
      body: JSON.stringify({ skill, level, language: language.toLowerCase() }),
    },
    30_000
  );
}

export async function generateSentenceLesson(
  level: string,
  language: string
): Promise<SentenceQuestion[]> {
  return apiFetch<SentenceQuestion[]>(
    '/ai/sentence',
    {
      method: 'POST',
      body: JSON.stringify({ level, language: language.toLowerCase() }),
    },
    30_000
  );
}

export async function generateFlashcardLesson(
  skill: string,
  level: string,
  language: string
): Promise<Flashcard[]> {
  return apiFetch<Flashcard[]>(
    '/ai/flashcards',
    {
      method: 'POST',
      body: JSON.stringify({ skill, level, language: language.toLowerCase() }),
    },
    30_000
  );
}

export async function generateReadingLesson(
  level: string,
  language: string
): Promise<ReadingStory> {
  return apiFetch<ReadingStory>(
    '/ai/reading',
    {
      method: 'POST',
      body: JSON.stringify({ level, language: language.toLowerCase() }),
    },
    30_000
  );
}
