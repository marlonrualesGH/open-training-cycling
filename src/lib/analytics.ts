import type {
  AthleteSettings,
  HrZoneMethod,
  PeakEffort,
  PowerZoneMethod,
  Ride,
  RideSplit,
  RideSummary,
  TrackPoint,
  ZoneBucket,
  ZoneDefinition,
} from '../types/ride';

const EARTH_RADIUS_M = 6_371_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function smoothElevations3Pt(elevations: number[]): number[] {
  if (elevations.length < 3) return [...elevations];
  const out = new Array<number>(elevations.length);
  out[0] = (elevations[0] * 2 + elevations[1]) / 3;
  for (let i = 1; i < elevations.length - 1; i++) {
    out[i] = (elevations[i - 1] + elevations[i] + elevations[i + 1]) / 3;
  }
  const last = elevations.length - 1;
  out[last] = (elevations[last - 1] + elevations[last] * 2) / 3;
  return out;
}

/**
 * Computes positive elevation gain in meters using 3-point smoothing
 * and a hysteresis threshold (1.5 m) to suppress barometric/GPS jitter
 * without discarding steady low-grade climbs.
 */
export function computeElevationGain(points: TrackPoint[], thresholdM = 1.5): number {
  const validEle: number[] = [];
  for (const p of points) {
    if (typeof p.elevationM === 'number' && Number.isFinite(p.elevationM)) {
      validEle.push(p.elevationM);
    }
  }
  if (validEle.length < 2) return 0;

  const smoothed = smoothElevations3Pt(validEle);
  let gain = 0;
  let ref = smoothed[0];

  for (let i = 1; i < smoothed.length; i++) {
    const ele = smoothed[i];
    if (ele - ref >= thresholdM) {
      gain += ele - ref;
      ref = ele;
    } else if (ref - ele >= thresholdM) {
      ref = ele;
    }
  }

  return Math.round(gain);
}

/**
 * Populates missing gradePct values in place/copy using smoothed elevation
 * over a ~30 m horizontal window so charts show realistic gradients.
 */
export function populatePointGrades(points: TrackPoint[]): TrackPoint[] {
  if (points.length === 0) return [];
  const hasAllGrades = points.every((p) => typeof p.gradePct === 'number' && Number.isFinite(p.gradePct));
  if (hasAllGrades) return points;

  const rawEles = points.map((p) =>
    typeof p.elevationM === 'number' && Number.isFinite(p.elevationM) ? p.elevationM : NaN,
  );
  const validIndices: number[] = [];
  const validEles: number[] = [];
  rawEles.forEach((e, idx) => {
    if (!Number.isNaN(e)) {
      validIndices.push(idx);
      validEles.push(e);
    }
  });

  if (validEles.length < 2) {
    return points.map((p) => ({ ...p, gradePct: p.gradePct ?? 0 }));
  }

  const smoothedValid = smoothElevations3Pt(validEles);
  const smoothedByIdx = new Array<number | undefined>(points.length).fill(undefined);
  validIndices.forEach((origIdx, k) => {
    smoothedByIdx[origIdx] = smoothedValid[k];
  });

  return points.map((p, i) => {
    if (typeof p.gradePct === 'number' && Number.isFinite(p.gradePct)) {
      return p;
    }
    const ele = smoothedByIdx[i];
    if (ele === undefined) {
      return { ...p, gradePct: 0 };
    }

    let back = i;
    while (back > 0 && p.distanceM - points[back].distanceM < 25) {
      back--;
    }
    let fwd = i;
    while (fwd < points.length - 1 && points[fwd].distanceM - p.distanceM < 25) {
      fwd++;
    }

    // Find closest valid elevation at back/fwd
    while (back < i && smoothedByIdx[back] === undefined) back++;
    while (fwd > i && smoothedByIdx[fwd] === undefined) fwd--;

    const eBack = smoothedByIdx[back];
    const eFwd = smoothedByIdx[fwd];
    const dDist = points[fwd].distanceM - points[back].distanceM;

    if (eBack === undefined || eFwd === undefined || dDist < 8) {
      return { ...p, gradePct: 0 };
    }

    const grade = clamp(((eFwd - eBack) / dDist) * 100, -30, 35);
    return { ...p, gradePct: Number(grade.toFixed(1)) };
  });
}

function getDtSeconds(points: TrackPoint[], index: number): number {
  if (index <= 0) return 0;
  const dt = points[index].timeSec - points[index - 1].timeSec;
  if (!Number.isFinite(dt) || dt <= 0) return 0;
  return dt;
}

function isMovingSegment(prev: TrackPoint, curr: TrackPoint, dt: number): boolean {
  if (dt <= 0 || dt > 30) return false;
  const dDist = Math.max(0, curr.distanceM - prev.distanceM);
  const calcSpeedKmh = (dDist / dt) * 3.6;
  const speed = curr.speedKmh ?? calcSpeedKmh;
  const hasPower = (curr.powerW ?? 0) > 10 || (prev.powerW ?? 0) > 10;
  const hasCadence = (curr.cadenceRpm ?? 0) > 10;
  return speed >= 1.5 || hasPower || hasCadence;
}

/**
 * Resamples a numeric channel across active riding time onto a 1 Hz grid.
 * Pauses (> 30s gaps) break segments so rolling averages do not bridge stops.
 */
function build1HzSeries(
  points: TrackPoint[],
  accessor: (p: TrackPoint) => number | undefined,
): number[] {
  if (points.length === 0) return [];
  const series: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const val = accessor(points[i]);
    if (val === undefined || !Number.isFinite(val)) continue;

    if (i === 0) {
      series.push(val);
      continue;
    }

    const prev = points[i - 1];
    const prevVal = accessor(prev);
    const dt = points[i].timeSec - prev.timeSec;

    if (!Number.isFinite(dt) || dt <= 0) {
      continue;
    }

    if (dt > 30 || prevVal === undefined || !Number.isFinite(prevVal)) {
      series.push(val);
      continue;
    }

    const steps = Math.max(1, Math.round(dt));
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      series.push(prevVal + (val - prevVal) * frac);
    }
  }

  return series;
}

/**
 * Computes Coggan Normalized Power (NP) using a 30-second rolling average
 * raised to the 4th power across a 1 Hz resampled power timeline.
 */
export function computeNormalizedPower(points: TrackPoint[]): number | undefined {
  const watts1Hz = build1HzSeries(points, (p) => p.powerW);
  if (watts1Hz.length === 0) return undefined;

  if (watts1Hz.length < 30) {
    const mean = watts1Hz.reduce((acc, w) => acc + w, 0) / watts1Hz.length;
    return Math.round(mean);
  }

  let rollingSum = 0;
  let fourthSum = 0;
  let count = 0;

  for (let i = 0; i < watts1Hz.length; i++) {
    rollingSum += watts1Hz[i];
    if (i >= 30) {
      rollingSum -= watts1Hz[i - 30];
    }
    if (i >= 29) {
      const avg30 = rollingSum / 30;
      fourthSum += Math.pow(avg30, 4);
      count++;
    }
  }

  if (count === 0) return undefined;
  return Math.round(Math.pow(fourthSum / count, 0.25));
}

function computeHrTss(
  points: TrackPoint[],
  settings: AthleteSettings,
): number | undefined {
  const maxHr = settings.maxHrBpm;
  const restHr = settings.restingHrBpm;
  const hrSpan = maxHr - restHr;
  if (hrSpan <= 10) return undefined;

  let trimp = 0;
  let hrSamples = 0;

  for (let i = 1; i < points.length; i++) {
    const hr = points[i].heartRateBpm;
    const dt = getDtSeconds(points, i);
    if (hr === undefined || !Number.isFinite(hr) || hr <= 0 || dt <= 0 || dt > 30) {
      continue;
    }
    hrSamples++;
    const hrr = clamp((hr - restHr) / hrSpan, 0, 1.15);
    trimp += (dt / 60) * hrr * 0.64 * Math.exp(1.92 * hrr);
  }

  if (hrSamples === 0) return undefined;

  // 1 hour at lactate threshold (LTHR or ~85% HR reserve) equals 100 TSS
  const lthrHrr =
    typeof settings.lthrBpm === 'number' && Number.isFinite(settings.lthrBpm)
      ? clamp((settings.lthrBpm - restHr) / hrSpan, 0.65, 0.95)
      : 0.85;
  const thresholdTrimp1h = 60 * lthrHrr * 0.64 * Math.exp(1.92 * lthrHrr);
  return Math.round((trimp / thresholdTrimp1h) * 100);
}

/**
 * Computes full summary telemetry for a ride given the athlete's settings.
 */
export function computeRideSummary(
  points: TrackPoint[],
  settings: AthleteSettings,
): RideSummary {
  if (points.length === 0) {
    return {
      distanceKm: 0,
      movingTimeSec: 0,
      elapsedTimeSec: 0,
      elevationGainM: 0,
      avgSpeedKmh: 0,
      maxSpeedKmh: 0,
    };
  }

  const firstTime = points[0].timeSec;
  const lastTime = points[points.length - 1].timeSec;
  const elapsedTimeSec = Math.max(0, Math.round(lastTime - firstTime));

  const totalDistanceM = Math.max(
    0,
    points[points.length - 1].distanceM - points[0].distanceM,
  );
  const distanceKm = Number((totalDistanceM / 1000).toFixed(2));

  let movingTimeSec = 0;
  let maxSpeedKmh = 0;

  let powerWeightedSum = 0;
  let powerWeightTime = 0;
  let maxPowerW: number | undefined;

  let hrWeightedSum = 0;
  let hrWeightTime = 0;
  let maxHrBpm: number | undefined;

  let cadWeightedSum = 0;
  let cadWeightTime = 0;

  let totalWorkJoules = 0;

  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const dt = i === 0 ? 1 : getDtSeconds(points, i);
    const effectiveDt = dt > 0 && dt <= 30 ? dt : 0;

    if (i > 0 && isMovingSegment(points[i - 1], p, dt)) {
      movingTimeSec += dt;
    }

    if (typeof p.speedKmh === 'number' && Number.isFinite(p.speedKmh) && p.speedKmh <= 115) {
      if (p.speedKmh > maxSpeedKmh) maxSpeedKmh = p.speedKmh;
    } else if (i > 0 && effectiveDt > 0) {
      const segSpeed = ((p.distanceM - points[i - 1].distanceM) / effectiveDt) * 3.6;
      if (Number.isFinite(segSpeed) && segSpeed <= 115 && segSpeed > maxSpeedKmh) {
        maxSpeedKmh = segSpeed;
      }
    }

    if (typeof p.powerW === 'number' && Number.isFinite(p.powerW) && p.powerW >= 0) {
      if (maxPowerW === undefined || p.powerW > maxPowerW) maxPowerW = Math.round(p.powerW);
      if (effectiveDt > 0) {
        powerWeightedSum += p.powerW * effectiveDt;
        powerWeightTime += effectiveDt;
        totalWorkJoules += p.powerW * effectiveDt;
      }
    }

    if (typeof p.heartRateBpm === 'number' && Number.isFinite(p.heartRateBpm) && p.heartRateBpm > 0) {
      if (maxHrBpm === undefined || p.heartRateBpm > maxHrBpm) maxHrBpm = Math.round(p.heartRateBpm);
      if (effectiveDt > 0) {
        hrWeightedSum += p.heartRateBpm * effectiveDt;
        hrWeightTime += effectiveDt;
      }
    }

    if (typeof p.cadenceRpm === 'number' && Number.isFinite(p.cadenceRpm) && p.cadenceRpm > 0) {
      if (effectiveDt > 0) {
        cadWeightedSum += p.cadenceRpm * effectiveDt;
        cadWeightTime += effectiveDt;
      }
    }
  }

  // Handle single-point or short indoor rides gracefully
  if (movingTimeSec === 0 && elapsedTimeSec > 0) {
    movingTimeSec = elapsedTimeSec;
  }
  const roundedMovingSec = Math.round(movingTimeSec);
  const elevationGainM = computeElevationGain(points);

  let avgSpeedKmh = 0;
  if (distanceKm > 0 && roundedMovingSec > 0) {
    avgSpeedKmh = Number((distanceKm / (roundedMovingSec / 3600)).toFixed(1));
  } else {
    const speedPts = points
      .map((p) => p.speedKmh)
      .filter((s): s is number => typeof s === 'number' && Number.isFinite(s) && s > 0);
    if (speedPts.length > 0) {
      avgSpeedKmh = Number(
        (speedPts.reduce((a, b) => a + b, 0) / speedPts.length).toFixed(1),
      );
    }
  }

  maxSpeedKmh = Number(Math.max(maxSpeedKmh, avgSpeedKmh).toFixed(1));

  const hasPowerMeter = settings.hasPowerMeter !== false;

  const avgPowerW =
    hasPowerMeter && powerWeightTime > 0
      ? Math.round(powerWeightedSum / powerWeightTime)
      : undefined;
  const normalizedPowerW =
    hasPowerMeter && avgPowerW !== undefined ? computeNormalizedPower(points) : undefined;
  const avgHrBpm =
    hrWeightTime > 0 ? Math.round(hrWeightedSum / hrWeightTime) : undefined;
  const avgCadenceRpm =
    cadWeightTime > 0 ? Math.round(cadWeightedSum / cadWeightTime) : undefined;

  const ftp = Math.max(50, settings.ftpWatts);
  let intensityFactor: number | undefined;
  let tss: number | undefined;

  if (hasPowerMeter && normalizedPowerW !== undefined && roundedMovingSec > 0) {
    const rawIf = normalizedPowerW / ftp;
    intensityFactor = Number(rawIf.toFixed(2));
    tss = Math.round(((roundedMovingSec * normalizedPowerW * rawIf) / (ftp * 3600)) * 100);
  } else {
    tss = computeHrTss(points, settings);
  }

  let caloriesKcal: number | undefined;
  if (hasPowerMeter && totalWorkJoules > 0) {
    // At ~23.9% gross cycling efficiency, 1 kJ of mechanical work ≈ 1 kcal burned
    caloriesKcal = Math.round(totalWorkJoules / 1000);
  } else if (avgHrBpm !== undefined && roundedMovingSec > 0) {
    const kcalPerMin = Math.max(
      2,
      (-55.0969 + 0.6309 * avgHrBpm + 0.1988 * settings.weightKg + 0.2017 * 32) / 4.184,
    );
    caloriesKcal = Math.round(kcalPerMin * (roundedMovingSec / 60));
  } else if (distanceKm > 0) {
    caloriesKcal = Math.round(distanceKm * 28 + elevationGainM * 0.12);
  }

  return {
    distanceKm,
    movingTimeSec: roundedMovingSec,
    elapsedTimeSec,
    elevationGainM,
    avgSpeedKmh,
    maxSpeedKmh,
    avgPowerW,
    normalizedPowerW,
    maxPowerW: hasPowerMeter ? maxPowerW : undefined,
    avgHrBpm,
    maxHrBpm,
    avgCadenceRpm,
    intensityFactor,
    tss,
    caloriesKcal,
  };
}

function formatSplitKmLabel(startKm: number, endKm: number): string {
  const fmt = (v: number) => (Math.abs(v - Math.round(v)) < 0.05 ? `${Math.round(v)}` : v.toFixed(1));
  return `Km ${fmt(startKm)}–${fmt(endKm)}`;
}

/**
 * Splits a ride into fixed-distance segments (default 5 km).
 */
export function computeSplits(points: TrackPoint[], splitKm = 5): RideSplit[] {
  if (points.length < 2 || splitKm <= 0) return [];

  const startDist = points[0].distanceM;
  const endDist = points[points.length - 1].distanceM;
  const totalDist = endDist - startDist;
  if (totalDist < 100) return [];

  const splitStepM = splitKm * 1000;
  const splits: RideSplit[] = [];

  let segStartIdx = 0;
  let splitIndex = 1;
  let targetBoundaryM = startDist + splitStepM;

  const buildSplit = (fromIdx: number, toIdx: number, index: number): RideSplit | null => {
    if (toIdx <= fromIdx) return null;
    const slice = points.slice(fromIdx, toIdx + 1);
    const distM = Math.max(0, slice[slice.length - 1].distanceM - slice[0].distanceM);
    if (distM < 30) return null;

    let movingSec = 0;
    let pSum = 0;
    let pTime = 0;
    let hrSum = 0;
    let hrTime = 0;

    for (let i = 1; i < slice.length; i++) {
      const dt = getDtSeconds(slice, i);
      if (dt <= 0 || dt > 30) continue;
      movingSec += dt;
      if (typeof slice[i].powerW === 'number' && Number.isFinite(slice[i].powerW)) {
        pSum += slice[i].powerW! * dt;
        pTime += dt;
      }
      if (typeof slice[i].heartRateBpm === 'number' && Number.isFinite(slice[i].heartRateBpm)) {
        hrSum += slice[i].heartRateBpm! * dt;
        hrTime += dt;
      }
    }

    const durationSec = Math.max(1, Math.round(movingSec || slice[slice.length - 1].timeSec - slice[0].timeSec));
    const avgSpeedKmh = Number(((distM / 1000) / (durationSec / 3600)).toFixed(1));
    const elevationGainM = computeElevationGain(slice, 1.2);

    const startKmVal = (slice[0].distanceM - startDist) / 1000;
    const endKmVal = (slice[slice.length - 1].distanceM - startDist) / 1000;

    return {
      index,
      label: formatSplitKmLabel(startKmVal, endKmVal),
      distanceM: Math.round(distM),
      durationSec,
      avgSpeedKmh,
      elevationGainM,
      avgPowerW: pTime > 0 ? Math.round(pSum / pTime) : undefined,
      avgHrBpm: hrTime > 0 ? Math.round(hrSum / hrTime) : undefined,
    };
  };

  for (let i = 1; i < points.length; i++) {
    if (points[i].distanceM >= targetBoundaryM) {
      const split = buildSplit(segStartIdx, i, splitIndex);
      if (split) {
        splits.push(split);
        splitIndex++;
      }
      segStartIdx = i;
      while (targetBoundaryM <= points[i].distanceM) {
        targetBoundaryM += splitStepM;
      }
    }
  }

  if (segStartIdx < points.length - 1) {
    const tail = buildSplit(segStartIdx, points.length - 1, splitIndex);
    if (tail) {
      splits.push(tail);
    }
  }

  return splits;
}

const HR_PRESETS: Record<Exclude<HrZoneMethod, 'custom'>, ZoneDefinition[]> = {
  karvonen: [
    { zone: 'Z1', name: 'Recuperación', minPct: 0, maxPct: 60, color: 'var(--h1)' },
    { zone: 'Z2', name: 'Aeróbico base', minPct: 60, maxPct: 70, color: 'var(--h2)' },
    { zone: 'Z3', name: 'Tempo aeróbico', minPct: 70, maxPct: 80, color: 'var(--h3)' },
    { zone: 'Z4', name: 'Umbral anaeróbico', minPct: 80, maxPct: 90, color: 'var(--h4)' },
    { zone: 'Z5', name: 'Máximo', minPct: 90, maxPct: 100, color: 'var(--h5)' },
  ],
  max_hr: [
    { zone: 'Z1', name: 'Recuperación', minPct: 0, maxPct: 60, color: 'var(--h1)' },
    { zone: 'Z2', name: 'Aeróbico base', minPct: 60, maxPct: 70, color: 'var(--h2)' },
    { zone: 'Z3', name: 'Tempo', minPct: 70, maxPct: 80, color: 'var(--h3)' },
    { zone: 'Z4', name: 'Umbral', minPct: 80, maxPct: 90, color: 'var(--h4)' },
    { zone: 'Z5', name: 'VO2 máx.', minPct: 90, maxPct: 100, color: 'var(--h5)' },
  ],
  friel_lthr: [
    { zone: 'Z1', name: 'Recuperación', minPct: 0, maxPct: 81, color: 'var(--h1)' },
    { zone: 'Z2', name: 'Resistencia aeróbica', minPct: 81, maxPct: 89, color: 'var(--h2)' },
    { zone: 'Z3', name: 'Tempo', minPct: 90, maxPct: 93, color: 'var(--h3)' },
    { zone: 'Z4', name: 'Sub-umbral', minPct: 94, maxPct: 99, color: 'var(--h4)' },
    { zone: 'Z5a', name: 'Super-umbral', minPct: 100, maxPct: 102, color: 'var(--h5)' },
    { zone: 'Z5b', name: 'Capacidad aeróbica', minPct: 103, maxPct: 106, color: 'var(--h6)' },
    { zone: 'Z5c', name: 'Anaeróbico', minPct: 106, maxPct: 120, color: 'var(--h7)' },
  ],
  seiler_3: [
    { zone: 'Z1', name: 'Baja intensidad (LT1)', minPct: 0, maxPct: 77, color: 'var(--h2)' },
    { zone: 'Z2', name: 'Umbral / Tempo', minPct: 77, maxPct: 87, color: 'var(--h4)' },
    { zone: 'Z3', name: 'Alta intensidad (VO2)', minPct: 87, maxPct: 100, color: 'var(--h6)' },
  ],
};

const POWER_PRESETS: Record<Exclude<PowerZoneMethod, 'custom'>, ZoneDefinition[]> = {
  coggan_6: [
    { zone: 'Z1', name: 'Recuperación activa', minPct: 0, maxPct: 56, color: 'var(--z1)' },
    { zone: 'Z2', name: 'Resistencia', minPct: 56, maxPct: 75, color: 'var(--z2)' },
    { zone: 'Z3', name: 'Tempo', minPct: 76, maxPct: 90, color: 'var(--z3)' },
    { zone: 'Z4', name: 'Umbral (FTP)', minPct: 91, maxPct: 105, color: 'var(--z4)' },
    { zone: 'Z5', name: 'VO2 máx.', minPct: 106, maxPct: 120, color: 'var(--z5)' },
    { zone: 'Z6', name: 'Anaeróbico / Neuromuscular', minPct: 121, maxPct: 200, color: 'var(--z6)' },
  ],
  seiler_3: [
    { zone: 'Z1', name: 'Baja intensidad (LT1)', minPct: 0, maxPct: 75, color: 'var(--z2)' },
    { zone: 'Z2', name: 'Umbral / Tempo', minPct: 75, maxPct: 95, color: 'var(--z4)' },
    { zone: 'Z3', name: 'Alta intensidad (VO2+)', minPct: 95, maxPct: 200, color: 'var(--z6)' },
  ],
};

export function getPresetHrZones(method: HrZoneMethod): ZoneDefinition[] {
  const source = method === 'custom' ? HR_PRESETS.karvonen : HR_PRESETS[method];
  return source.map((z) => ({ ...z }));
}

export function getPresetPowerZones(method: PowerZoneMethod): ZoneDefinition[] {
  const source = method === 'custom' ? POWER_PRESETS.coggan_6 : POWER_PRESETS[method];
  return source.map((z) => ({ ...z }));
}

export function getHrZoneMethodLabel(method: HrZoneMethod): string {
  switch (method) {
    case 'karvonen':
      return 'Karvonen (HRR)';
    case 'max_hr':
      return '% FC Máx';
    case 'friel_lthr':
      return 'Joe Friel (LTHR)';
    case 'seiler_3':
      return 'Polarizado (Seiler 3Z)';
    case 'custom':
      return 'Manual';
  }
}

export function getPowerZoneMethodLabel(method: PowerZoneMethod): string {
  switch (method) {
    case 'coggan_6':
      return 'Coggan (6Z)';
    case 'seiler_3':
      return 'Polarizado (Seiler 3Z)';
    case 'custom':
      return 'Manual';
  }
}

export function getEffectiveHrZones(settings: AthleteSettings): ZoneDefinition[] {
  if (settings.hrZoneMethod === 'custom' && settings.hrZones && settings.hrZones.length > 0) {
    return settings.hrZones;
  }
  return getPresetHrZones(settings.hrZoneMethod);
}

export function getEffectivePowerZones(settings: AthleteSettings): ZoneDefinition[] {
  if (settings.powerZoneMethod === 'custom' && settings.powerZones && settings.powerZones.length > 0) {
    return settings.powerZones;
  }
  return getPresetPowerZones(settings.powerZoneMethod);
}

export function computeHrBoundaryBpm(pct: number, settings: AthleteSettings): number {
  const safeMax = Math.max(110, settings.maxHrBpm);
  const safeRest = Math.min(safeMax - 20, Math.max(30, settings.restingHrBpm));
  const safeLthr =
    typeof settings.lthrBpm === 'number' && Number.isFinite(settings.lthrBpm)
      ? clamp(settings.lthrBpm, 90, safeMax)
      : Math.round(safeMax * 0.88);

  const basis =
    settings.hrZoneMethod === 'custom'
      ? settings.hrCustomBasis ?? 'max_hr'
      : settings.hrZoneMethod;

  if (basis === 'karvonen') {
    return Math.round(safeRest + (safeMax - safeRest) * (pct / 100));
  }
  if (basis === 'friel_lthr') {
    return Math.round(safeLthr * (pct / 100));
  }
  return Math.round(safeMax * (pct / 100));
}

export function computePowerBoundaryWatts(pct: number, ftpWatts: number): number {
  const safeFtp = Math.max(50, ftpWatts);
  return Math.round(safeFtp * (pct / 100));
}

export function formatHrZoneRange(
  zoneDef: ZoneDefinition,
  index: number,
  total: number,
  settings: AthleteSettings,
): string {
  const lowBpm = computeHrBoundaryBpm(zoneDef.minPct, settings);
  const highBpm = computeHrBoundaryBpm(zoneDef.maxPct, settings);
  if (index === 0) return `< ${highBpm} ppm`;
  if (index === total - 1) return `≥ ${lowBpm} ppm`;
  return `${lowBpm}–${highBpm} ppm`;
}

export function formatPowerZoneRange(
  zoneDef: ZoneDefinition,
  index: number,
  total: number,
  ftpWatts: number,
): string {
  const lowW = computePowerBoundaryWatts(zoneDef.minPct, ftpWatts);
  const highW = computePowerBoundaryWatts(zoneDef.maxPct, ftpWatts);
  if (index === 0) return `< ${highW} W`;
  if (index === total - 1) return `≥ ${lowW} W`;
  return `${lowW}–${highW} W`;
}

/**
 * Power zone distribution in Spanish using the athlete's configured power zone model.
 */
export function computePowerZones(
  points: TrackPoint[],
  settingsOrFtp: AthleteSettings | number,
): ZoneBucket[] {
  const settings: AthleteSettings =
    typeof settingsOrFtp === 'number'
      ? {
          ftpWatts: settingsOrFtp,
          maxHrBpm: 188,
          restingHrBpm: 52,
          weightKg: 70,
          hasPowerMeter: true,
          hrZoneMethod: 'karvonen',
          powerZoneMethod: 'coggan_6',
        }
      : settingsOrFtp;

  const safeFtp = Math.max(50, settings.ftpWatts);
  const defs = getEffectivePowerZones(settings);
  const thresholdsW = defs.slice(0, -1).map((d, i) => {
    const nextMin = defs[i + 1]?.minPct ?? d.maxPct;
    return computePowerBoundaryWatts(Math.max(d.maxPct, nextMin), safeFtp);
  });

  const seconds = new Array<number>(defs.length).fill(0);
  let totalSec = 0;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const dt = getDtSeconds(points, i);
    if (dt <= 0 || dt > 30 || typeof p.powerW !== 'number' || !Number.isFinite(p.powerW)) {
      continue;
    }
    let idx = thresholdsW.findIndex((limitW) => p.powerW! < limitW);
    if (idx === -1) idx = defs.length - 1;
    seconds[idx] += dt;
    totalSec += dt;
  }

  return defs.map((d, i) => {
    const sec = Math.round(seconds[i]);
    const pct = totalSec > 0 ? Number(((seconds[i] / totalSec) * 100).toFixed(1)) : 0;
    return {
      zone: d.zone,
      name: d.name,
      rangeLabel: formatPowerZoneRange(d, i, defs.length, safeFtp),
      seconds: sec,
      pct,
      color: d.color,
    };
  });
}

/**
 * Heart rate zone distribution in Spanish using the athlete's configured HR zone model.
 */
export function computeHrZones(
  points: TrackPoint[],
  settingsOrMaxHr: AthleteSettings | number,
): ZoneBucket[] {
  const settings: AthleteSettings =
    typeof settingsOrMaxHr === 'number'
      ? {
          ftpWatts: 250,
          maxHrBpm: Math.max(120, settingsOrMaxHr),
          restingHrBpm: 52,
          weightKg: 70,
          hasPowerMeter: true,
          hrZoneMethod: 'max_hr',
          powerZoneMethod: 'coggan_6',
        }
      : settingsOrMaxHr;

  const defs = getEffectiveHrZones(settings);
  const thresholdsBpm = defs.slice(0, -1).map((d, i) => {
    const nextMin = defs[i + 1]?.minPct ?? d.maxPct;
    return computeHrBoundaryBpm(Math.max(d.maxPct, nextMin), settings);
  });

  const seconds = new Array<number>(defs.length).fill(0);
  let totalSec = 0;

  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    const dt = getDtSeconds(points, i);
    if (
      dt <= 0 ||
      dt > 30 ||
      typeof p.heartRateBpm !== 'number' ||
      !Number.isFinite(p.heartRateBpm) ||
      p.heartRateBpm <= 0
    ) {
      continue;
    }
    let idx = thresholdsBpm.findIndex((limitBpm) => p.heartRateBpm! < limitBpm);
    if (idx === -1) idx = defs.length - 1;
    seconds[idx] += dt;
    totalSec += dt;
  }

  return defs.map((d, i) => {
    const sec = Math.round(seconds[i]);
    const pct = totalSec > 0 ? Number(((seconds[i] / totalSec) * 100).toFixed(1)) : 0;
    return {
      zone: d.zone,
      name: d.name,
      rangeLabel: formatHrZoneRange(d, i, defs.length, settings),
      seconds: sec,
      pct,
      color: d.color,
    };
  });
}

/**
 * Computes best mean maximal power efforts (5 s, 30 s, 1 min, 5 min, 20 min, 60 min) in watts and W/kg.
 */
export function computePeakEfforts(points: TrackPoint[], weightKg: number): PeakEffort[] {
  const targets = [
    { label: '5 s', durationSec: 5 },
    { label: '30 s', durationSec: 30 },
    { label: '1 min', durationSec: 60 },
    { label: '5 min', durationSec: 300 },
    { label: '20 min', durationSec: 1200 },
    { label: '60 min', durationSec: 3600 },
  ];

  const watts1Hz = build1HzSeries(points, (p) => p.powerW);
  const safeWeight = Math.max(30, weightKg);

  return targets.map(({ label, durationSec }) => {
    if (watts1Hz.length < durationSec) {
      return { label, durationSec };
    }

    let windowSum = 0;
    let maxAvg = 0;
    for (let i = 0; i < watts1Hz.length; i++) {
      windowSum += watts1Hz[i];
      if (i >= durationSec) {
        windowSum -= watts1Hz[i - durationSec];
      }
      if (i >= durationSec - 1) {
        const avg = windowSum / durationSec;
        if (avg > maxAvg) maxAvg = avg;
      }
    }

    const watts = Math.round(maxAvg);
    const wPerKg = Number((maxAvg / safeWeight).toFixed(2));
    return { label, durationSec, watts, wPerKg };
  });
}

function getMondayStart(date: Date): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = d.getDay(); // 0 = Sun, 1 = Mon ...
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Aggregates ride distance, elevation gain, TSS, and count across the last 8 weeks.
 */
export function computeWeeklyVolume(
  rides: Ride[],
): Array<{ weekLabel: string; distanceKm: number; elevationGainM: number; tss: number; ridesCount: number }> {
  const now = new Date();
  const currentMonday = getMondayStart(now);
  const weeks: Array<{
    startMs: number;
    endMs: number;
    weekLabel: string;
    distanceKm: number;
    elevationGainM: number;
    tss: number;
    ridesCount: number;
  }> = [];

  for (let w = 7; w >= 0; w--) {
    const start = new Date(currentMonday);
    start.setDate(currentMonday.getDate() - w * 7);
    const end = new Date(start);
    end.setDate(start.getDate() + 7);

    const weekLabel = start.toLocaleDateString('es-ES', {
      day: 'numeric',
      month: 'short',
    });

    weeks.push({
      startMs: start.getTime(),
      endMs: end.getTime(),
      weekLabel,
      distanceKm: 0,
      elevationGainM: 0,
      tss: 0,
      ridesCount: 0,
    });
  }

  for (const ride of rides) {
    const rideTime = new Date(ride.dateIso).getTime();
    if (!Number.isFinite(rideTime)) continue;
    const bucket = weeks.find((w) => rideTime >= w.startMs && rideTime < w.endMs);
    if (!bucket) continue;

    bucket.distanceKm = Number((bucket.distanceKm + ride.summary.distanceKm).toFixed(1));
    bucket.elevationGainM += Math.round(ride.summary.elevationGainM);
    bucket.tss += Math.round(ride.summary.tss ?? 0);
    bucket.ridesCount += 1;
  }

  return weeks.map(({ weekLabel, distanceKm, elevationGainM, tss, ridesCount }) => ({
    weekLabel,
    distanceKm,
    elevationGainM,
    tss,
    ridesCount,
  }));
}

/**
 * Computes a 42-day Banister Performance Management Chart (CTL / ATL / TSB) ending today.
 */
export function computeFitnessTrend(
  rides: Ride[],
): Array<{ dateIso: string; label: string; ctl: number; atl: number; tsb: number }> {
  const tssByDay = new Map<string, number>();
  for (const ride of rides) {
    const parsed = new Date(ride.dateIso);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = formatDayKey(parsed);
    tssByDay.set(key, (tssByDay.get(key) ?? 0) + (ride.summary.tss ?? 0));
  }

  const today = new Date();
  const endDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

  // Warm up 42 days prior to the visible 42-day window if older rides exist
  const totalDays = 84;
  let ctl = 0;
  let atl = 0;
  const result: Array<{ dateIso: string; label: string; ctl: number; atl: number; tsb: number }> = [];

  for (let offset = totalDays - 1; offset >= 0; offset--) {
    const day = new Date(endDay);
    day.setDate(endDay.getDate() - offset);
    const key = formatDayKey(day);
    const dayTss = tssByDay.get(key) ?? 0;

    ctl = ctl + (dayTss - ctl) / 42;
    atl = atl + (dayTss - atl) / 7;
    const tsb = ctl - atl;

    if (offset < 42) {
      result.push({
        dateIso: key,
        label: day.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' }),
        ctl: Number(ctl.toFixed(1)),
        atl: Number(atl.toFixed(1)),
        tsb: Number(tsb.toFixed(1)),
      });
    }
  }

  return result;
}

/**
 * Downsamples a track point array smoothly to at most maxPoints while preserving
 * the start and end points.
 */
export function downsampleTrackPoints(
  points: TrackPoint[],
  maxPoints = 2000,
): TrackPoint[] {
  if (points.length <= maxPoints || maxPoints < 2) {
    return points;
  }
  const sampled: TrackPoint[] = [points[0]];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 1; i < maxPoints - 1; i++) {
    const idx = Math.round(i * step);
    sampled.push(points[idx]);
  }
  sampled.push(points[points.length - 1]);
  return sampled;
}

