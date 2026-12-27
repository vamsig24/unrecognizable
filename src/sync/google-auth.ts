import { APP_NAME } from "../app-name";

/**
 * Google sign-in for a browser-only app. Access tokens last about an hour and
 * are held in memory only, never saved. Google shows its window only in direct
 * response to a click, so call `signIn` straight from a click handler.
 */
const SCRIPT = "https://accounts.google.com/gsi/client";
/** Only files this app creates or the user opens with it. No access to anything else in Drive. */
export const SCOPE = "https://www.googleapis.com/auth/drive.file";

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  scope?: string;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(options?: { prompt?: string; login_hint?: string }): void;
}
interface GoogleOAuth {
  initTokenClient(config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type?: string; message?: string }) => void;
  }): TokenClient;
  revoke(token: string, done?: () => void): void;
}
declare global {
  interface Window {
    google?: { accounts: { oauth2: GoogleOAuth } };
  }
}

export class SignInError extends Error {}

export const isClientId = (value: string) =>
  /^[\w-]+\.apps\.googleusercontent\.com$/.test(value.trim());

let loading: Promise<void> | null = null;
/** Loads Google's script ahead of time, so the click can open the window at once. */
export const loadGoogle = (): Promise<void> => {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new SignInError("Couldn't reach Google. Check your connection and try again."));
    };
    document.head.append(script);
  });
  return loading;
};

let token: { value: string; expiresAt: number; clientId: string } | null = null;

export const currentToken = (clientId: string): string | null =>
  token && token.clientId === clientId && token.expiresAt > Date.now() ? token.value : null;
export const forgetToken = () => {
  token = null;
};

export const signIn = async (clientId: string, hint?: string): Promise<string> => {
  const existing = currentToken(clientId);
  if (existing) return existing;
  await loadGoogle();
  const oauth = window.google?.accounts?.oauth2;
  if (!oauth) throw new SignInError("Google sign-in didn't load. Reload the page and try again.");
  return new Promise((resolve, reject) => {
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(
            new SignInError(
              r.error === "access_denied"
                ? "Google access wasn't granted, so nothing was synced."
                : `Google sign-in failed: ${r.error_description || r.error || "no token returned"}.`,
            ),
          );
          return;
        }
        if (r.scope && !r.scope.split(" ").includes(SCOPE)) {
          reject(new SignInError(`${APP_NAME} needs the Google Drive permission to save your sheet. Sign in again and allow it.`));
          return;
        }
        // Stop using the token a minute early so it can't expire partway through a sync.
        const seconds = Math.max(0, Number(r.expires_in ?? 3600) - 60);
        token = { value: r.access_token, expiresAt: Date.now() + seconds * 1000, clientId };
        resolve(r.access_token);
      },
      error_callback: (e) =>
        reject(
          new SignInError(
            e.type === "popup_failed_to_open"
              ? "Your browser blocked the Google window. Allow pop-ups for this page, then try again."
              : e.type === "popup_closed"
                ? "The Google window was closed before sign-in finished. If it said “Access blocked”, add your Google address as a test user."
                : "Google sign-in failed. Try again.",
          ),
        ),
    });
    client.requestAccessToken({ prompt: "", ...(hint ? { login_hint: hint } : {}) });
  });
};

/** Withdraws this app's access. The Sheet stays in the user's Drive. */
export const signOut = async () => {
  const value = token?.value;
  token = null;
  const oauth = window.google?.accounts?.oauth2;
  if (value && oauth) await new Promise<void>((done) => oauth.revoke(value, done));
};
