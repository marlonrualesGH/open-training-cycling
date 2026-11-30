export interface TrackPoint {
  timeSec: number;        // elapsed seconds from start
  distanceM: number;      // cumulative meters
  lat?: number;
  lon?: number;
  elevationM?: number;
  powerW?: number;
  heartRateBpm?: number;
  cadenceRpm?: number;
  speedKmh?: number;
  gradePct?: number;
}

export interface RideSplit {
  index: number;
  label: string;          // e.g. "Parcial 1", "Intervalo 1"
  distanceM: number;
  durationSec: number;
  avgSpeedKmh: number;
  elevationGainM: number;
  avgPowerW?: number;
  avgHrBpm?: number;
  avgCadenceRpm?: number;
  origin?: 'device' | 'synthetic';
  trigger?: string;
}

export interface RideSummary {
  distanceKm: number;
  movingTimeSec: number;
  elapsedTimeSec: number;
  elevationGainM: number;
  avgSpeedKmh: number;
  maxSpeedKmh: number;
  avgPowerW?: number;
  normalizedPowerW?: number;
  maxPowerW?: number;
  avgHrBpm?: number;
  maxHrBpm?: number;
  avgCadenceRpm?: number;
  intensityFactor?: number;
  tss?: number;
  caloriesKcal?: number;
}

export interface Ride {
  id: string;
  name: string;
  dateIso: string;        // ISO 8601 date string
  source: 'fit' | 'gpx' | 'strava' | 'sample';
  location?: string;
  fileName?: string;
  summary: RideSummary;
  points: TrackPoint[];
  splits: RideSplit[];
  vo2Test?: boolean;      // marcada por el usuario como intento de VO₂ máx.
}

export type HrZoneMethod = 'karvonen' | 'max_hr' | 'friel_lthr' | 'seiler_3' | 'custom';
export type PowerZoneMethod = 'coggan_6' | 'seiler_3' | 'custom';
export type HrCustomBasis = 'karvonen' | 'max_hr' | 'friel_lthr';

export interface ZoneDefinition {
  zone: string;
  name: string;
  minPct: number;
  maxPct: number;
  color: string;
}

export interface AthleteSettings {
  ftpWatts: number;         // default 250
  maxHrBpm: number;         // default 188
  restingHrBpm: number;     // default 52
  weightKg: number;         // default 70
  hasPowerMeter: boolean;   // default true
  hrZoneMethod: HrZoneMethod; // default 'karvonen'
  hrCustomBasis?: HrCustomBasis;
  lthrBpm?: number;         // default Math.round(maxHrBpm * 0.88)
  hrZones?: ZoneDefinition[];
  powerZoneMethod: PowerZoneMethod; // default 'coggan_6'
  powerZones?: ZoneDefinition[];
}

export interface ZoneBucket {
  zone: string;           // e.g. "Z1"
  name: string;           // Spanish name e.g. "Recuperación activa"
  rangeLabel: string;     // e.g. "< 138 W"
  seconds: number;
  pct: number;
  color: string;
}

export interface PeakEffort {
  label: string;          // "5 s", "1 min", "5 min", "20 min"
  durationSec: number;
  watts?: number;
  wPerKg?: number;
}
