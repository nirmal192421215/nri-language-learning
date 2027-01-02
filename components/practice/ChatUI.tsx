import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import Animated, { FadeInUp, SlideInRight, SlideInLeft } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { generateTutorResponse } from '../../utils/ai';
import { speakText } from '../../utils/speech';
import { useAuth } from '../../context/AuthContext';
import { useRouter } from 'expo-router';
import { Colors, Fonts, Radius } from '../KidsTheme';
import { MASCOT_IMAGES, MASCOT_NAME } from '../../constants/mascot';

type Message = { id: string; text: string; sender: 'user' | 'tutor'; isError?: boolean };

const QUICK_PROMPTS = [
  'Say hello!',
  'Teach me a fun word',
  'How do I say thank you?',
  'Quiz me!',
];

export default function ChatUI({ skill, title }: { skill: string; title: string }) {
  const { user, updateProgress, completeModule } = useAuth();
  const router = useRouter();
  const scrollViewRef = useRef<ScrollView>(null);

  const lang = user?.learningLanguage || 'tamil';
  const langLabel = lang.charAt(0).toUpperCase() + lang.slice(1);
  const welcomeMsg: Message = {
    id: '1',
    text: `Hey ${user?.name || 'champ'}! 👋 Ready to practice ${langLabel} together? Tap a quick prompt or say hi! 🚀`,
    sender: 'tutor',
  };

  const [messages, setMessages] = useState<Message[]>([welcomeMsg]);
  const [inputText, setInputText] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [isFinished, setIsFinished] = useState(false);
  const [leveledUp, setLeveledUp] = useState(false);
  const [newTier, setNewTier] = useState('');

  const chatStorageKey = `@chat_${user?.id || 'guest'}_${lang}_${skill}`;

  useEffect(() => {
    const loadChat = async () => {
      try {
        const stored = await AsyncStorage.getItem(chatStorageKey);
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed) && parsed.length > 0) {
            setMessages(parsed);
            setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: false }), 100);
          }
        }
      } catch {
        // Start fresh
      }
    };
    loadChat();
  }, [chatStorageKey]);

  const sendMessage = async (rawText: string) => {
    const userMessage = rawText.trim();
    if (!userMessage || isTyping) return;
    setInputText('');

    const newUserMsg: Message = { id: `${Date.now()}-u`, text: userMessage, sender: 'user' };
    const newMessages = [...messages, newUserMsg];
    setMessages(newMessages);
    AsyncStorage.setItem(chatStorageKey, JSON.stringify(newMessages));
    setIsTyping(true);
    setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 80);

    const historyString = newMessages
      .filter((m) => !m.isError)
      .slice(-10)
      .map((m) => `${m.sender === 'user' ? 'User' : 'Tutor'}: ${m.text}`)
      .join('\n');

    try {
      const response = await generateTutorResponse(
        historyString,
        userMessage,
        user?.level || 'Beginner - Level 1',
        lang
      );
      setMessages((prev) => {
        const next: Message[] = [
          ...prev,
          { id: `${Date.now()}-t`, text: response, sender: 'tutor' },
        ];
        AsyncStorage.setItem(chatStorageKey, JSON.stringify(next));
        return next;
      });
    } catch (err: any) {
      const msg =
        err?.message || 'AI tutor is taking a quick nap — please try again in a few seconds!';
      setMessages((prev) => [
        ...prev,
        { id: `${Date.now()}-e`, text: msg, sender: 'tutor', isError: true },
      ]);
    } finally {
      setIsTyping(false);
      setTimeout(() => scrollViewRef.current?.scrollToEnd({ animated: true }), 80);
    }
  };

  const handleClearChat = async () => {
    setMessages([welcomeMsg]);
    await AsyncStorage.removeItem(chatStorageKey);
  };

  const handleSpeak = (msg: Message) => {
    // Prefer speaking any native-script segment if present, else speak full message
    const nativeMatch = msg.text.match(/[\u0900-\u0DFF]+(?:\s+[\u0900-\u0DFF]+)*/);
    const speakContent = nativeMatch ? nativeMatch[0] : msg.text.replace(/[\u{1F300}-\u{1FAFF}]/gu, '');
    const speakLang = nativeMatch ? lang : 'en';
    speakText(speakContent, speakLang, {
      onStart: () => setSpeakingId(msg.id),
      onDone: () => setSpeakingId(null),
    });
  };

  const completeSession = async () => {
    const userMessageCount = messages.filter((m) => m.sender === 'user').length;
    const xpGained = userMessageCount * 5;
    await updateProgress(xpGained);
    const result = await completeModule('communication');
    if (result?.leveledUp) {
      setLeveledUp(true);
      setNewTier(result.newTier);
    } else {
      router.replace('/(tabs)');
    }
  };

  if (isFinished) {
    const userMessageCount = messages.filter((m) => m.sender === 'user').length;
    const xpGained = userMessageCount * 5;

    if (leveledUp) {
      return (
        <View style={styles.centerWrap}>
          <Animated.View entering={FadeInUp.springify()} style={[styles.card, { borderWidth: 2.5, borderColor: '#F59E0B' }]}>
            <Text style={{ fontSize: 60 }}>🎉</Text>
            <Text style={styles.titleText}>Level Up!</Text>
            <Text style={styles.subText}>
              All 6 islands complete! Welcome to <Text style={{ fontFamily: Fonts.body, color: '#059669' }}>{newTier}</Text>!
            </Text>
            <Text style={styles.xpBig}>+{xpGained} XP</Text>
            <Pressable accessibilityRole="button" style={[styles.primaryBtn, { backgroundColor: '#D97706' }]} onPress={() => router.replace('/(tabs)')}>
              <Text style={styles.primaryBtnText}>Start {newTier} Phase 🚀</Text>
            </Pressable>
          </Animated.View>
        </View>
      );
    }
    return (
      <View style={styles.centerWrap}>
        <Animated.View entering={FadeInUp.springify()} style={styles.card}>
          <Text style={{ fontSize: 48 }}>💬</Text>
          <Text style={styles.titleText}>Session Complete!</Text>
          <Text style={styles.subText}>You sent {userMessageCount} messages in {langLabel}.</Text>
          <Text style={styles.xpBig}>+{xpGained} XP</Text>
          <Pressable accessibilityRole="button" style={styles.primaryBtn} onPress={completeSession}>
            <Text style={styles.primaryBtnText}>Save & Return</Text>
          </Pressable>
        </Animated.View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.outer}>
      <View style={styles.shell}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            style={styles.backBtn}
          >
            <Text style={styles.backIcon}>✕</Text>
          </Pressable>

          <View style={styles.tutorMeta}>
            <View style={styles.tutorAvatarWrap}>
              <Image
                source={isTyping ? MASCOT_IMAGES.thinking : MASCOT_IMAGES.wave}
                style={styles.tutorAvatar}
              />
              <View style={styles.onlineDot} />
            </View>
            <View>
              <Text style={styles.headerTitle}>{title}</Text>
              <Text style={styles.headerSub}>{MASCOT_NAME} · AI {langLabel} Tutor · Kid-safe</Text>
            </View>
          </View>

          <Pressable accessibilityRole="button" accessibilityLabel="Clear chat" onPress={handleClearChat} style={styles.clearBtn}>
            <Text style={styles.clearBtnText}>Clear</Text>
          </Pressable>
        </View>

        {/* Messages */}
        <ScrollView
          ref={scrollViewRef}
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <Animated.View
                key={msg.id}
                entering={isUser ? SlideInRight.springify() : SlideInLeft.springify()}
                style={[
                  styles.messageRow,
                  isUser ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' },
                ]}
              >
                <View
                  style={[
                    styles.messageBubble,
                    isUser
                      ? styles.userBubble
                      : msg.isError
                      ? styles.errorBubble
                      : styles.tutorBubble,
                  ]}
                >
                  <Text
                    style={[
                      styles.messageText,
                      isUser ? styles.userText : msg.isError ? styles.errorText : styles.tutorText,
                    ]}
                  >
                    {msg.text}
                  </Text>
                  {!isUser && !msg.isError && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel="Hear tutor message"
                      onPress={() => handleSpeak(msg)}
                      style={styles.speakBtn}
                    >
                      <Text style={styles.speakBtnText}>
                        {speakingId === msg.id ? '🔊 Speaking...' : '🔊 Hear it'}
                      </Text>
                    </Pressable>
                  )}
                </View>
              </Animated.View>
            );
          })}

          {isTyping && (
            <View style={[styles.messageBubble, styles.tutorBubble, { flexDirection: 'row', gap: 8, alignItems: 'center' }]}>
              <ActivityIndicator size="small" color="#047857" />
              <Text style={{ fontFamily: Fonts.bodySemi, fontSize: 13, color: Colors.textMid }}>
                Thinking...
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Quick prompts */}
        <View style={{ width: '100%', backgroundColor: '#F8FAFC', borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.promptRow}
            style={{ flexGrow: 0, width: '100%' }}
          >
            {QUICK_PROMPTS.map((chip) => (
              <Pressable
                key={chip}
                accessibilityRole="button"
                onPress={() => sendMessage(chip)}
                disabled={isTyping}
                style={styles.promptChip}
              >
                <Text style={styles.promptChipText}>{chip}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>

        {/* Input bar */}
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            placeholder={`Ask your ${langLabel} tutor anything...`}
            placeholderTextColor={Colors.textLight}
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={() => sendMessage(inputText)}
            returnKeyType="send"
          />
          <Pressable
            accessibilityRole="button"
            style={[styles.sendButton, (!inputText.trim() || isTyping) && { opacity: 0.55 }]}
            onPress={() => sendMessage(inputText)}
            disabled={!inputText.trim() || isTyping}
          >
            <Text style={styles.sendText}>Send ➤</Text>
          </Pressable>
        </View>

        <Pressable accessibilityRole="button" style={styles.finishButton} onPress={() => setIsFinished(true)}>
          <Text style={styles.finishText}>Finish & Claim XP 🎉</Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center' },
  shell: {
    flex: 1,
    width: '100%',
    maxWidth: 780,
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#DCFCE7',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 16px 48px rgba(4,120,87,0.10)' }
      : { elevation: 6 }),
  },
  centerWrap: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 28,
    padding: 32,
    alignItems: 'center',
    width: '100%',
    maxWidth: 420,
    borderWidth: 2,
    borderColor: '#DCFCE7',
  },
  titleText: { fontSize: 26, fontFamily: Fonts.heading, color: Colors.textDark, textAlign: 'center', marginBottom: 8 },
  subText: { fontSize: 15, fontFamily: Fonts.bodyReg, color: Colors.textMid, textAlign: 'center', marginBottom: 14 },
  xpBig: { fontSize: 28, fontFamily: Fonts.heading, color: '#D97706', marginBottom: 24 },
  primaryBtn: { backgroundColor: '#047857', paddingVertical: 16, paddingHorizontal: 28, borderRadius: 16, alignItems: 'center', width: '100%' },
  primaryBtnText: { color: '#FFFFFF', fontSize: 17, fontFamily: Fonts.heading },

  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#ECFDF5',
    borderBottomWidth: 1.5,
    borderBottomColor: '#D1FAE5',
    gap: 12,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#D1FAE5',
  },
  backIcon: { fontSize: 16, color: '#065F46', fontWeight: 'bold' },
  tutorMeta: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tutorAvatarWrap: { position: 'relative' },
  tutorAvatar: { width: 42, height: 42, borderRadius: 21, borderWidth: 2, borderColor: '#047857' },
  onlineDot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#22C55E',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  headerTitle: { fontSize: 18, fontFamily: Fonts.heading, color: '#065F46' },
  headerSub: { fontSize: 12, fontFamily: Fonts.bodySemi, color: '#047857' },
  clearBtn: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: Radius.pill,
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  clearBtnText: { fontSize: 12, fontFamily: Fonts.body, color: '#065F46' },

  scrollContent: { padding: 18, gap: 12, paddingBottom: 24 },
  messageRow: { flexDirection: 'row', width: '100%' },
  messageBubble: {
    maxWidth: '78%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
  },
  userBubble: {
    backgroundColor: '#047857',
    borderBottomRightRadius: 4,
  },
  tutorBubble: {
    backgroundColor: '#F8FAFC',
    borderBottomLeftRadius: 4,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  errorBubble: {
    backgroundColor: '#FEF2F2',
    borderBottomLeftRadius: 4,
    borderWidth: 1.5,
    borderColor: '#FCA5A5',
  },
  messageText: { fontSize: 15, fontFamily: Fonts.bodySemi, lineHeight: 22 },
  userText: { color: '#FFFFFF' },
  tutorText: { color: Colors.textDark },
  errorText: { color: '#B91C1C' },
  speakBtn: {
    alignSelf: 'flex-start',
    marginTop: 8,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  speakBtnText: { fontSize: 11, fontFamily: Fonts.body, color: '#047857' },

  promptRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 8 },
  promptChip: {
    backgroundColor: '#FFFFFF',
    borderRadius: Radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1.5,
    borderColor: '#A7F3D0',
  },
  promptChipText: { fontFamily: Fonts.bodySemi, fontSize: 13, color: '#065F46' },

  inputContainer: {
    flexDirection: 'row',
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderColor: '#E5E7EB',
    gap: 10,
    alignItems: 'center',
  },
  input: {
    flex: 1,
    backgroundColor: '#F3F4F6',
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: Fonts.bodyReg,
    color: Colors.textDark,
  },
  sendButton: {
    backgroundColor: '#047857',
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendText: { color: '#FFFFFF', fontFamily: Fonts.body, fontSize: 14 },
  finishButton: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 12,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#FDE68A',
  },
  finishText: { color: '#92400E', fontFamily: Fonts.body, fontSize: 14 },
});
