import { UiLang } from '../types/crop';

export interface MinimalDriveAuthResult {
  accessToken?: string | null;
  _tokenResponse?: {
    oauthAccessToken?: string | null;
  } | null;
}

/**
 * Extracts a Google OAuth access token from Firebase's OAuthCredential or raw token response fallback.
 * Throws a typed error (`missing_access_token`) when Google did not return a Drive access token.
 */
export function extractGoogleAccessToken(
  credentialAccessToken: string | null | undefined,
  rawResult?: MinimalDriveAuthResult | null
): string {
  const token =
    (typeof credentialAccessToken === 'string' && credentialAccessToken.trim()) ||
    (typeof rawResult?._tokenResponse?.oauthAccessToken === 'string' &&
      rawResult._tokenResponse.oauthAccessToken.trim()) ||
    '';

  if (!token) {
    const err = new Error('Google sign-in completed without returning a Drive access token.');
    (err as Error & { code?: string }).code = 'auth/missing-access-token';
    throw err;
  }

  return token;
}

/**
 * Formats Firebase Auth & Google OAuth popup errors into clear, actionable user messages.
 */
export function formatDriveAuthError(err: unknown, lang: UiLang): string {
  const code = typeof (err as any)?.code === 'string' ? (err as any).code : '';
  const message =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
      ? err
      : '';

  if (code === 'auth/popup-blocked') {
    return lang === 'ar'
      ? 'قام المتصفح بحظر نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة (Popups) لهذا الموقع ثم المحاولة مجدداً.'
      : 'The sign-in popup was blocked by your browser. Please allow popups for this site and try again.';
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return lang === 'ar'
      ? 'تم إغلاق نافذة تسجيل الدخول قبل إتمام الربط. يرجى المحاولة مرة أخرى وإكمال الموافقة على الصلاحيات.'
      : 'The sign-in popup was closed before finishing. Please try again and complete the Google authorization.';
  }

  if (code === 'auth/unauthorized-domain') {
    return lang === 'ar'
      ? 'هذا النطاق غير مصرح له بتسجيل الدخول في إعدادات Firebase Auth (auth/unauthorized-domain)'
      : 'This domain is not authorized for Google Sign-In in Firebase Auth (auth/unauthorized-domain).';
  }

  if (code === 'auth/network-request-failed') {
    return lang === 'ar'
      ? 'تعذر الاتصال بخدمة تسجيل الدخول من Google بسبب خطأ في الشبكة. تحقق من الاتصال وحاول مجدداً.'
      : 'Network error while contacting Google Sign-In. Please check your connection and try again.';
  }

  if (code === 'auth/missing-access-token') {
    return lang === 'ar'
      ? 'تم تسجيل الدخول لكن Google لم يُرجع رمز وصول لـ Google Drive. أعد المحاولة وتأكد من تحديد مربع صلاحيات Google Drive.'
      : 'Signed in, but Google did not return a Drive access token. Please retry and ensure the Google Drive permission checkbox is checked.';
  }

  if (message) {
    return lang === 'ar'
      ? `تعذر ربط حساب Google Drive: ${message}`
      : `Failed to connect Google Drive: ${message}`;
  }

  return lang === 'ar'
    ? 'تعذر إتمام ربط حساب Google Drive. يرجى المحاولة مرة أخرى.'
    : 'Could not complete Google Drive sign-in. Please try again.';
}
