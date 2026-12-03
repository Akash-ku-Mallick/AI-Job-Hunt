import fs from 'fs';
import path from 'path';
import { projectRoot } from '@/app/lib/python';

export interface FirebaseWebConfigPayload {
  apiKey: string;
  authDomain: string;
  projectId: string;
  messagingSenderId: string;
  appId: string;
  vapidKey: string;
}

export function getFirebaseWebConfig(): FirebaseWebConfigPayload | null {
  const apiKey = (process.env.FIREBASE_WEB_API_KEY || process.env.NEXT_PUBLIC_FIREBASE_API_KEY || '').trim();
  const authDomain = (process.env.FIREBASE_WEB_AUTH_DOMAIN || process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || '').trim();
  const projectId = (
    process.env.FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_WEB_PROJECT_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    ''
  ).trim();
  const messagingSenderId = (
    process.env.FIREBASE_WEB_MESSAGING_SENDER_ID ||
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID ||
    ''
  ).trim();
  const appId = (process.env.FIREBASE_WEB_APP_ID || process.env.NEXT_PUBLIC_FIREBASE_APP_ID || '').trim();
  const vapidKey = (process.env.FIREBASE_VAPID_KEY || process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY || '').trim();

  if (!apiKey || !projectId || !messagingSenderId || !appId || !vapidKey) {
    return null;
  }

  return {
    apiKey,
    authDomain: authDomain || `${projectId}.firebaseapp.com`,
    projectId,
    messagingSenderId,
    appId,
    vapidKey,
  };
}

export function isFcmServiceAccountConfigured(): boolean {
  const rawJson = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (rawJson) {
    try {
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      if (parsed.project_id && parsed.private_key) return true;
    } catch {
      // ignore invalid inline JSON
    }
  }
  const fileRef = (process.env.FIREBASE_SERVICE_ACCOUNT_FILE || 'firebase_service_account.json').trim();
  const resolved = path.isAbsolute(fileRef) ? fileRef : path.join(projectRoot, fileRef);
  return fs.existsSync(resolved);
}
