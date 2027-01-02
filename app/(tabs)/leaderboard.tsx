import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Image, Platform, ActivityIndicator, Pressable } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { FadeInUp, FadeInLeft, FadeInDown, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming, Easing } from 'react-native-reanimated';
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

type LeaderboardUser = { id?: string; _id?: string; name: string; avatar: string; xp: number; level: string; };

const PODIUM_CONFIG = [
  { gradient: ['#FACC15', '#F59E0B'] as [string, string], glow: Colors.yellow, crown: '👑', size: 90, label: '1st', height: 100 },
  { gradient: ['#94A3B8', '#CBD5E1'] as [string, string], glow: '#94A3B8', crown: '🥈', size: 75, label: '2nd', height: 75 },
  { gradient: ['#FB923C', '#EA580C'] as [string, string], glow: Colors.orange, crown: '🥉', size: 70, label: '3rd', height: 60 },
];

function FloatingStar({ top, left, right, delay = 0 }: any) {
  const ty = useSharedValue(0);
  const rot = useSharedValue(0);
  useEffect(() => {
    ty.value = withRepeat(withSequence(withTiming(-10, { duration: 1800 + delay, easing: Easing.inOut(Easing.ease) }), withTiming(0, { duration: 1800 + delay, easing: Easing.inOut(Easing.ease) })), -1, true);
    rot.value = withRepeat(withTiming(360, { duration: 4000, easing: Easing.linear }), -1, false);
  }, []);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }, { rotate: `${rot.value}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', top, left, right }, style]}><Text style={{ fontSize: 20, opacity: 0.7 }}>⭐</Text></Animated.View>;
}

export default function LeaderboardScreen() {
  const { user } = useAuth();
  const [leaderboard, setLeaderboard] = useState<LeaderboardUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchLeaderboard = useCallback(async () => {
    try {
      setErrorMsg(null);
      const data = await apiFetch<LeaderboardUser[]>('/leaderboard', {}, 12_000);
      setLeaderboard(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load rankings right now.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      fetchLeaderboard();
      const iv = setInterval(fetchLeaderboard, 15_000);
      return () => clearInterval(iv);
    }, [fetchLeaderboard])
  );

  const getAvatar = (key: string) => avatars[key] || avatars.tiger;
  const getTier = (l: string) => l ? l.split(' - ')[0] : 'Beginner';
  const top3 = leaderboard.slice(0, 3);
  const rest = leaderboard.slice(3);

  // Reorder for podium: 2nd, 1st, 3rd
  const podiumOrder = [top3[1], top3[0], top3[2]];
  const podiumRankIndex = [1, 0, 2]; // maps display position to PODIUM_CONFIG index

  return (
    <View style={styles.container}>
      <LinearGradient colors={['#FFF9F0', '#ECFDF5']} style={StyleSheet.absoluteFill} />

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Unified Hero + Podium section so white names ALWAYS sit over the deep gradient */}
        <LinearGradient colors={['#1E1B4B', '#312E81', '#5B21B6']} style={styles.heroWrap}>
          <FloatingStar top={24} left={24} delay={0} />
          <FloatingStar top={42} right={36} delay={300} />
          <FloatingStar top={92} left={120} delay={600} />
          <FloatingStar top={60} right={140} delay={200} />

          <View style={styles.heroInner}>
            {/* Header */}
            <Animated.View entering={FadeInDown.springify()} style={styles.header}>
              <Text style={styles.title}>🏆 Hall of Fame</Text>
              <Text style={styles.subtitle}>Who will claim the crown? 👑</Text>
            </Animated.View>

            {/* Podium */}
            {top3.length > 0 && (
              <Animated.View entering={FadeInUp.delay(150).springify()} style={styles.podiumArea}>
                {podiumOrder.map((lb, i) => {
                  if (!lb) return null;
                  const cfg = PODIUM_CONFIG[podiumRankIndex[i]];
                  const isCenter = i === 1;
                  const avatarOuter = cfg.size;
                  const avatarInner = cfg.size - 10;
                  return (
                    <View key={lb.id || lb._id || `podium-${i}`} style={styles.podiumSlot}>
                      <Text style={[styles.podiumCrown, isCenter && { fontSize: 38 }]}>{cfg.crown}</Text>

                      {/* Properly centered single-ring avatar */}
                      <LinearGradient
                        colors={cfg.gradient}
                        style={[
                          styles.podiumAvatarRing,
                          {
                            width: avatarOuter,
                            height: avatarOuter,
                            borderRadius: avatarOuter / 2,
                            ...(Platform.OS === 'web'
                              ? { boxShadow: `0px 8px 24px ${cfg.glow}77` }
                              : {}),
                          },
                        ]}
                      >
                        <Image
                          source={getAvatar(lb.avatar)}
                          style={{
                            width: avatarInner,
                            height: avatarInner,
                            borderRadius: avatarInner / 2,
                            borderWidth: 2,
                            borderColor: '#FFFFFF',
                          }}
                        />
                      </LinearGradient>

                      <Text style={styles.podiumName} numberOfLines={1}>
                        {lb.name}
                      </Text>
                      <View style={styles.podiumXpPill}>
                        <Text style={styles.podiumXP}>⭐ {lb.xp.toLocaleString()}</Text>
                      </View>

                      <LinearGradient
                        colors={cfg.gradient}
                        style={[styles.podiumBlock, { height: cfg.height }]}
                      >
                        <Text style={styles.podiumRankText}>{cfg.label}</Text>
                      </LinearGradient>
                    </View>
                  );
                })}
              </Animated.View>
            )}
          </View>
        </LinearGradient>

        {/* Rankings list */}
        <View style={styles.rankSection}>
          <View style={styles.rankInner}>
            <Text style={styles.rankTitle}>🎖️ All Rankings</Text>

          {rest.map((lb, index) => {
            const rank = index + 4;
            const entryId = lb.id || lb._id;
            const isCurrentUser = Boolean(user && entryId && user.id === entryId);
            return (
              <Animated.View
                key={entryId || `lb-${index}`}
                entering={FadeInLeft.delay(index * 80).springify()}
                style={[styles.rankRow, isCurrentUser && styles.rankRowMe]}
              >
                {/* Rank number */}
                <View style={[styles.rankNumBubble, isCurrentUser && { backgroundColor: Colors.purple }]}>
                  <Text style={[styles.rankNumText, isCurrentUser && { color: '#FFF' }]}>#{rank}</Text>
                </View>

                {/* Avatar */}
                <View style={[styles.rankAvatarRing, { borderColor: isCurrentUser ? Colors.purple : Colors.green }]}>
                  <Image source={getAvatar(lb.avatar)} style={styles.rankAvatar} />
                </View>

                <View style={{ flex: 1 }}>
                  <Text style={[styles.rankName, isCurrentUser && { color: Colors.purple }]}>
                    {lb.name}{isCurrentUser ? ' 👋 (You!)' : ''}
                  </Text>
                  <Text style={styles.rankLevel}>{getTier(lb.level)} League</Text>
                </View>

                {/* XP chip */}
                <View style={[styles.xpChip, isCurrentUser && { backgroundColor: Colors.purpleLight, borderColor: Colors.purple }]}>
                  <Text style={[styles.xpChipText, isCurrentUser && { color: Colors.purple }]}>
                    ⭐ {lb.xp.toLocaleString()}
                  </Text>
                </View>
              </Animated.View>
            );
          })}

          {isLoading && (
            <View style={styles.emptyState}>
              <ActivityIndicator size="large" color={Colors.purple} />
              <Text style={styles.emptyText}>Loading champions...</Text>
            </View>
          )}

          {!isLoading && errorMsg && (
            <View style={styles.emptyState}>
              <Text style={{ fontSize: 40 }}>📡</Text>
              <Text style={[styles.emptyText, { textAlign: 'center' }]}>{errorMsg}</Text>
              <Pressable
                onPress={fetchLeaderboard}
                style={{ backgroundColor: Colors.purple, paddingHorizontal: 24, paddingVertical: 12, borderRadius: Radius.pill }}
              >
                <Text style={{ fontFamily: Fonts.body, color: '#FFFFFF' }}>Retry</Text>
              </Pressable>
            </View>
          )}

          {!isLoading && !errorMsg && leaderboard.length === 0 && (
            <View style={styles.emptyState}>
              <Text style={{ fontSize: 48 }}>🚀</Text>
              <Text style={styles.emptyText}>Be the first champion!</Text>
            </View>
          )}
          </View>
        </View>

        <View style={{ height: 120 }} />
      </ScrollView>

      <MascotAssistant message="You can reach the top! 🏆" />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingBottom: 40 },

  heroWrap: {
    width: '100%',
    paddingTop: 52,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    overflow: 'hidden',
    position: 'relative',
  },
  heroInner: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  header: { marginBottom: 18, paddingHorizontal: 8 },
  title: { fontFamily: Fonts.heading, fontSize: 34, color: '#FFFFFF' },
  subtitle: { fontFamily: Fonts.bodyReg, fontSize: 15, color: 'rgba(255,255,255,0.82)', marginTop: 4 },

  podiumArea: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'flex-end',
    gap: 12,
    paddingTop: 8,
  },
  podiumSlot: { alignItems: 'center', flex: 1, maxWidth: 230 },
  podiumCrown: { fontSize: 30, marginBottom: 6 },
  podiumAvatarRing: {
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
    overflow: 'hidden',
  },
  podiumName: {
    fontFamily: Fonts.body,
    fontSize: 14,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 4,
    paddingHorizontal: 4,
  },
  podiumXpPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: Radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.25)',
  },
  podiumXP: { fontFamily: Fonts.bodySemi, fontSize: 12, color: '#FDE047' },
  podiumBlock: {
    width: '100%',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  podiumRankText: { fontFamily: Fonts.heading, fontSize: 18, color: '#FFFFFF' },

  rankSection: {
    paddingHorizontal: 20,
    paddingTop: 28,
    minHeight: 280,
  },
  rankInner: { width: '100%', maxWidth: 780, alignSelf: 'center' },
  rankTitle: { fontFamily: Fonts.heading, fontSize: 22, color: Colors.textDark, marginBottom: 18 },

  rankRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: Radius.xl,
    marginBottom: 12,
    borderWidth: 2.5,
    borderColor: 'transparent',
    gap: 12,
    ...(Platform.OS === 'web' ? { boxShadow: '0px 4px 16px rgba(0,0,0,0.06)' } : { ...Shadow.soft }),
  },
  rankRowMe: { borderColor: Colors.purple, backgroundColor: Colors.purpleLight },
  rankNumBubble: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: Colors.bgMuted,
    alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: '#E5E7EB',
  },
  rankNumText: { fontFamily: Fonts.body, fontSize: 14, color: Colors.textMid },
  rankAvatarRing: { width: 52, height: 52, borderRadius: 26, borderWidth: 3, overflow: 'hidden' },
  rankAvatar: { width: 46, height: 46, borderRadius: 23 },
  rankName: { fontFamily: Fonts.body, fontSize: 16, color: Colors.textDark },
  rankLevel: { fontFamily: Fonts.bodyReg, fontSize: 12, color: Colors.textMid, marginTop: 2 },

  xpChip: {
    backgroundColor: Colors.yellowLight,
    borderRadius: Radius.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderWidth: 2,
    borderColor: Colors.yellow,
  },
  xpChipText: { fontFamily: Fonts.body, fontSize: 13, color: Colors.yellowDark },

  emptyState: { alignItems: 'center', padding: 40, gap: 12 },
  emptyText: { fontFamily: Fonts.heading, fontSize: 20, color: Colors.textMid },
});
