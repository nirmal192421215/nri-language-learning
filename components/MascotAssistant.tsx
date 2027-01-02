import React, { useEffect } from 'react';
import { View, Text, StyleSheet, Image, Pressable, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  withSpring,
} from 'react-native-reanimated';
import { Colors, Fonts, Shadow } from './KidsTheme';

interface MascotAssistantProps {
  message?: string;
  bottomOffset?: number;
}

export default function MascotAssistant({
  message = 'Ready to learn today? 🚀',
  bottomOffset = 28,
}: MascotAssistantProps) {
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const bubbleScale = useSharedValue(0.8);

  useEffect(() => {
    translateY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 1800, easing: Easing.inOut(Easing.ease) }),
        withTiming(0, { duration: 1800, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    bubbleScale.value = withSpring(1, { damping: 12, stiffness: 130 });
  }, []);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }, { scale: scale.value }],
  }));

  const bubbleAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bubbleScale.value }],
  }));

  return (
    <View style={[styles.container, { bottom: bottomOffset }]} pointerEvents="box-none">
      <Animated.View style={[styles.row, floatStyle]} pointerEvents="box-none">
        {/* Horizontal speech bubble positioned neatly beside the mascot */}
        <Animated.View style={[styles.bubbleWrap, bubbleAnimStyle]} pointerEvents="none">
          <View style={styles.bubble}>
            <Text style={styles.bubbleText} numberOfLines={2}>
              {message}
            </Text>
          </View>
          <View style={styles.bubbleTail} />
        </Animated.View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mascot assistant"
          onPressIn={() => {
            scale.value = withSpring(1.12, { damping: 8 });
          }}
          onPressOut={() => {
            scale.value = withSpring(1, { damping: 8 });
          }}
          style={styles.avatarRing}
        >
          <Image source={require('../assets/avatars/monkey.png')} style={styles.monkeyImage} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    right: 20,
    zIndex: 100,
    alignItems: 'flex-end',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bubbleWrap: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
  },
  bubble: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 10,
    minWidth: 140,
    maxWidth: 220,
    borderWidth: 2.5,
    borderColor: Colors.purple,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 6px 20px rgba(124,58,237,0.20)' }
      : { ...Shadow.purple }),
  },
  bubbleText: {
    fontFamily: Fonts.body,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.textDark,
    textAlign: 'center',
  },
  bubbleTail: {
    position: 'absolute',
    right: -9,
    width: 14,
    height: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 2.5,
    borderRightWidth: 2.5,
    borderColor: Colors.purple,
    transform: [{ rotate: '45deg' }],
  },
  avatarRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 4,
    borderColor: Colors.yellow,
    backgroundColor: Colors.yellowLight,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0px 8px 24px rgba(250,204,21,0.45)' }
      : { ...Shadow.yellow }),
  },
  monkeyImage: {
    width: 74,
    height: 74,
    borderRadius: 37,
  },
});
