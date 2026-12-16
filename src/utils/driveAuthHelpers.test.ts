import test from 'node:test';
import assert from 'node:assert/strict';
import { extractGoogleAccessToken, formatDriveAuthError } from './driveAuthHelpers.ts';

test('extractGoogleAccessToken prefers credential accessToken when present', () => {
  const token = extractGoogleAccessToken('ya29.primary', {
    _tokenResponse: { oauthAccessToken: 'ya29.fallback' },
  });
  assert.equal(token, 'ya29.primary');
});

test('extractGoogleAccessToken uses _tokenResponse fallback when credential token is empty', () => {
  const token = extractGoogleAccessToken(undefined, {
    _tokenResponse: { oauthAccessToken: 'ya29.fallback' },
  });
  assert.equal(token, 'ya29.fallback');
});

test('extractGoogleAccessToken throws coded error when no token is present', () => {
  assert.throws(
    () => extractGoogleAccessToken(null, { _tokenResponse: { oauthAccessToken: '' } }),
    (err: any) => err?.code === 'auth/missing-access-token'
  );
});

test('formatDriveAuthError maps known Firebase popup and permission errors in AR and EN', () => {
  const arBlocked = formatDriveAuthError({ code: 'auth/popup-blocked' }, 'ar');
  assert.match(arBlocked, /حظر/);

  const enClosed = formatDriveAuthError({ code: 'auth/popup-closed-by-user' }, 'en');
  assert.match(enClosed, /closed before finishing/);

  const arMissingToken = formatDriveAuthError({ code: 'auth/missing-access-token' }, 'ar');
  assert.match(arMissingToken, /Google Drive/);

  const enFallback = formatDriveAuthError(new Error('Custom gateway issue'), 'en');
  assert.match(enFallback, /Custom gateway issue/);
});
