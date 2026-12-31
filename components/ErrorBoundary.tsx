import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Colors, Fonts, Radius } from './KidsTheme';

type State = { hasError: boolean };

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error) {
    console.error('Unexpected app error:', error.message);
  }

  handleReset = () => {
    this.setState({ hasError: false });
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.href = '/';
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={styles.emoji}>🙈</Text>
          <Text style={styles.title}>Oops! Something tripped.</Text>
          <Text style={styles.subtitle}>
            Don&apos;t worry — your learning adventure is safe! Tap below to try again.
          </Text>
          <Pressable style={styles.btn} onPress={this.handleReset}>
            <Text style={styles.btnText}>Back to Home 🚀</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
    backgroundColor: Colors.bg,
  },
  emoji: { fontSize: 64, marginBottom: 16 },
  title: {
    fontFamily: Fonts.heading,
    fontSize: 28,
    color: Colors.textDark,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontFamily: Fonts.bodyReg,
    fontSize: 16,
    color: Colors.textMid,
    textAlign: 'center',
    maxWidth: 360,
    marginBottom: 28,
    lineHeight: 24,
  },
  btn: {
    backgroundColor: Colors.green,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: Radius.pill,
  },
  btnText: {
    fontFamily: Fonts.heading,
    fontSize: 16,
    color: '#FFFFFF',
  },
});
