import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Image,
  Pressable,
  Platform,
  TextInput,
  ScrollView,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  withSpring,
  FadeInUp,
  FadeOutDown,
} from 'react-native-reanimated';
import { Colors, Fonts, Radius, Shadow } from './KidsTheme';
import { MASCOT_IMAGES, MASCOT_NAME, MascotMood } from '../constants/mascot';
import { useAuth } from '../context/AuthContext';
import { generateTutorResponse } from '../utils/ai';
import { speakText } from '../utils/speech';
import { SPEECH_CODES } from '../constants/translations';
import { mergeDeckWithCards, SrsCard } from '../utils/srs';

type HelperMsg = {
  id: string;
  sender: 'user' | 'tutor';
  text: string;
  isError?: boolean;
  saved?: boolean;
};

type QuickAction = { label: string; prompt: string };
type DailyMission = { day: string; asked: boolean; listened: boolean; saved: boolean };

function todayUtcKey(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${d.getUTCMonth() + 1}-${d.getUTCDate()}`;
}

function getContextActions(pathname: string): QuickAction[] {
  if (pathname.includes('/games')) {
    return [
      { label: '🎮 Game tips', prompt: 'Give me one quick tip to score higher in language games!' },
      { label: '🗣️ Accent tip', prompt: 'How can I sound more natural when speaking?' },
      { label: '⚡ Challenge me', prompt: 'Give me one quick speed translation challenge!' },
      { label: '🏆 Fast XP', prompt: 'Give me a fun 1-sentence study boost for today.' },
    ];
  }
  if (pathname.includes('/culture')) {
    return [
      { label: '🌺 Festival fact', prompt: 'Tell me one fun festival word with native script!' },
      { label: '📖 Mini story', prompt: 'Share one tiny cheerful sentence about heritage culture.' },
      { label: '🙏 Respect word', prompt: 'How do I greet elders warmly?' },
      { label: '❓ Culture quiz', prompt: 'Ask me one fun easy cultural quiz question!' },
    ];
  }
  if (pathname.includes('/practice')) {
    return [
      { label: '🪞 Simpler way', prompt: 'Explain a basic greeting in the simplest way for kids!' },
      { label: '📝 Example', prompt: 'Give me one easy everyday example sentence.' },
      { label: '🐢 Say slowly', prompt: 'Teach me one word I should practice saying slowly.' },
      { label: '🧠 Memory trick', prompt: 'Give me a fun trick to remember one new word!' },
    ];
  }
  return [
    { label: '✨ New word', prompt: 'Teach me one easy fun word with its meaning and native script.' },
    { label: '❓ Mini quiz', prompt: 'Ask me one fun beginner quiz question!' },
    { label: '🙏 Phrases', prompt: 'How do I say thank you and please?' },
    { label: '💡 Study tip', prompt: 'Give me one super short tip to learn faster today!' },
  ];
}

function extractSaveablePair(text: string): { term: string; translation: string } | null {
  // Strip wrapping quotes so '"Amma" (അമ്മ)' and 'Namaskaram (നമസ്കാരം)' both match cleanly
  const normalized = text.replace(/["'“”‘’*`]/g, '');
  const parenMatch = normalized.match(/([A-Za-z][A-Za-z\s-]{1,28})\s*\(([\u0900-\u0DFF\s]{1,32})\)/);
  if (parenMatch) {
    return { term: parenMatch[2].trim(), translation: parenMatch[1].trim() };
  }
  const reverseMatch = normalized.match(/([\u0900-\u0DFF\s]{1,32})\s*\(([A-Za-z][A-Za-z\s-]{1,28})\)/);
  if (reverseMatch) {
    return { term: reverseMatch[1].trim(), translation: reverseMatch[2].trim() };
  }
  return null;
}

interface MascotAssistantProps {
  message?: string;
  bottomOffset?: number;
}

export default function MascotAssistant({
  message = `Hi! Tap ${MASCOT_NAME} for AI help ✨`,
  bottomOffset = 24,
}: MascotAssistantProps) {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname() || '/';
  const { width, height } = useWindowDimensions();
  const isMobile = width < 768;
  const scrollRef = useRef<ScrollView>(null);
  const celebrateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recognitionRef = useRef<any>(null);

  const lang = user?.learningLanguage || 'tamil';
  const langLabel = lang.charAt(0).toUpperCase() + lang.slice(1);
  const firstName =
    user?.name && user.name !== '[object Object]' ? user.name.split(' ')[0] : 'champ';

  const buddyStorageKey = `@buddy_${user?.id || 'guest'}_${lang}`;
  const srsStorageKey = `@srs_${user?.id || 'guest'}_${lang}`;
  const missionStorageKey = `@mission_${user?.id || 'guest'}`;

  const defaultWelcome = useMemo<HelperMsg>(
    () => ({
      id: 'welcome',
      sender: 'tutor',
      text: `Hi ${firstName}! I'm ${MASCOT_NAME}, your ${langLabel} Study Buddy! Tap any button below or ask me anything. 👋`,
    }),
    [firstName, langLabel]
  );

  const [isOpen, setIsOpen] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [input, setInput] = useState('');
  const [isThinking, setIsThinking] = useState(false);
  const [isCelebrating, setIsCelebrating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [messages, setMessages] = useState<HelperMsg[]>([defaultWelcome]);
  const [mission, setMission] = useState<DailyMission>({
    day: todayUtcKey(),
    asked: false,
    listened: false,
    saved: false,
  });

  const canUseMic =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

  const quickActions = useMemo(() => getContextActions(pathname), [pathname]);

  const currentMood: MascotMood = isThinking
    ? 'thinking'
    : isCelebrating
    ? 'celebrate'
    : pathname.includes('/culture') || pathname.includes('/practice')
    ? 'reading'
    : 'wave';

  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const pulse = useSharedValue(1);

  useEffect(() => {
    translateY.value = withRepeat(
      withSequence(
        withTiming(-6, { duration: 2000, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 2000, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    pulse.value = withRepeat(
      withSequence(withTiming(1.18, { duration: 950 }), withTiming(1, { duration: 950 })),
      -1,
      true
    );

    // Auto-hide hint bubble after 4 seconds so cards & tags stay completely unobstructed
    const hintTimer = setTimeout(() => setShowHint(false), 4000);
    return () => {
      clearTimeout(hintTimer);
      if (celebrateTimerRef.current) clearTimeout(celebrateTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {}
    };
  }, []);

  // Load saved Buddy chat history & daily micro-mission
  useEffect(() => {
    let active = true;
    const loadState = async () => {
      try {
        const [rawChat, rawMission] = await Promise.all([
          AsyncStorage.getItem(buddyStorageKey),
          AsyncStorage.getItem(missionStorageKey),
        ]);
        if (!active) return;

        if (rawChat) {
          const parsed = JSON.parse(rawChat);
          if (Array.isArray(parsed) && parsed.length > 0) setMessages(parsed.slice(-24));
        } else {
          setMessages([defaultWelcome]);
        }

        const today = todayUtcKey();
        if (rawMission) {
          const parsedM = JSON.parse(rawMission) as DailyMission;
          if (parsedM?.day === today) setMission(parsedM);
        }
      } catch {
        // Keep clean defaults
      }
    };
    loadState();
    return () => {
      active = false;
    };
  }, [buddyStorageKey, missionStorageKey, defaultWelcome]);

  const updateMission = async (patch: Partial<DailyMission>) => {
    const today = todayUtcKey();
    setMission((prev) => {
      const base = prev.day === today ? prev : { day: today, asked: false, listened: false, saved: false };
      const next = { ...base, ...patch };
      AsyncStorage.setItem(missionStorageKey, JSON.stringify(next)).catch(() => {});
      return next;
    });
  };

  const triggerCelebrate = () => {
    setIsCelebrating(true);
    if (celebrateTimerRef.current) clearTimeout(celebrateTimerRef.current);
    celebrateTimerRef.current = setTimeout(() => setIsCelebrating(false), 3500);
  };

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));
  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const speakMessage = (msg: HelperMsg) => {
    const nativeMatch = msg.text.match(/[\u0900-\u0DFF]+(?:\s+[\u0900-\u0DFF]+)*/);
    const spoken = nativeMatch ? nativeMatch[0] : msg.text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '');
    const spokenLang = nativeMatch ? lang : 'en';
    updateMission({ listened: true });
    speakText(spoken, spokenLang, {
      onStart: () => setSpeakingId(msg.id),
      onDone: () => setSpeakingId(null),
    });
  };

  const askAssistant = async (raw: string) => {
    const text = raw.trim();
    if (!text || isThinking) return;
    setInput('');

    const userMsg: HelperMsg = { id: `${Date.now()}-u`, sender: 'user', text };
    const nextList = [...messages, userMsg].slice(-24);
    setMessages(nextList);
    AsyncStorage.setItem(buddyStorageKey, JSON.stringify(nextList)).catch(() => {});
    setIsThinking(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    const history = nextList
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => `${m.sender === 'user' ? 'User' : 'Tutor'}: ${m.text}`)
      .join('\n');

    try {
      const reply = await generateTutorResponse(
        history,
        text,
        user?.level || 'Beginner - Level 1',
        lang
      );
      const replyMsg: HelperMsg = { id: `${Date.now()}-t`, sender: 'tutor', text: reply };
      setMessages((prev) => {
        const updated = [...prev, replyMsg].slice(-24);
        AsyncStorage.setItem(buddyStorageKey, JSON.stringify(updated)).catch(() => {});
        return updated;
      });
      updateMission({ asked: true });
      triggerCelebrate();
      if (autoSpeak) speakMessage(replyMsg);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `${Date.now()}-e`,
          sender: 'tutor',
          isError: true,
          text:
            err?.status === 401
              ? 'Sign in first so I can answer with AI! 😊'
              : err?.message || 'Oops, I need a quick breather — try again in a second!',
        },
      ]);
    } finally {
      setIsThinking(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  const saveWordToDeck = async (msg: HelperMsg, pair: { term: string; translation: string }) => {
    try {
      const raw = await AsyncStorage.getItem(srsStorageKey);
      const existing: SrsCard[] = raw ? JSON.parse(raw) : [];
      const merged = mergeDeckWithCards(Array.isArray(existing) ? existing : [], [
        { term: pair.term, translation: pair.translation, emoji: '⭐' },
      ]);
      await AsyncStorage.setItem(srsStorageKey, JSON.stringify(merged));
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? { ...m, saved: true } : m)));
      updateMission({ saved: true });
      triggerCelebrate();
    } catch {
      // Ignore storage error cleanly
    }
  };

  const toggleVoiceInput = () => {
    if (!canUseMic) return;
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) return;

    const rec = new SpeechRecognition();
    recognitionRef.current = rec;
    rec.lang = SPEECH_CODES[lang] ? 'en-IN' : 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInput(transcript.trim());
        askAssistant(transcript.trim());
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    setIsListening(true);
    try {
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const clearBuddyChat = async () => {
    setMessages([defaultWelcome]);
    await AsyncStorage.removeItem(buddyStorageKey);
  };

  const missionDoneCount =
    (mission.asked ? 1 : 0) + (mission.listened ? 1 : 0) + (mission.saved ? 1 : 0);

  const effectiveBottom = isMobile ? Math.max(bottomOffset, 102) : bottomOffset;
  const avatarOuter = isMobile ? 64 : 74;
  const avatarInner = avatarOuter - 8;
  const panelWidth = Math.min(368, width - 24);
  const panelMaxHeight = Math.min(520, height - effectiveBottom - 96);

  return (
    <View style={[styles.container, { bottom: effectiveBottom }]} pointerEvents="box-none">
      {/* Interactive Milo AI Study Buddy Panel */}
      {isOpen && (
        <Animated.View
          entering={FadeInUp.springify().damping(15)}
          exiting={FadeOutDown.duration(180)}
          style={[styles.panel, { width: panelWidth, maxHeight: panelMaxHeight }]}
        >
          {/* Header */}
          <LinearGradient
            colors={['#7C3AED', '#4F46E5']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.panelHeader}
          >
            <View style={styles.headerAvatarWrap}>
              <Image source={MASCOT_IMAGES[currentMood]} style={styles.headerAvatar} />
              <View style={styles.headerOnline} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle}>{MASCOT_NAME} · Study Buddy</Text>
              <Text style={styles.headerSub}>AI {langLabel} Helper · Kid-safe</Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Toggle auto-read replies"
              onPress={() => setAutoSpeak((v) => !v)}
              style={[styles.iconChip, autoSpeak && { backgroundColor: '#22C55E' }]}
            >
              <Text style={styles.iconChipText}>{autoSpeak ? '🔊' : '🔇'}</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Clear chat"
              onPress={clearBuddyChat}
              style={styles.iconChip}
            >
              <Text style={styles.iconChipText}>🗑️</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close Milo"
              onPress={() => setIsOpen(false)}
              style={styles.closeBtn}
            >
              <Text style={styles.closeBtnText}>✕</Text>
            </Pressable>
          </LinearGradient>

          {/* Daily Micro-Mission Progress Strip */}
          <View style={styles.missionBar}>
            <Text style={styles.missionLabel}>
              🎯 Today {missionDoneCount}/3
            </Text>
            <View style={styles.missionPills}>
              <Text style={[styles.missionPill, mission.asked && styles.missionPillDone]}>
                {mission.asked ? '✓ Ask' : 'Ask'}
              </Text>
              <Text style={[styles.missionPill, mission.listened && styles.missionPillDone]}>
                {mission.listened ? '✓ Hear' : 'Hear'}
              </Text>
              <Text style={[styles.missionPill, mission.saved && styles.missionPillDone]}>
                {mission.saved ? '✓ Save' : 'Save'}
              </Text>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open full AI tutor"
              onPress={() => {
                setIsOpen(false);
                router.push('/practice/communication' as any);
              }}
            >
              <Text style={styles.fullLink}>Full →</Text>
            </Pressable>
          </View>

          {/* Messages */}
          <ScrollView
            ref={scrollRef}
            style={styles.msgList}
            contentContainerStyle={styles.msgContent}
            showsVerticalScrollIndicator={false}
          >
            {messages.map((msg) => {
              const isUser = msg.sender === 'user';
              const savePair = !isUser && !msg.isError ? extractSaveablePair(msg.text) : null;
              return (
                <View
                  key={msg.id}
                  style={[
                    styles.bubbleRow,
                    isUser ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' },
                  ]}
                >
                  <View
                    style={[
                      styles.chatBubble,
                      isUser
                        ? styles.userBubble
                        : msg.isError
                        ? styles.errorBubble
                        : styles.tutorBubble,
                    ]}
                  >
                    <Text
                      style={[
                        styles.chatText,
                        isUser ? styles.userText : msg.isError ? styles.errorText : styles.tutorText,
                      ]}
                    >
                      {msg.text}
                    </Text>

                    {!isUser && !msg.isError && (
                      <View style={styles.msgActions}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Hear reply"
                          onPress={() => speakMessage(msg)}
                          style={styles.hearBtn}
                        >
                          <Text style={styles.hearBtnText}>
                            {speakingId === msg.id ? '🔊 Playing...' : '🔊 Hear it'}
                          </Text>
                        </Pressable>

                        {savePair && (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Save word to flashcards"
                            onPress={() => saveWordToDeck(msg, savePair)}
                            disabled={Boolean(msg.saved)}
                            style={[styles.saveBtn, msg.saved && styles.saveBtnDone]}
                          >
                            <Text style={[styles.saveBtnText, msg.saved && { color: '#166534' }]}>
                              {msg.saved ? '✓ Saved!' : '⭐ Save word'}
                            </Text>
                          </Pressable>
                        )}
                      </View>
                    )}
                  </View>
                </View>
              );
            })}

            {isThinking && (
              <View style={[styles.chatBubble, styles.tutorBubble, styles.thinkingRow]}>
                <ActivityIndicator size="small" color="#7C3AED" />
                <Text style={styles.thinkingText}>{MASCOT_NAME} is thinking...</Text>
              </View>
            )}
          </ScrollView>

          {/* Clean 2x2 Context-Aware Quick Chips (Zero Cutoff!) */}
          <View style={styles.quickGrid}>
            {quickActions.map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                onPress={() => askAssistant(item.prompt)}
                disabled={isThinking}
                style={styles.quickChip}
              >
                <Text style={styles.quickChipText} numberOfLines={1}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </View>

          {/* Input + Voice Mic + Send */}
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              placeholder={`Ask ${MASCOT_NAME} about ${langLabel}...`}
              placeholderTextColor={Colors.textLight}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => askAssistant(input)}
              returnKeyType="send"
            />
            {canUseMic && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isListening ? 'Stop listening' : 'Ask with voice'}
                onPress={toggleVoiceInput}
                style={[styles.micBtn, isListening && { backgroundColor: '#EF4444' }]}
              >
                <Text style={{ fontSize: 15 }}>{isListening ? '⏹' : '🎙️'}</Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send question"
              onPress={() => askAssistant(input)}
              disabled={!input.trim() || isThinking}
              style={[styles.sendBtn, (!input.trim() || isThinking) && { opacity: 0.5 }]}
            >
              <Text style={styles.sendBtnText}>➤</Text>
            </Pressable>
          </View>
        </Animated.View>
      )}

      {/* Compact Floating Pixar 3D Mascot Trigger */}
      <Animated.View style={[styles.row, floatStyle]} pointerEvents="box-none">
        {!isOpen && showHint && (
          <View style={styles.bubbleWrap}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Ask ${MASCOT_NAME}`}
              onPress={() => {
                setShowHint(false);
                setIsOpen(true);
              }}
              style={styles.bubble}
            >
              <Text style={styles.bubbleText} numberOfLines={2}>
                {message}
              </Text>
              <Text style={styles.bubbleHint}>Tap {MASCOT_NAME} · Ask AI ✨</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss hint"
              onPress={() => setShowHint(false)}
              style={styles.dismissDot}
            >
              <Text style={styles.dismissDotText}>×</Text>
            </Pressable>
            <View style={styles.bubbleTail} pointerEvents="none" />
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isOpen ? `Close ${MASCOT_NAME}` : `Open ${MASCOT_NAME} AI Study Buddy`}
          onPressIn={() => {
            scale.value = withSpring(0.92, { damping: 10 });
          }}
          onPressOut={() => {
            scale.value = withSpring(1, { damping: 10 });
          }}
          onPress={() => {
            setShowHint(false);
            setIsOpen((prev) => !prev);
          }}
          style={styles.avatarWrap}
        >
          <LinearGradient
            colors={['#FDE047', '#F59E0B']}
            style={[
              styles.avatarRing,
              { width: avatarOuter, height: avatarOuter, borderRadius: avatarOuter / 2 },
            ]}
          >
            <Image
              source={MASCOT_IMAGES[currentMood]}
              style={[
                styles.monkeyImage,
                { width: avatarInner, height: avatarInner, borderRadius: avatarInner / 2 },
              ]}
            />
          </LinearGradient>
          <Animated.View style={[styles.aiBadge, pulseStyle]}>
            <Text style={styles.aiBadgeText}>{isOpen ? '✕' : 'AI'}</Text>
          </Animated.View>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 16,
    zIndex: 200,
    alignItems: 'flex-end',
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  bubbleWrap: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  bubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minWidth: 150,
    maxWidth: 215,
    borderWidth: 2,
    borderColor: '#7C3AED',
    zIndex: 2,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 8px 24px rgba(124,58,237,0.22)' }
      : { ...Shadow.purple }),
  },
  bubbleText: {
    fontFamily: Fonts.body,
    fontSize: 12,
    lineHeight: 16,
    color: Colors.textDark,
    textAlign: 'center',
  },
  bubbleHint: {
    fontFamily: Fonts.bodySemi,
    fontSize: 10,
    color: '#7C3AED',
    textAlign: 'center',
    marginTop: 2,
  },
  bubbleTail: {
    position: 'absolute',
    right: -6,
    width: 12,
    height: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderColor: '#7C3AED',
    transform: [{ rotate: '45deg' }],
    zIndex: 3,
  },
  dismissDot: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#1E1B4B',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  dismissDotText: {
    color: '#FFFFFF',
    fontSize: 12,
    lineHeight: 14,
    fontWeight: 'bold',
  },
  avatarWrap: { position: 'relative' },
  avatarRing: {
    padding: 4,
    justifyContent: 'center',
    alignItems: 'center',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 10px 26px rgba(245,158,11,0.45)' }
      : { ...Shadow.yellow }),
  },
  monkeyImage: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  aiBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    backgroundColor: '#16A34A',
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  aiBadgeText: {
    color: '#FFFFFF',
    fontFamily: Fonts.bodyBold,
    fontSize: 10,
  },

  // Panel
  panel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#DDD6FE',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 20px 56px rgba(76,29,149,0.26)' }
      : { elevation: 18 }),
  },
  panelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 11,
    gap: 8,
  },
  headerAvatarWrap: { position: 'relative' },
  headerAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: '#FDE047',
  },
  headerOnline: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  headerTitle: { fontFamily: Fonts.heading, fontSize: 15, color: '#FFFFFF' },
  headerSub: { fontFamily: Fonts.bodySemi, fontSize: 10, color: 'rgba(255,255,255,0.88)' },
  iconChip: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconChipText: { fontSize: 14 },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: 'bold' },

  missionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: '#F5F3FF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDE9FE',
    gap: 6,
  },
  missionLabel: { fontFamily: Fonts.body, fontSize: 11, color: '#5B21B6' },
  missionPills: { flexDirection: 'row', gap: 5 },
  missionPill: {
    fontFamily: Fonts.bodySemi,
    fontSize: 10,
    color: '#6B7280',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 99,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  missionPillDone: {
    color: '#166534',
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  fullLink: { fontFamily: Fonts.body, fontSize: 11, color: '#4F46E5' },

  msgList: { maxHeight: 210, backgroundColor: '#FAF5FF' },
  msgContent: { padding: 12, gap: 10 },
  bubbleRow: { flexDirection: 'row', width: '100%' },
  chatBubble: {
    maxWidth: '86%',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 16,
  },
  userBubble: { backgroundColor: '#6D28D9', borderBottomRightRadius: 4 },
  tutorBubble: {
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 4,
    borderWidth: 1.5,
    borderColor: '#EDE9FE',
  },
  errorBubble: {
    backgroundColor: '#FEF2F2',
    borderBottomLeftRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
  },
  chatText: { fontFamily: Fonts.bodySemi, fontSize: 13, lineHeight: 19 },
  userText: { color: '#FFFFFF' },
  tutorText: { color: Colors.textDark },
  errorText: { color: '#B91C1C' },
  msgActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7 },
  hearBtn: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  hearBtnText: { fontFamily: Fonts.body, fontSize: 11, color: '#047857' },
  saveBtn: {
    backgroundColor: '#FEF9C3',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: '#FDE047',
  },
  saveBtnDone: {
    backgroundColor: '#DCFCE7',
    borderColor: '#86EFAC',
  },
  saveBtnText: { fontFamily: Fonts.body, fontSize: 11, color: '#854D0E' },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start' },
  thinkingText: { fontFamily: Fonts.bodySemi, fontSize: 12, color: Colors.textMid },

  // Clean 2x2 Grid — zero cutoff!
  quickGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    padding: 10,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#EDE9FE',
  },
  quickChip: {
    flexBasis: '48%',
    flexGrow: 1,
    backgroundColor: '#F5F3FF',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    alignItems: 'center',
  },
  quickChipText: { fontFamily: Fonts.bodySemi, fontSize: 12, color: '#5B21B6' },

  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  input: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontFamily: Fonts.bodyReg,
    fontSize: 13,
    color: Colors.textDark,
  },
  micBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F5F3FF',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#6D28D9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: 'bold' },
});
