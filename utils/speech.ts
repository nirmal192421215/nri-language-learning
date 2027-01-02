// Cross-platform zero-cost pronunciation engine
// Web: uses free /api/tts native MP3 stream first (works even when OS has no Tamil/Malayalam/Telugu/Kannada voice),
//      with browser speechSynthesis fallback when offline.
// Native: uses expo-speech.
import { Platform } from 'react-native';
import * as Speech from 'expo-speech';
import { API_URL } from './api';
import { SPEECH_CODES } from '../constants/translations';

let activeAudio: HTMLAudioElement | null = null;

export function stopSpeech() {
  if (Platform.OS === 'web') {
    if (activeAudio) {
      try {
        activeAudio.pause();
        activeAudio.currentTime = 0;
      } catch {
        // ignore
      }
      activeAudio = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  } else {
    Speech.stop();
  }
}

function speakWithBrowserSynthesis(
  text: string,
  langCode: string,
  slow: boolean,
  onDone?: () => void
) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return;
  }
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = langCode;
    utter.rate = slow ? 0.55 : 0.85;
    utter.pitch = 1;

    const voices = synth.getVoices();
    const shortLang = langCode.split('-')[0].toLowerCase();
    const match =
      voices.find((v) => v.lang.toLowerCase() === langCode.toLowerCase()) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(shortLang));
    if (match) utter.voice = match;

    utter.onend = () => onDone?.();
    utter.onerror = () => onDone?.();
    synth.speak(utter);
  } catch {
    onDone?.();
  }
}

export async function speakText(
  text: string,
  language: string = 'tamil',
  options?: { slow?: boolean; onStart?: () => void; onDone?: () => void; onError?: (msg: string) => void }
): Promise<void> {
  const clean = text.trim();
  if (!clean) return;

  const slow = Boolean(options?.slow);
  const langKey = language.toLowerCase();
  const speechCode = SPEECH_CODES[langKey] || (langKey.includes('-') ? language : 'ta-IN');

  stopSpeech();
  options?.onStart?.();

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof Audio !== 'undefined') {
    const url =
      `${API_URL}/tts?lang=${encodeURIComponent(langKey)}&slow=${slow ? '1' : '0'}` +
      `&text=${encodeURIComponent(clean.slice(0, 200))}`;

    try {
      const audio = new Audio(url);
      audio.preload = 'auto';
      audio.playbackRate = slow ? 0.85 : 1.0;
      activeAudio = audio;

      await new Promise<void>((resolve, reject) => {
        audio.onended = () => resolve();
        audio.onerror = () => reject(new Error('Audio stream failed'));
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise.catch(reject);
        }
      });

      if (activeAudio === audio) activeAudio = null;
      options?.onDone?.();
      return;
    } catch {
      activeAudio = null;
      // Seamless fallback to OS speechSynthesis when offline or blocked
      speakWithBrowserSynthesis(clean, speechCode, slow, options?.onDone);
      return;
    }
  }

  Speech.speak(clean, {
    language: speechCode,
    rate: slow ? 0.55 : 0.85,
    pitch: 1,
    onDone: () => options?.onDone?.(),
    onError: () => {
      options?.onError?.('Sound could not play on this device.');
      options?.onDone?.();
    },
  });
}
