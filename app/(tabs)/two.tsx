import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TextInput, Pressable, Image, KeyboardAvoidingView, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp, FadeInRight, FadeInLeft, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming, Easing } from 'react-native-reanimated';
import { useAuth } from '../../context/AuthContext';
import MascotAssistant from '../../components/MascotAssistant';
import { Colors, Fonts, Radius, Shadow } from '../../components/KidsTheme';
import { MASCOT_IMAGES } from '../../constants/mascot';
import { apiFetch } from '../../utils/api';

const avatars: Record<string, any> = {
  tiger: require('../../assets/avatars/tiger.png'),
  panda: require('../../assets/avatars/panda.png'),
  monkey: MASCOT_IMAGES.wave,
  elephant: require('../../assets/avatars/elephant.png'),
  lion: require('../../assets/avatars/lion.png'),
  koala: require('../../assets/avatars/koala.png'),
  giraffe: require('../../assets/avatars/giraffe.png'),
  penguin: require('../../assets/avatars/penguin.png'),
};

const BUBBLE_GRADIENTS: [string, string][] = [
  ['#BAE6FD', '#E0F2FE'],
  ['#F3E8FF', '#EDE9FE'],
  ['#DCFCE7', '#D1FAE5'],
  ['#FEF9C3', '#FEF3C7'],
  ['#FCE7F3', '#FBCFE8'],
  ['#FFEDD5', '#FED7AA'],
];
const BUBBLE_BORDERS = [Colors.sky, Colors.purple, Colors.green, Colors.yellow, Colors.pink, Colors.orange];

type Message = { _id: string; text: string; authorId?: string; authorName: string; authorAvatar: string; timestamp: string; };

function FloatingEmoji({ emoji, top, left, right, delay = 0 }: any) {
  const ty = useSharedValue(0);
  useEffect(() => {
    ty.value = withRepeat(withSequence(withTiming(-10, { duration: 2000 + delay, easing: Easing.inOut(Easing.ease) }), withTiming(0, { duration: 2000 + delay, easing: Easing.inOut(Easing.ease) })), -1, true);
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }] }));
  return <Animated.View style={[{ position: 'absolute', top, left, right }, style]}><Text style={{ fontSize: 24, opacity: 0.6 }}>{emoji}</Text></Animated.View>;
}

export default function CommunityScreen() {
  const { user } = useAuth();

  const [stats, setStats] = useState({ totalUsers: 0, totalXP: 0 });
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isPosting, setIsPosting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [postError, setPostError] = useState<string | null>(null);
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});
  const [hasMounted, setHasMounted] = useState(false);

  useEffect(() => {
    setHasMounted(true);
  }, []);

  const fetchData = useCallback(async () => {
    try {
      setLoadError(null);
      const [statsData, msgsData] = await Promise.all([
        apiFetch<{ totalUsers: number; totalXP: number }>('/community', {}, 12_000),
        apiFetch<Message[]>('/messages', {}, 12_000),
      ]);
      setStats(statsData);
      setMessages(Array.isArray(msgsData) ? msgsData : []);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to connect to Friend Zone right now.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchData();
      const i = setInterval(fetchData, 15_000);
      return () => clearInterval(i);
    }, [fetchData])
  );

  const handlePost = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !user) return;
    setPostError(null);
    setIsPosting(true);
    try {
      const newMsg = await apiFetch<Message>('/messages', {
        method: 'POST',
        body: JSON.stringify({ text: trimmed }),
      });
      setMessages((prev) => [newMsg, ...prev]);
      setInputText('');
    } catch (err: any) {
      setPostError(err?.message || 'Could not send message. Please try again.');
    } finally {
      setIsPosting(false);
    }
  };

  const handleReport = async (msgId: string) => {
    if (!user || reportedIds[msgId]) return;
    try {
      const res = await apiFetch<{ reported: boolean; hidden: boolean }>(`/messages/${msgId}/report`, {
        method: 'POST',
      });
      setReportedIds((prev) => ({ ...prev, [msgId]: true }));
      if (res.hidden) {
        setMessages((prev) => prev.filter((m) => m._id !== msgId));
      }
    } catch (err: any) {
      setPostError(err?.message || 'Could not report message.');
    }
  };

  const getAvatar = (key: string) => avatars[key] || avatars.tiger;

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.container}>
      <LinearGradient colors={['#EFF6FF', '#FDF4FF', '#FFFDE7']} style={StyleSheet.absoluteFill} />

      {/* Floating emojis */}
      <FloatingEmoji emoji="💬" top={40} left={20} delay={0} />
      <FloatingEmoji emoji="🌍" top={70} right={30} delay={300} />
      <FloatingEmoji emoji="🎉" top={120} left={80} delay={600} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>

        {/* Header */}
        <Animated.View entering={FadeInUp.springify()} style={styles.header}>
          <Text style={styles.title}>🌍 Friend Zone!</Text>
          <Text style={styles.subtitle}>Connect with learners worldwide! 🤝</Text>
        </Animated.View>

        {/* Stats row */}
        <Animated.View entering={FadeInUp.delay(120).springify()} style={styles.statsRow}>
          <View style={[styles.statCard, { backgroundColor: Colors.skyLight, borderColor: Colors.sky }]}>
            <Text style={styles.statEmoji}>👥</Text>
            <Text style={[styles.statNum, { color: Colors.skyDark }]}>{stats.totalUsers}</Text>
            <Text style={styles.statLabel}>Friends</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: Colors.yellowLight, borderColor: Colors.yellow }]}>
            <Text style={styles.statEmoji}>⭐</Text>
            <Text style={[styles.statNum, { color: Colors.yellowDark }]}>{stats.totalXP.toLocaleString()}</Text>
            <Text style={styles.statLabel}>Platform XP</Text>
          </View>
          <View style={[styles.statCard, { backgroundColor: Colors.greenLight, borderColor: Colors.green }]}>
            <Text style={styles.statEmoji}>🔴</Text>
            <Text style={[styles.statNum, { color: Colors.greenDark }]}>Live</Text>
            <Text style={styles.statLabel}>Chat</Text>
          </View>
        </Animated.View>

        {/* Fun stickers row */}
        <Animated.View entering={FadeInUp.delay(180).springify()} style={styles.stickersRow}>
          {['🎉', '💬', '🌟', '🎊', '🤝', '🚀', '💪', '🔥'].map((s, i) => (
            <View key={i} style={[styles.stickerBubble, { backgroundColor: BUBBLE_GRADIENTS[i % BUBBLE_GRADIENTS.length][0] + '88' }]}>
              <Text style={{ fontSize: 22 }}>{s}</Text>
            </View>
          ))}
        </Animated.View>

        {/* Chat Board */}
        <Animated.View entering={FadeInUp.delay(260).springify()}>
          <Text style={styles.sectionTitle}>💬 Live Chat Board</Text>
          <Text style={{ fontFamily: Fonts.bodyReg, fontSize: 12, color: Colors.textMid, marginBottom: 10 }}>
            🛡️ Kid-safe space: no links, emails, or phone numbers allowed.
          </Text>
          <View style={styles.boardCard}>
            {isLoading ? (
              <View style={{ alignItems: 'center', padding: 30, gap: 10 }}>
                <ActivityIndicator size="large" color={Colors.sky} />
                <Text style={styles.emptyText}>Loading Friend Zone...</Text>
              </View>
            ) : loadError ? (
              <View style={{ alignItems: 'center', padding: 30, gap: 12 }}>
                <Text style={{ fontSize: 40 }}>📡</Text>
                <Text style={[styles.emptyText, { textAlign: 'center' }]}>{loadError}</Text>
                <Pressable
                  onPress={fetchData}
                  style={{ backgroundColor: Colors.sky, paddingHorizontal: 24, paddingVertical: 10, borderRadius: Radius.pill }}
                >
                  <Text style={{ fontFamily: Fonts.body, color: '#FFFFFF' }}>Retry</Text>
                </Pressable>
              </View>
            ) : messages.length === 0 ? (
              <View style={{ alignItems: 'center', padding: 30 }}>
                <Text style={{ fontSize: 48 }}>👋</Text>
                <Text style={styles.emptyText}>Be the first to say hello!</Text>
              </View>
            ) : (
              messages.map((msg, index) => {
                const isMe = Boolean(user && msg.authorId && user.id === msg.authorId);
                const grad = BUBBLE_GRADIENTS[index % BUBBLE_GRADIENTS.length];
                const borderColor = BUBBLE_BORDERS[index % BUBBLE_BORDERS.length];
                return (
                  <Animated.View
                    key={msg._id || `msg-${index}`}
                    entering={(isMe ? FadeInRight : FadeInLeft).delay(index * 60).springify()}
                    style={[styles.msgBubble, { borderColor, borderLeftWidth: 4 }]}
                  >
                    <LinearGradient colors={grad} style={[StyleSheet.absoluteFill, { borderRadius: Radius.lg }]} />
                    <Image source={getAvatar(msg.authorAvatar)} style={[styles.msgAvatar, { borderColor }]} />
                    <View style={{ flex: 1 }}>
                      <View style={styles.msgMeta}>
                        <Text style={[styles.msgAuthor, isMe && { color: Colors.purple }]}>
                          {msg.authorName || 'Friend'}{isMe ? ' (You) 👋' : ''}
                        </Text>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={styles.msgTime}>
                            {hasMounted && msg.timestamp ? new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
                          </Text>
                          {!isMe && user && msg._id && (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="Report message"
                              onPress={() => handleReport(msg._id)}
                              disabled={Boolean(reportedIds[msg._id])}
                            >
                              <Text style={{ fontSize: 12, color: reportedIds[msg._id] ? Colors.textLight : Colors.red }}>
                                {reportedIds[msg._id] ? 'Reported' : 'Report'}
                              </Text>
                            </Pressable>
                          )}
                        </View>
                      </View>
                      <Text style={styles.msgText}>{msg.text}</Text>
                    </View>
                  </Animated.View>
                );
              })
            )}
          </View>
        </Animated.View>

        <View style={{ height: 150 }} />
      </ScrollView>

      {/* Input area */}
      {user && (
        <View>
          {postError ? (
            <View style={{ backgroundColor: Colors.redLight, paddingHorizontal: 16, paddingVertical: 8 }}>
              <Text style={{ fontFamily: Fonts.bodySemi, fontSize: 13, color: Colors.red, textAlign: 'center' }}>
                {postError}
              </Text>
            </View>
          ) : null}
          <View style={styles.inputArea}>
          <Image source={getAvatar(user.avatar || 'tiger')} style={styles.inputAvatar} />
          <TextInput
            style={styles.input}
            placeholder="Say something fun! 😊"
            placeholderTextColor={Colors.textLight}
            value={inputText}
            onChangeText={setInputText}
            onSubmitEditing={handlePost}
            returnKeyType="send"
            maxLength={150}
          />
          <Pressable
            style={[styles.sendBtn, (!inputText.trim() || isPosting) && { opacity: 0.5 }]}
            onPress={handlePost}
            disabled={!inputText.trim() || isPosting}
          >
            <LinearGradient colors={Colors.gradSky} style={styles.sendBtnGrad}>
              <Text style={{ fontSize: 22 }}>✈️</Text>
            </LinearGradient>
          </Pressable>
          </View>
        </View>
      )}

      <MascotAssistant message="Say hi to your friends! 👋" bottomOffset={96} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 20, paddingTop: 56, paddingBottom: 40, width: '100%', maxWidth: 820, alignSelf: 'center' },
  header: { marginBottom: 20 },
  title: { fontFamily: Fonts.heading, fontSize: 34, color: Colors.textDark },
  subtitle: { fontFamily: Fonts.bodyReg, fontSize: 15, color: Colors.textMid, marginTop: 4 },

  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 20 },
  statCard: { flex: 1, alignItems: 'center', borderRadius: Radius.xl, padding: 14, borderWidth: 2.5 },
  statEmoji: { fontSize: 26, marginBottom: 4 },
  statNum: { fontFamily: Fonts.heading, fontSize: 18 },
  statLabel: { fontFamily: Fonts.bodyReg, fontSize: 11, color: Colors.textMid, marginTop: 2 },

  stickersRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 22 },
  stickerBubble: {
    width: 46, height: 46, borderRadius: 23,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.5)',
    ...(Platform.OS === 'web' ? { boxShadow: '0px 2px 8px rgba(0,0,0,0.06)' } : {}),
  },

  sectionTitle: { fontFamily: Fonts.heading, fontSize: 22, color: Colors.textDark, marginBottom: 14 },
  boardCard: {
    backgroundColor: 'rgba(255,255,255,0.8)',
    borderRadius: Radius.xl,
    padding: 14,
    gap: 12,
    ...(Platform.OS === 'web' ? { boxShadow: '0px 8px 24px rgba(0,0,0,0.07)' } : { ...Shadow.soft }),
  },
  emptyText: { fontFamily: Fonts.heading, fontSize: 18, color: Colors.textMid, marginTop: 10 },

  msgBubble: {
    flexDirection: 'row',
    borderRadius: Radius.lg,
    padding: 12,
    gap: 10,
    borderWidth: 1.5,
    overflow: 'hidden',
    position: 'relative',
  },
  msgAvatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2.5 },
  msgMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  msgAuthor: { fontFamily: Fonts.body, fontSize: 14, color: Colors.textDark },
  msgTime: { fontFamily: Fonts.bodyReg, fontSize: 11, color: Colors.textLight },
  msgText: { fontFamily: Fonts.bodyReg, fontSize: 14, color: Colors.textMid, lineHeight: 20 },

  inputArea: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 3,
    borderTopColor: Colors.greenLight,
    paddingBottom: Platform.OS === 'ios' ? 28 : 14,
    gap: 10,
    ...(Platform.OS === 'web' ? { boxShadow: '0px -4px 16px rgba(34,197,94,0.1)' } : {}),
  },
  inputAvatar: { width: 40, height: 40, borderRadius: 20, borderWidth: 2.5, borderColor: Colors.green },
  input: {
    flex: 1,
    backgroundColor: Colors.bgMuted,
    borderRadius: Radius.pill,
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontSize: 15,
    fontFamily: Fonts.bodyReg,
    color: Colors.textDark,
    borderWidth: 2.5,
    borderColor: Colors.greenLight,
  },
  sendBtn: { borderRadius: Radius.pill, overflow: 'hidden' },
  sendBtnGrad: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center' },
});
