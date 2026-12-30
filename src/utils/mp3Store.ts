import { StoredTrack } from '../types/launcher';

const DB_NAME = 'camry-210178-mp3-store';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function parseFileMeta(fileName: string): { name: string; artist: string } {
  const cleaned = fileName.replace(/\.(mp3|m4a|wav|ogg|flac|aac)$/i, '').trim();
  const dashIdx = cleaned.indexOf(' - ');
  if (dashIdx > 0) {
    return {
      artist: cleaned.slice(0, dashIdx).trim(),
      name: cleaned.slice(dashIdx + 3).trim(),
    };
  }
  return {
    name: cleaned || fileName,
    artist: 'Device MP3',
  };
}

function readAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = new Audio();
    probe.preload = 'metadata';
    const done = (val: number) => {
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(val) && val > 0 ? val : 0);
    };
    probe.onloadedmetadata = () => done(probe.duration);
    probe.onerror = () => done(0);
    probe.src = url;
    setTimeout(() => done(0), 2500);
  });
}

export async function saveTrackFile(file: File): Promise<StoredTrack> {
  const db = await openDb();
  const { name, artist } = parseFileMeta(file.name);
  const duration = await readAudioDuration(file);
  const track: StoredTrack = {
    id: `trk-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name,
    artist,
    size: file.size,
    type: file.type || 'audio/mpeg',
    duration,
    addedAt: Date.now(),
    blob: file,
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(track);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  db.close();
  return track;
}

export async function listStoredTracks(): Promise<StoredTrack[]> {
  try {
    const db = await openDb();
    const tracks = await new Promise<StoredTrack[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredTrack[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return tracks
      .map(({ blob: _blob, ...meta }) => meta)
      .sort((a, b) => a.addedAt - b.addedAt);
  } catch {
    return [];
  }
}

export async function getTrackBlob(id: string): Promise<Blob | null> {
  try {
    const db = await openDb();
    const record = await new Promise<StoredTrack | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredTrack | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return record?.blob ?? null;
  } catch {
    return null;
  }
}

export async function deleteStoredTrack(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearAllTracks(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
