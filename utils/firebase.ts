import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  initializeAuth,
  // @ts-ignore getReactNativePersistence is provided by firebase/auth react-native entry
  getReactNativePersistence,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from 'firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = !!(
  firebaseConfig.apiKey &&
  firebaseConfig.authDomain &&
  firebaseConfig.projectId &&
  firebaseConfig.appId
);

let app;
let auth: any = null;

if (isFirebaseConfigured) {
  try {
    app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();

    if (Platform.OS === 'web') {
      auth = getAuth(app);
    } else {
      auth = initializeAuth(app, {
        persistence: getReactNativePersistence(AsyncStorage),
      });
    }
  } catch (error) {
    console.error('Firebase initialization failed:', error);
  }
}

export { auth };

export async function waitForAuthReady(timeoutMs = 3000): Promise<void> {
  if (!auth || typeof auth.authStateReady !== 'function') return;
  await Promise.race([
    auth.authStateReady().catch(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

export function getFriendlyAuthError(err: any): string {
  const code = err?.code || '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead!';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 6 characters).';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before finishing.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    default:
      return err?.message || 'Authentication failed. Please try again.';
  }
}

export const signInWithGoogleFirebase = async () => {
  if (!auth) {
    throw new Error('Authentication is not configured. Please check environment settings.');
  }
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const result = await signInWithPopup(auth, provider);
  return result.user;
};

export const signOutFirebase = async () => {
  if (auth) {
    try {
      await signOut(auth);
    } catch (e) {
      console.error('Error signing out:', e);
    }
  }
};

export const signInWithEmailFirebase = async (email: string, password?: string) => {
  if (!auth) throw new Error('Authentication is not configured. Please check environment settings.');
  if (!password) throw new Error('Password is required.');
  const result = await signInWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
};

export const signUpWithEmailFirebase = async (email: string, password?: string) => {
  if (!auth) throw new Error('Authentication is not configured. Please check environment settings.');
  if (!password) throw new Error('Password is required.');
  const result = await createUserWithEmailAndPassword(auth, email.trim(), password);
  return result.user;
};

export const sendPasswordResetFirebase = async (email: string) => {
  if (!auth) throw new Error('Authentication is not configured. Please check environment settings.');
  await sendPasswordResetEmail(auth, email.trim());
};
