import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { DriveItem, SharedDrive } from '../types/crop';
import { extractGoogleAccessToken } from './driveAuthHelpers';

export const DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.file',
];

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApps()[0];
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of DRIVE_SCOPES) {
  provider.addScope(scope);
}

let isSigningIn = false;
// Mandatory in-memory token caching (never localStorage/sessionStorage)
let cachedAccessToken: string | null = null;
let currentAuthUser: DriveAuthUser | null = null;

export interface DriveAuthUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
}

interface DriveAuthListener {
  onAuthenticated: (user: DriveAuthUser, token: string) => void;
  onNeedsAuth: (user: DriveAuthUser | null) => void;
}

const authListeners = new Set<DriveAuthListener>();

function mapFirebaseUser(user: User | null): DriveAuthUser | null {
  return user
    ? {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
      }
    : null;
}

function notifyAuthenticated(user: DriveAuthUser, token: string) {
  for (const listener of authListeners) {
    listener.onAuthenticated(user, token);
  }
}

function notifyNeedsAuth(user: DriveAuthUser | null) {
  for (const listener of authListeners) {
    listener.onNeedsAuth(user);
  }
}

export function initDriveAuth(
  onAuthenticated: (user: DriveAuthUser, token: string) => void,
  onNeedsAuth: (user: DriveAuthUser | null) => void
) {
  const listener: DriveAuthListener = { onAuthenticated, onNeedsAuth };
  authListeners.add(listener);

  if (currentAuthUser && cachedAccessToken) {
    onAuthenticated(currentAuthUser, cachedAccessToken);
  }

  const unsub = onAuthStateChanged(auth, (user: User | null) => {
    const mapped = mapFirebaseUser(user);
    currentAuthUser = mapped;
    if (mapped && cachedAccessToken) {
      onAuthenticated(mapped, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onNeedsAuth(mapped);
    }
  });

  return () => {
    authListeners.delete(listener);
    unsub();
  };
}

export async function signInWithGoogleDrive(forceAccountSelect = false): Promise<{
  user: DriveAuthUser;
  accessToken: string;
}> {
  try {
    isSigningIn = true;
    provider.setCustomParameters({
      prompt: forceAccountSelect ? 'select_account consent' : 'consent',
    });
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = extractGoogleAccessToken(credential?.accessToken, result as any);
    const mappedUser = mapFirebaseUser(result.user)!;

    cachedAccessToken = accessToken;
    currentAuthUser = mappedUser;
    notifyAuthenticated(mappedUser, accessToken);

    return {
      user: mappedUser,
      accessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  currentAuthUser = null;
  await auth.signOut();
  notifyNeedsAuth(null);
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

async function driveFetch(url: string, options: RequestInit = {}): Promise<Response> {
  if (!cachedAccessToken) {
    throw new DriveAuthExpiredError('Not authenticated with Google Drive');
  }
  const headers = new Headers(options.headers || {});
  headers.set('Authorization', `Bearer ${cachedAccessToken}`);

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    cachedAccessToken = null;
    notifyNeedsAuth(currentAuthUser);
    throw new DriveAuthExpiredError('Google Drive token expired');
  }
  return res;
}

export interface ListDriveParams {
  folderId?: string;
  mode?: 'myDrive' | 'sharedWithMe' | 'sharedDrive';
  driveId?: string;
  searchQuery?: string;
  pdfOnly?: boolean;
  foldersOnly?: boolean;
  sortBy?: 'name' | 'modifiedTime desc' | 'quotaBytesUsed desc';
  pageToken?: string;
}

export async function listDriveItems(params: ListDriveParams): Promise<{
  items: DriveItem[];
  nextPageToken?: string;
}> {
  const {
    folderId = 'root',
    mode = 'myDrive',
    driveId,
    searchQuery = '',
    pdfOnly = false,
    foldersOnly = false,
    sortBy = 'name',
    pageToken,
  } = params;

  const qParts: string[] = ['trashed = false'];

  if (searchQuery.trim()) {
    const escaped = searchQuery.trim().replace(/'/g, "\\'");
    qParts.push(`name contains '${escaped}'`);
    if (foldersOnly) {
      qParts.push(`mimeType = 'application/vnd.google-apps.folder'`);
    } else if (pdfOnly) {
      qParts.push(
        `(mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/pdf')`
      );
    }
  } else if (mode === 'sharedWithMe' && folderId === 'sharedWithMe') {
    qParts.push('sharedWithMe = true');
    if (foldersOnly) {
      qParts.push(`mimeType = 'application/vnd.google-apps.folder'`);
    } else if (pdfOnly) {
      qParts.push(
        `(mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/pdf')`
      );
    }
  } else {
    qParts.push(`'${folderId}' in parents`);
    if (foldersOnly) {
      qParts.push(`mimeType = 'application/vnd.google-apps.folder'`);
    } else if (pdfOnly) {
      qParts.push(
        `(mimeType = 'application/vnd.google-apps.folder' or mimeType = 'application/pdf')`
      );
    }
  }

  const qs = new URLSearchParams({
    q: qParts.join(' and '),
    fields:
      'nextPageToken, files(id, name, mimeType, size, modifiedTime, parents, driveId, shared, webViewLink, iconLink)',
    orderBy: `folder,${sortBy}`,
    pageSize: '100',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });

  if (mode === 'sharedDrive' && driveId) {
    qs.set('corpora', 'drive');
    qs.set('driveId', driveId);
  }
  if (pageToken) {
    qs.set('pageToken', pageToken);
  }

  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Drive API error (${res.status}): ${errText}`);
  }
  const data = await res.json();
  const items: DriveItem[] = (data.files || []).map((f: any) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    size: f.size,
    modifiedTime: f.modifiedTime,
    parents: f.parents,
    driveId: f.driveId,
    shared: f.shared,
    webViewLink: f.webViewLink,
    iconLink: f.iconLink,
    isFolder: f.mimeType === 'application/vnd.google-apps.folder',
  }));
  return { items, nextPageToken: data.nextPageToken };
}

export async function listSharedDrives(): Promise<SharedDrive[]> {
  try {
    const res = await driveFetch(
      'https://www.googleapis.com/drive/v3/drives?pageSize=50&fields=drives(id,name)'
    );
    if (!res.ok) return [];
    const data = await res.json();
    return data.drives || [];
  } catch {
    return [];
  }
}

export async function createDriveFolder(name: string, parentId: string): Promise<DriveItem> {
  const res = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id,name,mimeType,parents',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: 'application/vnd.google-apps.folder',
        parents: [parentId === 'sharedWithMe' ? 'root' : parentId],
      }),
    }
  );
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Failed to create folder (${res.status}): ${errText}`);
  }
  const f = await res.json();
  return {
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    parents: f.parents,
    isFolder: true,
  };
}

export async function downloadDriveFile(
  fileId: string,
  expectedSizeBytes: number,
  onProgress: (loaded: number, total: number) => void,
  signal?: AbortSignal
): Promise<Uint8Array> {
  if (!cachedAccessToken) throw new DriveAuthExpiredError();
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`,
    {
      headers: { Authorization: `Bearer ${cachedAccessToken}` },
      signal,
    }
  );
  if (res.status === 401) {
    cachedAccessToken = null;
    notifyNeedsAuth(currentAuthUser);
    throw new DriveAuthExpiredError();
  }
  if (!res.ok) {
    throw new Error(`Failed to download file (${res.status})`);
  }

  const contentLength = Number(res.headers.get('Content-Length') || expectedSizeBytes || 0);
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress(buf.byteLength, buf.byteLength);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress(loaded, Math.max(contentLength, loaded));
    }
  }

  const result = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

export async function findExistingFilesInFolder(
  folderId: string
): Promise<Map<string, string>> {
  const qs = new URLSearchParams({
    q: `'${folderId}' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'`,
    fields: 'files(id, name)',
    pageSize: '500',
    includeItemsFromAllDrives: 'true',
    supportsAllDrives: 'true',
  });
  const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?${qs.toString()}`);
  if (!res.ok) return new Map();
  const data = await res.json();
  const map = new Map<string, string>();
  for (const f of data.files || []) {
    map.set(String(f.name).toLowerCase(), f.id);
  }
  return map;
}

export function uploadFileToDrive(params: {
  blob: Blob;
  fileName: string;
  mimeType: string;
  parentFolderId: string;
  existingFileId?: string;
  onProgress: (pct: number) => void;
}): Promise<{ id: string; name: string }> {
  return new Promise((resolve, reject) => {
    if (!cachedAccessToken) {
      reject(new DriveAuthExpiredError());
      return;
    }

    const boundary = '-------pdf_crop_studio_boundary_' + Date.now();
    const metadata: Record<string, any> = {
      name: params.fileName,
      mimeType: params.mimeType,
    };
    if (!params.existingFileId) {
      metadata.parents = [params.parentFolderId];
    }

    const delimiter = `\r\n--${boundary}\r\n`;
    const closeDelimiter = `\r\n--${boundary}--`;
    const metaPart =
      delimiter +
      'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
      JSON.stringify(metadata) +
      delimiter +
      `Content-Type: ${params.mimeType}\r\n\r\n`;

    const multipartBody = new Blob([metaPart, params.blob, closeDelimiter]);

    const xhr = new XMLHttpRequest();
    const url = params.existingFileId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(
          params.existingFileId
        )}?uploadType=multipart&supportsAllDrives=true&fields=id,name`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id,name';

    xhr.open(params.existingFileId ? 'PATCH' : 'POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${cachedAccessToken}`);
    xhr.setRequestHeader('Content-Type', `multipart/related; boundary="${boundary}"`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        params.onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        cachedAccessToken = null;
        notifyNeedsAuth(currentAuthUser);
        reject(new DriveAuthExpiredError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        params.onProgress(100);
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          resolve({ id: params.existingFileId || 'uploaded', name: params.fileName });
        }
      } else {
        reject(new Error(`Drive upload failed (${xhr.status}): ${xhr.responseText}`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading to Google Drive'));
    };

    xhr.send(multipartBody);
  });
}
