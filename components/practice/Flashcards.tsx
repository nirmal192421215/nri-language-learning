import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, ScrollView } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Animated, { FadeInUp, useSharedValue, useAnimatedStyle, withTiming, SlideInRight } from 'react-native-reanimated';
import { generateFlashcardLesson } from '../../utils/ai';
import { speakText } from '../../utils/speech';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../KidsTheme';
import {
  SrsCard,
  SrsRating,
  STARTER_DECKS,
  countMasteredCards,
  getDueCards,
  mergeDeckWithCards,
  reviewSrsCard,
} from '../../utils/srs';

const RATING_OPTIONS: Array<{ key: SrsRating; label: string; hint: string; bg: string; border: string; text: string }> = [
  { key: 'again', label: 'Again', hint: '1 min', bg: '#FEE2E2', border: '#EF4444', text: '#B91C1C' },
  { key: 'hard', label: 'Hard', hint: 'Soon', bg: '#FEF3C7', border: '#F59E0B', text: '#92400E' },
  { key: 'good', label: 'Good', hint: 'Later', bg: '#DCFCE7', border: '#22C55E', text: '#166534' },
  { key: 'easy', label: 'Easy', hint: '4d+', bg: '#E0F2FE', border: '#0EA5E9', text: '#075985' },
];

export default function Flashcards({ skill, title }: { skill: string; title: string }) {
  const { user, updateProgress, completeModule } = useAuth();
  const router = useRouter();

  const lang = user?.learningLanguage || 'tamil';
  const storageKey = `@srs_${user?.id || 'guest'}_${lang}`;

  const [deck, setDeck] = useState<SrsCard[]>([]);
  const [sessionQueue, setSessionQueue] = useState<SrsCard[]>([]);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [xpEarned, setXpEarned] = useState(0);
  const [hasFlipped, setHasFlipped] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isFetchingNew, setIsFetchingNew] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const isFlipped = useSharedValue(0);

  const saveDeck = useCallback(
    async (nextDeck: SrsCard[]) => {
      setDeck(nextDeck);
      try {
        await AsyncStorage.setItem(storageKey, JSON.stringify(nextDeck));
      } catch {
        // Ignore storage quota errors cleanly
      }
    },
    [storageKey]
  );

  const loadNewAiCards = useCallback(
    async (currentDeck: SrsCard[], quiet = false) => {
      if (!user) return currentDeck;
      if (!quiet) setIsFetchingNew(true);
      setNotice(null);
      try {
        const generated = await generateFlashcardLesson(title, user.level, lang);
        const merged = mergeDeckWithCards(currentDeck, generated);
        await saveDeck(merged);
        const newDue = getDueCards(merged);
        setSessionQueue(newDue.slice(0, 10));
        setIsFinished(false);
        return merged;
      } catch {
        const fallback = STARTER_DECKS[lang] || STARTER_DECKS.tamil;
        const merged = mergeDeckWithCards(currentDeck, fallback);
        await saveDeck(merged);
        if (!quiet) {
          setNotice('Using your offline starter deck while AI tutor wakes up.');
        }
        const due = getDueCards(merged);
        setSessionQueue((due.length > 0 ? due : merged).slice(0, 10));
        setIsFinished(false);
        return merged;
      } finally {
        if (!quiet) setIsFetchingNew(false);
      }
    },
    [lang, saveDeck, title, user]
  );

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const raw = await AsyncStorage.getItem(storageKey);
        let stored: SrsCard[] = [];
        try {
          const parsed = raw ? JSON.parse(raw) : [];
          stored = Array.isArray(parsed) ? parsed : [];
        } catch {
          stored = [];
        }

        if (stored.length === 0) {
          const starter = STARTER_DECKS[lang] || STARTER_DECKS.tamil;
          stored = mergeDeckWithCards([], starter);
          await AsyncStorage.setItem(storageKey, JSON.stringify(stored));
        }

        if (!active) return;
        setDeck(stored);
        const due = getDueCards(stored);
        if (due.length > 0) {
          setSessionQueue(due.slice(0, 10));
        } else {
          // Everything mastered/scheduled: offer practice of the earliest upcoming cards
          const upcoming = [...stored].sort((a, b) => a.nextReviewAt - b.nextReviewAt);
          setSessionQueue(upcoming.slice(0, 5));
          setNotice('All caught up! Reviewing your next upcoming words or tap "Learn New Words".');
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };
    init();
    return () => {
      active = false;
    };
  }, [lang, storageKey]);

  const flipCard = () => {
    const nextVal = isFlipped.value === 0 ? 1 : 0;
    isFlipped.value = withTiming(nextVal, { duration: 280 });
    setHasFlipped(true);
  };

  const speakTerm = (term: string, slow = false) => {
    speakText(term, lang, {
      slow,
      onStart: () => setIsSpeaking(true),
      onDone: () => setIsSpeaking(false),
    });
  };

  const handleRate = async (rating: SrsRating) => {
    const currentCard = sessionQueue[0];
    if (!currentCard) return;

    const updatedCard = reviewSrsCard(currentCard, rating);
    const nextDeck = deck.map((c) => (c.id === updatedCard.id ? updatedCard : c));
    await saveDeck(nextDeck);

    const rest = sessionQueue.slice(1);
    const nextQueue = rating === 'again' ? [...rest, updatedCard] : rest;

    setReviewedCount((c) => c + 1);
    if (rating !== 'again') setXpEarned((x) => x + 5);

    isFlipped.value = 0;
    setHasFlipped(false);

    if (nextQueue.length === 0) {
      setIsFinished(true);
    } else {
      setSessionQueue(nextQueue);
    }
  };

  const handleComplete = async () => {
    if (xpEarned > 0) await updateProgress(xpEarned);
    await completeModule(skill.toLowerCase());
    router.replace('/(tabs)');
  };

  const frontAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${isFlipped.value * 180}deg` }],
    opacity: isFlipped.value < 0.5 ? 1 : 0,
    zIndex: isFlipped.value < 0.5 ? 1 : 0,
  }));

  const backAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${(isFlipped.value - 1) * 180}deg` }],
    opacity: isFlipped.value > 0.5 ? 1 : 0,
    zIndex: isFlipped.value > 0.5 ? 1 : 0,
  }));

  if (isLoading) return <ActivityIndicator size="large" color="#059669" style={{ marginTop: 100 }} />;

  const dueCount = getDueCards(deck).length;
  const masteredCount = countMasteredCards(deck);

  if (isFinished) {
    return (
      <Animated.View entering={FadeInUp.springify()} style={styles.resultCard}>
        <Text style={{ fontSize: 52, marginBottom: 8 }}>🧠</Text>
        <Text style={styles.questionText}>Review Complete!</Text>
        <Text style={styles.subText}>
          {reviewedCount} reviews done · {masteredCount} of {deck.length} words mastered!
        </Text>
        <Text style={{ fontSize: 28, fontFamily: Fonts.heading, color: '#F59E0B', marginBottom: 24 }}>
          +{xpEarned} XP
        </Text>
        <View style={{ width: '100%', gap: 12 }}>
          <Pressable
            accessibilityRole="button"
            style={[styles.button, { backgroundColor: '#6366F1' }]}
            onPress={() => loadNewAiCards(deck)}
            disabled={isFetchingNew}
          >
            {isFetchingNew ? (
              <ActivityIndicator color="white" />
            ) : (
              <Text style={styles.buttonText}>✨ Learn New Words</Text>
            )}
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.button} onPress={handleComplete}>
            <Text style={styles.buttonText}>Save & Return</Text>
          </Pressable>
        </View>
      </Animated.View>
    );
  }

  const currentCard = sessionQueue[0];
  if (!currentCard) return null;

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.topRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={{ marginRight: 12 }}
        >
          <Text style={{ fontSize: 24, color: '#065F46' }}>✕</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.metaText}>
            📅 {dueCount} due · ⭐ {masteredCount}/{deck.length} mastered
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => loadNewAiCards(deck)}
          disabled={isFetchingNew}
          style={styles.newWordsBtn}
        >
          {isFetchingNew ? (
            <ActivityIndicator size="small" color="#059669" />
          ) : (
            <Text style={styles.newWordsText}>+ New</Text>
          )}
        </Pressable>
      </View>

      {notice ? <Text style={styles.noticeText}>{notice}</Text> : null}

      <Animated.View key={currentCard.id + '-' + reviewedCount} entering={SlideInRight.springify()} style={{ width: '100%', alignItems: 'center' }}>
        <View style={styles.cardContainer}>
          {/* Front */}
          <Animated.View style={[styles.card, frontAnimatedStyle]}>
            <Text style={styles.cardHint}>Tap card to flip · Spaced Repetition</Text>
            <Text style={{ fontSize: 72, marginBottom: 16 }}>{currentCard.emoji}</Text>
            <Text style={styles.nativeText}>{currentCard.term}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, zIndex: 10 }}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hear pronunciation"
                onPress={() => speakTerm(currentCard.term, false)}
                style={[styles.audioPill, isSpeaking && { backgroundColor: '#D1FAE5' }]}
              >
                <Text style={styles.audioPillText}>{isSpeaking ? '🔊 Playing...' : '🔊 Listen'}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Hear slow pronunciation"
                onPress={() => speakTerm(currentCard.term, true)}
                style={styles.audioPill}
              >
                <Text style={styles.audioPillText}>🐢 Slow</Text>
              </Pressable>
            </View>
          </Animated.View>

          {/* Back */}
          <Animated.View style={[styles.card, styles.cardBack, backAnimatedStyle]}>
            <Text style={styles.cardHint}>How well did you remember?</Text>
            <Text style={{ fontSize: 64, marginBottom: 12 }}>{currentCard.emoji}</Text>
            <Text style={styles.englishText}>{currentCard.translation}</Text>
            <Text style={styles.backNativeText}>{currentCard.term}</Text>
          </Animated.View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Flip flashcard"
            style={[StyleSheet.absoluteFill, { bottom: 68 }]}
            onPress={flipCard}
          />
        </View>

        <Text style={styles.queueText}>
          {sessionQueue.length} card{sessionQueue.length === 1 ? '' : 's'} left in this session
        </Text>

        {!hasFlipped ? (
          <Pressable accessibilityRole="button" style={styles.button} onPress={flipCard}>
            <Text style={styles.buttonText}>Show Answer 👀</Text>
          </Pressable>
        ) : (
          <View style={styles.ratingGrid}>
            {RATING_OPTIONS.map((opt) => (
              <Pressable
                key={opt.key}
                accessibilityRole="button"
                accessibilityLabel={`Rate ${opt.label}`}
                onPress={() => handleRate(opt.key)}
                style={[styles.ratingBtn, { backgroundColor: opt.bg, borderColor: opt.border }]}
              >
                <Text style={[styles.ratingLabel, { color: opt.text }]}>{opt.label}</Text>
                <Text style={[styles.ratingHint, { color: opt.text }]}>{opt.hint}</Text>
              </Pressable>
            ))}
          </View>
        )}
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: { paddingBottom: 40, alignItems: 'center', width: '100%', maxWidth: 780, alignSelf: 'center' },
  topRow: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 780, marginBottom: 20, paddingHorizontal: 4 },
  title: { fontSize: 22, fontFamily: Fonts.heading, color: '#065F46' },
  metaText: { fontSize: 13, fontFamily: Fonts.bodySemi, color: '#047857', marginTop: 2 },
  newWordsBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 2,
    borderColor: Colors.green,
  },
  newWordsText: { fontFamily: Fonts.body, fontSize: 13, color: Colors.greenDark },
  noticeText: {
    width: '100%',
    backgroundColor: '#FEF3C7',
    color: '#92400E',
    padding: 10,
    borderRadius: Radius.md,
    fontFamily: Fonts.bodySemi,
    fontSize: 12,
    textAlign: 'center',
    marginBottom: 14,
  },
  resultCard: { backgroundColor: 'white', borderRadius: 24, padding: 30, alignItems: 'center' },
  questionText: { fontSize: 26, fontFamily: Fonts.heading, color: '#1F2937', textAlign: 'center', marginBottom: 8 },
  subText: { fontSize: 15, fontFamily: Fonts.bodySemi, color: '#4B5563', textAlign: 'center', marginBottom: 14 },
  cardContainer: {
    width: '100%',
    maxWidth: 420,
    height: 360,
    position: 'relative',
    transform: [{ perspective: 1000 }],
  },
  card: {
    ...(StyleSheet.absoluteFill as any),
    backgroundColor: 'white',
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    boxShadow: '0px 18px 36px rgba(0,0,0,0.08)',
    elevation: 10,
    backfaceVisibility: 'hidden',
  },
  cardBack: {
    backgroundColor: '#ECFDF5',
    borderWidth: 2.5,
    borderColor: '#10B981',
  },
  nativeText: { fontSize: 44, fontFamily: Fonts.heading, color: '#065F46', textAlign: 'center' },
  englishText: { fontSize: 34, fontFamily: Fonts.heading, color: '#1F2937', textAlign: 'center' },
  backNativeText: { fontSize: 20, fontFamily: Fonts.bodySemi, color: '#059669', marginTop: 8 },
  cardHint: { position: 'absolute', top: 18, fontSize: 11, fontFamily: Fonts.bodySemi, color: '#9CA3AF', textTransform: 'uppercase', letterSpacing: 1 },
  audioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#ECFDF5',
    borderRadius: Radius.pill,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderWidth: 1.5,
    borderColor: '#10B981',
    zIndex: 10,
  },
  audioPillText: { fontFamily: Fonts.body, fontSize: 13, color: '#047857' },
  queueText: { fontFamily: Fonts.bodySemi, fontSize: 13, color: '#6B7280', marginTop: 16, marginBottom: 14 },
  ratingGrid: { flexDirection: 'row', width: '100%', maxWidth: 420, gap: 8 },
  ratingBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 16,
    borderWidth: 2,
    alignItems: 'center',
  },
  ratingLabel: { fontFamily: Fonts.body, fontSize: 14 },
  ratingHint: { fontFamily: Fonts.bodyReg, fontSize: 11, marginTop: 2 },
  button: {
    backgroundColor: '#047857',
    padding: 18,
    minHeight: 56,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    maxWidth: 420,
    elevation: 4,
    boxShadow: '0px 6px 16px rgba(4,120,87,0.3)',
  },
  buttonText: { color: '#FFFFFF', fontSize: 17, fontFamily: Fonts.heading },
});
