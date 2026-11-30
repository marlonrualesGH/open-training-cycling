import type {
  AthleteSettings,
  HrCustomBasis,
  HrZoneMethod,
  PowerZoneMethod,
  Ride,
  RideSplit,
  ZoneDefinition,
} from '../types/ride';
import { getPresetHrZones, getPresetPowerZones } from './analytics';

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
  hasPowerMeter: true,
  hrZoneMethod: 'karvonen',
  lthrBpm: Math.round(188 * 0.88),
  powerZoneMethod: 'coggan_6',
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
 * Filters ride splits to keep only genuine laps marked on the recording device.
 */
export function getDeviceSplits(splits: RideSplit[] | undefined): RideSplit[] {
  if (!Array.isArray(splits)) return [];
  return splits.filter((split) => split.origin === 'device');
}

/**
 * Loads persisted rides from IndexedDB, returning [] if none are stored yet.
 * Drops legacy synthetic 5 km splits without `origin: 'device'` while preserving rides.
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
        const rides = Array.isArray(record?.rides)
          ? record.rides.map((ride) => ({
              ...ride,
              splits: getDeviceSplits(ride.splits),
            }))
          : [];
        resolve(rides);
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

function sanitizeDecimal(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value * 10) / 10));
}

const VALID_HR_METHODS: ReadonlySet<HrZoneMethod> = new Set([
  'karvonen',
  'max_hr',
  'friel_lthr',
  'seiler_3',
  'custom',
]);

const VALID_POWER_METHODS: ReadonlySet<PowerZoneMethod> = new Set([
  'coggan_6',
  'seiler_3',
  'custom',
]);

const VALID_HR_BASES: ReadonlySet<HrCustomBasis> = new Set([
  'karvonen',
  'max_hr',
  'friel_lthr',
]);

function sanitizeZones(rawZones: unknown): ZoneDefinition[] | undefined {
  if (!Array.isArray(rawZones) || rawZones.length === 0) return undefined;
  const cleaned: ZoneDefinition[] = [];
  for (const item of rawZones) {
    if (!item || typeof item !== 'object') continue;
    const z = item as Partial<ZoneDefinition>;
    if (
      typeof z.zone !== 'string' ||
      typeof z.name !== 'string' ||
      typeof z.minPct !== 'number' ||
      !Number.isFinite(z.minPct) ||
      typeof z.maxPct !== 'number' ||
      !Number.isFinite(z.maxPct)
    ) {
      continue;
    }
    const minPct = Math.max(0, Math.min(250, Math.round(z.minPct)));
    const maxPct = Math.max(minPct + 1, Math.min(300, Math.round(z.maxPct)));
    cleaned.push({
      zone: z.zone.trim() || `Z${cleaned.length + 1}`,
      name: z.name.trim() || `Zona ${cleaned.length + 1}`,
      minPct,
      maxPct,
      color: typeof z.color === 'string' && z.color.trim() ? z.color : 'var(--z2)',
    });
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

/**
 * Loads athlete physiological settings from localStorage with safe defaults.
 */
export function loadSettings(): AthleteSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ATHLETE_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AthleteSettings>;
    const maxHrBpm = sanitizeNumber(parsed.maxHrBpm, DEFAULT_ATHLETE_SETTINGS.maxHrBpm, 110, 230);
    const restingHrBpm = sanitizeNumber(
      parsed.restingHrBpm,
      DEFAULT_ATHLETE_SETTINGS.restingHrBpm,
      30,
      Math.min(110, maxHrBpm - 20),
    );
    const defaultLthr = Math.round(maxHrBpm * 0.88);
    const lthrBpm = sanitizeNumber(
      parsed.lthrBpm,
      defaultLthr,
      Math.min(restingHrBpm + 10, maxHrBpm),
      maxHrBpm,
    );
    const hrZoneMethod: HrZoneMethod =
      typeof parsed.hrZoneMethod === 'string' && VALID_HR_METHODS.has(parsed.hrZoneMethod as HrZoneMethod)
        ? (parsed.hrZoneMethod as HrZoneMethod)
        : DEFAULT_ATHLETE_SETTINGS.hrZoneMethod;
    const powerZoneMethod: PowerZoneMethod =
      typeof parsed.powerZoneMethod === 'string' &&
      VALID_POWER_METHODS.has(parsed.powerZoneMethod as PowerZoneMethod)
        ? (parsed.powerZoneMethod as PowerZoneMethod)
        : DEFAULT_ATHLETE_SETTINGS.powerZoneMethod;
    const hrCustomBasis: HrCustomBasis | undefined =
      typeof parsed.hrCustomBasis === 'string' && VALID_HR_BASES.has(parsed.hrCustomBasis as HrCustomBasis)
        ? (parsed.hrCustomBasis as HrCustomBasis)
        : undefined;

    const hrZones = sanitizeZones(parsed.hrZones) ?? (hrZoneMethod === 'custom' ? getPresetHrZones('karvonen') : undefined);
    const powerZones =
      sanitizeZones(parsed.powerZones) ?? (powerZoneMethod === 'custom' ? getPresetPowerZones('coggan_6') : undefined);

    return {
      ftpWatts: sanitizeNumber(parsed.ftpWatts, DEFAULT_ATHLETE_SETTINGS.ftpWatts, 50, 650),
      maxHrBpm,
      restingHrBpm,
      weightKg: sanitizeDecimal(parsed.weightKg, DEFAULT_ATHLETE_SETTINGS.weightKg, 35, 160),
      hasPowerMeter: typeof parsed.hasPowerMeter === 'boolean' ? parsed.hasPowerMeter : true,
      hrZoneMethod,
      hrCustomBasis,
      lthrBpm,
      hrZones,
      powerZoneMethod,
      powerZones,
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
