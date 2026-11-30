import type { AthleteSettings, Ride } from '../types/ride';

const DB_NAME = 'etapa-cycling-db';
const DB_VERSION = 1;
const STORE_NAME = 'rides_store';
const RIDES_KEY = 'all_rides';
const SETTINGS_STORAGE_KEY = 'etapa_athlete_settings_v1';

export const DEFAULT_ATHLETE_SETTINGS: AthleteSettings = {
  ftpWatts: 250,
  maxHrBpm: 188,
  restingHrBpm: 52,
  weightKg: 70,
};

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible en este navegador.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Error al abrir IndexedDB.'));
  });
}

/**
 * Loads persisted rides from IndexedDB, returning [] if none are stored yet.
 */
export async function loadRides(): Promise<Ride[]> {
  try {
    const db = await openDatabase();
    return await new Promise<Ride[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(RIDES_KEY);
      req.onsuccess = () => {
        const record = req.result as { id: string; rides?: Ride[] } | undefined;
        resolve(Array.isArray(record?.rides) ? record.rides : []);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return [];
  }
}

/**
 * Persists the full ride list to IndexedDB.
 */
export async function saveRides(rides: Ride[]): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ id: RIDES_KEY, rides });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore persistence failures in restricted environments
  }
}

function sanitizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Loads athlete physiological settings from localStorage with safe defaults.
 */
export function loadSettings(): AthleteSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ATHLETE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AthleteSettings>;
    const maxHrBpm = sanitizeNumber(parsed.maxHrBpm, DEFAULT_ATHLETE_SETTINGS.maxHrBpm, 120, 230);
    const restingHrBpm = sanitizeNumber(
      parsed.restingHrBpm,
      DEFAULT_ATHLETE_SETTINGS.restingHrBpm,
      30,
      Math.min(110, maxHrBpm - 20),
    );
    return {
      ftpWatts: sanitizeNumber(parsed.ftpWatts, DEFAULT_ATHLETE_SETTINGS.ftpWatts, 80, 600),
      maxHrBpm,
      restingHrBpm,
      weightKg: sanitizeNumber(parsed.weightKg, DEFAULT_ATHLETE_SETTINGS.weightKg, 35, 160),
    };
  } catch {
    return { ...DEFAULT_ATHLETE_SETTINGS };
  }
}

/**
 * Persists athlete physiological settings to localStorage.
 */
export function saveSettings(settings: AthleteSettings): void {
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage errors in restricted environments
  }
}
