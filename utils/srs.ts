// Free SM-2 lite spaced-repetition scheduler (zero external packages, pure client-side)

export type SrsRating = 'again' | 'hard' | 'good' | 'easy';

export type SrsCard = {
  id: string;
  term: string;
  translation: string;
  emoji: string;
  ease: number;
  intervalDays: number;
  reps: number;
  lapses: number;
  nextReviewAt: number; // epoch ms
};

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

export function createSrsCard(
  input: { term: string; translation: string; emoji: string },
  now = Date.now()
): SrsCard {
  const id = `${input.term.trim()}|${input.translation.trim().toLowerCase()}`;
  return {
    id,
    term: input.term.trim(),
    translation: input.translation.trim(),
    emoji: input.emoji || '✨',
    ease: 2.5,
    intervalDays: 0,
    reps: 0,
    lapses: 0,
    nextReviewAt: now,
  };
}

export function reviewSrsCard(card: SrsCard, rating: SrsRating, now = Date.now()): SrsCard {
  let { ease, intervalDays, reps, lapses } = card;

  if (rating === 'again') {
    reps = 0;
    lapses += 1;
    ease = Math.max(1.3, Number((ease - 0.2).toFixed(2)));
    intervalDays = 0;
    return { ...card, ease, intervalDays, reps, lapses, nextReviewAt: now + MINUTE_MS };
  }

  if (rating === 'hard') {
    ease = Math.max(1.3, Number((ease - 0.15).toFixed(2)));
    intervalDays = reps === 0 ? 1 : Math.max(1, Math.round(intervalDays * 1.2));
    reps += 1;
  } else if (rating === 'good') {
    intervalDays = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(2, Math.round(intervalDays * ease));
    reps += 1;
  } else {
    // easy
    ease = Math.min(3.5, Number((ease + 0.15).toFixed(2)));
    intervalDays = reps === 0 ? 4 : Math.max(4, Math.round(intervalDays * ease * 1.3));
    reps += 1;
  }

  return {
    ...card,
    ease,
    intervalDays,
    reps,
    lapses,
    nextReviewAt: now + intervalDays * DAY_MS,
  };
}

export function getDueCards(deck: SrsCard[], now = Date.now()): SrsCard[] {
  return deck
    .filter((c) => c.nextReviewAt <= now)
    .sort((a, b) => a.nextReviewAt - b.nextReviewAt);
}

export function countMasteredCards(deck: SrsCard[]): number {
  return deck.filter((c) => c.reps >= 2 && c.intervalDays >= 3).length;
}

export function mergeDeckWithCards(
  existingDeck: SrsCard[],
  incoming: Array<{ term: string; translation: string; emoji: string }>,
  now = Date.now()
): SrsCard[] {
  const map = new Map<string, SrsCard>();
  for (const card of existingDeck) map.set(card.id, card);
  for (const item of incoming) {
    const candidate = createSrsCard(item, now);
    if (!map.has(candidate.id)) map.set(candidate.id, candidate);
  }
  return Array.from(map.values());
}

export const STARTER_DECKS: Record<string, Array<{ term: string; translation: string; emoji: string }>> = {
  tamil: [
    { term: 'அம்மா', translation: 'Mother', emoji: '👩' },
    { term: 'அப்பா', translation: 'Father', emoji: '👨' },
    { term: 'தண்ணீர்', translation: 'Water', emoji: '💧' },
    { term: 'வீடு', translation: 'House', emoji: '🏠' },
    { term: 'பூ', translation: 'Flower', emoji: '🌸' },
    { term: 'நிலா', translation: 'Moon', emoji: '🌙' },
    { term: 'சூரியன்', translation: 'Sun', emoji: '☀️' },
    { term: 'நன்றி', translation: 'Thank you', emoji: '🙏' },
  ],
  hindi: [
    { term: 'माँ', translation: 'Mother', emoji: '👩' },
    { term: 'पिता', translation: 'Father', emoji: '👨' },
    { term: 'पानी', translation: 'Water', emoji: '💧' },
    { term: 'घर', translation: 'House', emoji: '🏠' },
    { term: 'फूल', translation: 'Flower', emoji: '🌸' },
    { term: 'चाँद', translation: 'Moon', emoji: '🌙' },
    { term: 'सूरज', translation: 'Sun', emoji: '☀️' },
    { term: 'धन्यवाद', translation: 'Thank you', emoji: '🙏' },
  ],
  telugu: [
    { term: 'అమ్మ', translation: 'Mother', emoji: '👩' },
    { term: 'నాన్న', translation: 'Father', emoji: '👨' },
    { term: 'నీరు', translation: 'Water', emoji: '💧' },
    { term: 'ఇల్లు', translation: 'House', emoji: '🏠' },
    { term: 'పువ్వు', translation: 'Flower', emoji: '🌸' },
    { term: 'చంద్రుడు', translation: 'Moon', emoji: '🌙' },
    { term: 'సూర్యుడు', translation: 'Sun', emoji: '☀️' },
    { term: 'ధన్యవాదాలు', translation: 'Thank you', emoji: '🙏' },
  ],
  malayalam: [
    { term: 'അമ്മ', translation: 'Mother', emoji: '👩' },
    { term: 'അച്ഛൻ', translation: 'Father', emoji: '👨' },
    { term: 'വെള്ളം', translation: 'Water', emoji: '💧' },
    { term: 'വീട്', translation: 'House', emoji: '🏠' },
    { term: 'പൂവ്', translation: 'Flower', emoji: '🌸' },
    { term: 'ചന്ദ്രൻ', translation: 'Moon', emoji: '🌙' },
    { term: 'സൂര്യൻ', translation: 'Sun', emoji: '☀️' },
    { term: 'നന്ദി', translation: 'Thank you', emoji: '🙏' },
  ],
  kannada: [
    { term: 'ಅಮ್ಮ', translation: 'Mother', emoji: '👩' },
    { term: 'ಅಪ್ಪ', translation: 'Father', emoji: '👨' },
    { term: 'ನೀರು', translation: 'Water', emoji: '💧' },
    { term: 'ಮನೆ', translation: 'House', emoji: '🏠' },
    { term: 'ಹೂವು', translation: 'Flower', emoji: '🌸' },
    { term: 'ಚಂದ್ರ', translation: 'Moon', emoji: '🌙' },
    { term: 'ಸೂರ್ಯ', translation: 'Sun', emoji: '☀️' },
    { term: 'ಧನ್ಯವಾದಗಳು', translation: 'Thank you', emoji: '🙏' },
  ],
};
