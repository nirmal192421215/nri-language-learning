import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSrsCard,
  reviewSrsCard,
  getDueCards,
  countMasteredCards,
  mergeDeckWithCards,
  STARTER_DECKS,
} from '../../utils/srs.ts';

test('SM-2 schedules intervals correctly across again/hard/good/easy ratings', () => {
  const t0 = 1_700_000_000_000;
  let card = createSrsCard({ term: 'நன்றி', translation: 'Thank you', emoji: '🙏' }, t0);

  assert.equal(card.reps, 0);
  assert.equal(getDueCards([card], t0).length, 1);

  card = reviewSrsCard(card, 'good', t0);
  assert.equal(card.reps, 1);
  assert.equal(card.intervalDays, 1);
  assert.equal(getDueCards([card], t0).length, 0);

  card = reviewSrsCard(card, 'good', t0);
  assert.equal(card.reps, 2);
  assert.equal(card.intervalDays, 3);
  assert.equal(countMasteredCards([card]), 1);

  const easy = reviewSrsCard(card, 'easy', t0);
  assert.ok(easy.intervalDays > card.intervalDays);

  const lapsed = reviewSrsCard(easy, 'again', t0);
  assert.equal(lapsed.reps, 0);
  assert.equal(lapsed.lapses, 1);
  assert.equal(lapsed.intervalDays, 0);
});

test('mergeDeckWithCards deduplicates existing cards and covers all 5 languages', () => {
  const initial = mergeDeckWithCards([], STARTER_DECKS.tamil);
  const merged = mergeDeckWithCards(initial, [
    STARTER_DECKS.tamil[0],
    { term: 'மலர்', translation: 'Blossom', emoji: '🌺' },
  ]);
  assert.equal(merged.length, STARTER_DECKS.tamil.length + 1);
  assert.deepEqual(Object.keys(STARTER_DECKS).sort(), [
    'hindi',
    'kannada',
    'malayalam',
    'tamil',
    'telugu',
  ]);
});
