import { Capacitor } from '@capacitor/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  onIdTokenChanged,
  signInWithCredential,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  disableNetwork,
  doc,
  enableNetwork,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import firebaseOAuthConfig from '../../firebase-oauth-config.json';
import { isTauriDesktopRuntime } from './desktopBridge';

export const app = getApps().find((a) => a.name === '[DEFAULT]') || initializeApp(firebaseConfig);
const dbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

function createFirestoreDb() {
  const settings = {
    experimentalForceLongPolling: true,
  };
  try {
    return dbId ? initializeFirestore(app, settings, dbId) : initializeFirestore(app, settings);
  } catch {
    return dbId ? getFirestore(app, dbId) : getFirestore(app);
  }
}

export const db = createFirestoreDb();
export const auth = getAuth(app);

// Secondary Firebase Auth instance dedicated to Google Calendar OAuth (gen-lang-client-0022699839)
const oauthApp =
  getApps().find((a) => a.name === 'google-calendar-oauth') ||
  initializeApp(firebaseOAuthConfig, 'google-calendar-oauth');
const calendarAuth = getAuth(oauthApp);

export const GOOGLE_CALENDAR_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];

const cloudSyncProvider = new GoogleAuthProvider();
cloudSyncProvider.setCustomParameters({ prompt: 'select_account' });

const calendarProvider = new GoogleAuthProvider();
GOOGLE_CALENDAR_SCOPES.forEach((scope) => calendarProvider.addScope(scope));
calendarProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory only access token cache (never stored in localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false;
  }
  try {
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      getDocFromServer(doc(db, 'test', 'connection')),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 6000);
      }),
    ]).finally(() => {
      if (timer) clearTimeout(timer);
    });
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      return false;
    }
    return true;
  }
}

export const testConnection = testFirestoreConnection;

let refreshConnectionPromise: Promise<void> | null = null;

export async function refreshFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  if (refreshConnectionPromise) {
    return refreshConnectionPromise;
  }
  refreshConnectionPromise = (async () => {
    try {
      await disableNetwork(db);
    } catch {
      // Ignore disableNetwork errors
    }
    try {
      await enableNetwork(db);
    } catch {
      // Ignore enableNetwork errors
    }
  })().finally(() => {
    refreshConnectionPromise = null;
  });
  return refreshConnectionPromise;
}

export function subscribeAuthState(
  onUser: (user: User | null, accessToken: string | null) => void
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      onUser(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onUser(null, null);
    }
  });
}

export async function buildNativeCloudAuthSessionJson(
  targetUser: User | null = auth.currentUser
): Promise<string> {
  if (!targetUser) return '';
  try {
    const tokenResult = await targetUser.getIdTokenResult();
    const expiresAt = tokenResult.expirationTime
      ? new Date(tokenResult.expirationTime).getTime()
      : Date.now() + 3600_000;
    return JSON.stringify({
      uid: targetUser.uid,
      refreshToken: targetUser.refreshToken || '',
      idToken: tokenResult.token || '',
      expiresAt,
      apiKey: firebaseConfig.apiKey || '',
      projectId: firebaseConfig.projectId || '',
      databaseId: dbId || '(default)',
    });
  } catch {
    return '';
  }
}

export function subscribeCloudAuthBridge(onSessionJson: (json: string) => void) {
  return onIdTokenChanged(auth, (user) => {
    if (!user) {
      if (!isSigningIn) {
        onSessionJson('');
      }
      return;
    }
    void buildNativeCloudAuthSessionJson(user).then((json) => {
      if (json) onSessionJson(json);
    });
  });
}

function formatNativeGoogleAuthError(error: unknown): Error {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes('USER_CANCELLED') || message.toLowerCase().includes('cancelled by user')) {
    return new Error('Login Google dibatalkan.');
  }
  if (message.includes('28444') || message.includes('Developer console')) {
    return new Error(
      'Konfigurasi OAuth Android belum terdaftar di Firebase/Google Cloud Console (SHA-1 & package com.taskflowpro.app). Detail: ' +
        message
    );
  }
  return error instanceof Error ? error : new Error(message);
}

function formatDesktopGoogleAuthError(error: unknown): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error);
  if (code === 'auth/unauthorized-domain' || message.includes('unauthorized-domain')) {
    return new Error(
      'Domain desktop "tauri.localhost" belum diizinkan di Firebase Console. Buka Authentication → Settings → Authorized domains lalu tambahkan "tauri.localhost".'
    );
  }
  if (code === 'auth/popup-blocked' || message.includes('popup-blocked')) {
    return new Error(
      'Jendela login Google diblokir oleh WebView Windows. Izinkan pop-up atau coba ulangi beberapa saat lagi.'
    );
  }
  if (code === 'auth/popup-closed-by-user') {
    return new Error('Login Google dibatalkan.');
  }
  return error instanceof Error ? error : new Error(message);
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string | null }> {
  try {
    isSigningIn = true;
    if (Capacitor.isNativePlatform()) {
      await SocialLogin.initialize({
        google: {
          webClientId: firebaseOAuthConfig.oAuthClientId,
          mode: 'online',
          skipAuthOnlyAuthorizationAfterSignIn: true,
        },
      });
      const response = await SocialLogin.login({
        provider: 'google',
        options: {
          style: 'standard',
        },
      });
      if (response.result.responseType !== 'online' || !response.result.idToken) {
        throw new Error('Token ID Google tidak diterima dari perangkat Android.');
      }
      const credential = GoogleAuthProvider.credential(response.result.idToken);
      const firebaseResult = await signInWithCredential(auth, credential);
      return { user: firebaseResult.user, accessToken: cachedAccessToken };
    }

    const result = await signInWithPopup(auth, cloudSyncProvider);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    if (Capacitor.isNativePlatform()) {
      throw formatNativeGoogleAuthError(error);
    }
    if (isTauriDesktopRuntime()) {
      throw formatDesktopGoogleAuthError(error);
    }
    throw error;
  } finally {
    isSigningIn = false;
  }
}

export async function connectGoogleCalendar(): Promise<{
  user: Pick<User, 'email' | 'displayName'>;
  accessToken: string;
}> {
  if (Capacitor.isNativePlatform()) {
    try {
      await SocialLogin.initialize({
        google: {
          webClientId: firebaseOAuthConfig.oAuthClientId,
          mode: 'online',
          skipAuthOnlyAuthorizationAfterSignIn: false,
        },
      });
      const response = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: GOOGLE_CALENDAR_SCOPES,
          forceRefreshToken: true,
          style: 'standard',
        },
      });
      if (response.result.responseType !== 'online' || !response.result.accessToken?.token) {
        throw new Error('Gagal mendapatkan token akses Google Calendar dari autentikasi Google.');
      }
      const accessToken = response.result.accessToken.token;
      cachedAccessToken = accessToken;

      const calendarProfile: Pick<User, 'email' | 'displayName'> = {
        email: response.result.profile?.email || auth.currentUser?.email || null,
        displayName: response.result.profile?.name || auth.currentUser?.displayName || null,
      };
      return { user: calendarProfile, accessToken };
    } catch (error) {
      throw formatNativeGoogleAuthError(error);
    }
  }

  try {
    const result = await signInWithPopup(calendarAuth, calendarProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Gagal mendapatkan token akses Google Calendar dari autentikasi Google.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    if (isTauriDesktopRuntime()) {
      throw formatDesktopGoogleAuthError(error);
    }
    throw error;
  }
}

export function getCalendarAccessToken(): string | null {
  return cachedAccessToken;
}

export function clearCalendarAccessToken(): void {
  cachedAccessToken = null;
}

export async function googleSignOut(): Promise<void> {
  cachedAccessToken = null;
  if (Capacitor.isNativePlatform()) {
    try {
      await SocialLogin.initialize({
        google: {
          webClientId: firebaseOAuthConfig.oAuthClientId,
          mode: 'online',
          skipAuthOnlyAuthorizationAfterSignIn: true,
        },
      });
      await SocialLogin.logout({ provider: 'google' });
    } catch {
      // Ignore native logout errors if no native session is active
    }
  }
  await Promise.allSettled([signOut(auth), signOut(calendarAuth)]);
}
