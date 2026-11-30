import type {
  AthleteSettings,
  Ride,
  TrackPoint,
  ZoneBucket,
} from '../types/ride';
import {
  computeElevationGain,
  computeHrZones,
  computePowerZones,
  populatePointGrades,
} from './analytics';

export type StageCategoryId =
  | 'mountain'
  | 'hilly'
  | 'endurance'
  | 'tempo-flat'
  | 'indoor';

export interface StageClassification {
  id: StageCategoryId;
  label: string;
  subtitle: string;
  accent: 'ochre' | 'cobalt' | 'pine' | 'slate';
}

export type ClimbCategory = 'HC' | 'Cat 1' | 'Cat 2' | 'Cat 3' | 'Cat 4' | 'Cota';

export interface ClimbProfilePoint {
  pointIndex: number;
  distanceKm: number;
  elevationM: number;
  gradePct: number;
}

export interface DetectedClimb {
  id: string;
  label: string;
  category: ClimbCategory;
  score: number;
  startIndex: number;
  endIndex: number;
  startKm: number;
  endKm: number;
  distanceKm: number;
  elevationGainM: number;
  startElevationM: number;
  summitElevationM: number;
  avgGradePct: number;
  maxGradePct: number;
  durationSec: number;
  vamMh: number;
  avgPowerW?: number;
  avgWPerKg?: number;
  avgHrBpm?: number;
  profile: ClimbProfilePoint[];
}

export interface TerrainSegmentStats {
  key: 'climb' | 'flat' | 'descent';
  label: string;
  timeSec: number;
  timePct: number;
  distanceKm: number;
  distancePct: number;
  avgSpeedKmh: number;
  avgGradePct: number;
  avgPowerW?: number;
  avgHrBpm?: number;
}

export interface TerrainBreakdown {
  climb: TerrainSegmentStats;
  flat: TerrainSegmentStats;
  descent: TerrainSegmentStats;
  totalActiveTimeSec: number;
  totalDistanceKm: number;
  hasElevationData: boolean;
  climbingVamMh?: number;
  maxGradePct: number;
  elevationLossM: number;
  minElevationM?: number;
  maxElevationM?: number;
  maxSpeedKmAt?: number;
}

export interface DecouplingStats {
  mode: 'power_hr' | 'speed_hr';
  metricLabel: string;
  decouplingPct: number;
  firstHalfRatio: number;
  secondHalfRatio: number;
  status: 'Estable' | 'Deriva moderada' | 'Deriva alta';
}

export interface SustainedEffort {
  label: string;
  durationSec: number;
  mode: 'power' | 'speed' | 'hr';
  avgPowerW?: number;
  wPerKg?: number;
  avgSpeedKmh?: number;
  avgHrBpm?: number;
  startKm?: number;
  endKm?: number;
}

export interface RideInsights {
  stage: StageClassification;
  zoneMode: 'power' | 'hr' | 'none';
  zones: ZoneBucket[];
  dominantZone?: ZoneBucket;
  activeTimePct: number;
  elevationPer10Km: number;
  workKj?: number;
  climbs: DetectedClimb[];
  terrain: TerrainBreakdown;
  decoupling?: DecouplingStats;
  best5Min?: SustainedEffort;
  best20Min?: SustainedEffort;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function getDt(points: TrackPoint[], index: number): number {
  if (index <= 0) return 0;
  const dt = points[index].timeSec - points[index - 1].timeSec;
  if (!Number.isFinite(dt) || dt <= 0 || dt > 30) return 0;
  return dt;
}

/**
 * Returns the standardized Swiss thermal token color for a road gradient percentage.
 */
export function getGradeColor(gradePct: number): string {
  if (gradePct < 3) return 'var(--g1)';
  if (gradePct < 6) return 'var(--g2)';
  if (gradePct < 9) return 'var(--g3)';
  if (gradePct < 12) return 'var(--g4)';
  return 'var(--g5)';
}

/**
 * Formats numbers in crisp Spanish locale (comma decimal, dot thousand grouping).
 */
export function formatEs(value: number, decimals = 0): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (decimals > 0) {
    const fixed = abs.toFixed(decimals);
    const [intPart, decPart] = fixed.split('.');
    const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return `${sign}${grouped},${decPart}`;
  }
  const rounded = Math.round(abs);
  const grouped = String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return rounded === 0 ? '0' : `${sign}${grouped}`;
}

/**
 * Formats seconds as H:MM:SS or M:SS.
 */
export function formatDurationClock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Formats seconds as compact editorial duration (e.g. "1h 40m" or "23:20").
 */
export function formatDurationShort(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

function buildSmoothedElevations(points: TrackPoint[]): Array<number | undefined> {
  const validIndices: number[] = [];
  const validValues: number[] = [];

  points.forEach((p, idx) => {
    if (typeof p.elevationM === 'number' && Number.isFinite(p.elevationM)) {
      validIndices.push(idx);
      validValues.push(p.elevationM);
    }
  });

  if (validValues.length === 0) {
    return new Array<number | undefined>(points.length).fill(undefined);
  }

  // 5-point triangular smoothing [1, 2, 3, 2, 1] to filter barometric ripples
  const smoothedValid = validValues.map((_, k) => {
    const weights = [1, 2, 3, 2, 1];
    let sum = 0;
    let wSum = 0;
    for (let offset = -2; offset <= 2; offset++) {
      const idx = k + offset;
      if (idx >= 0 && idx < validValues.length) {
        const w = weights[offset + 2];
        sum += validValues[idx] * w;
        wSum += w;
      }
    }
    return sum / wSum;
  });

  const out = new Array<number | undefined>(points.length).fill(undefined);
  validIndices.forEach((origIdx, k) => {
    out[origIdx] = smoothedValid[k];
  });

  // Fill small missing gaps linearly so climb indices stay continuous
  let lastValid = -1;
  for (let i = 0; i < out.length; i++) {
    if (out[i] !== undefined) {
      if (lastValid >= 0 && i - lastValid > 1) {
        const startVal = out[lastValid]!;
        const endVal = out[i]!;
        const span = i - lastValid;
        for (let j = lastValid + 1; j < i; j++) {
          out[j] = startVal + ((endVal - startVal) * (j - lastValid)) / span;
        }
      }
      lastValid = i;
    }
  }

  return out;
}

function computeElevationLoss(points: TrackPoint[], thresholdM = 1.5): number {
  const validEle: number[] = [];
  for (const p of points) {
    if (typeof p.elevationM === 'number' && Number.isFinite(p.elevationM)) {
      validEle.push(p.elevationM);
    }
  }
  if (validEle.length < 2) return 0;

  let loss = 0;
  let ref = validEle[0];
  for (let i = 1; i < validEle.length; i++) {
    const ele = validEle[i];
    if (ref - ele >= thresholdM) {
      loss += ref - ele;
      ref = ele;
    } else if (ele - ref >= thresholdM) {
      ref = ele;
    }
  }
  return Math.round(loss);
}

function computeWindowMaxGrade(
  points: TrackPoint[],
  smoothedEle: Array<number | undefined>,
  fromIdx: number,
  toIdx: number,
): number {
  let maxGrade = 0;
  for (let i = fromIdx; i <= toIdx; i++) {
    const eStart = smoothedEle[i];
    if (eStart === undefined) continue;
    let j = i + 1;
    while (j <= toIdx && points[j].distanceM - points[i].distanceM < 150) {
      j++;
    }
    if (j > toIdx) break;
    const eEnd = smoothedEle[j];
    const dDist = points[j].distanceM - points[i].distanceM;
    if (eEnd !== undefined && dDist >= 90) {
      const grade = ((eEnd - eStart) / dDist) * 100;
      if (Number.isFinite(grade) && grade > maxGrade) {
        maxGrade = grade;
      }
    }
  }
  return Number(clamp(maxGrade, 0, 28).toFixed(1));
}

function classifyClimbCategory(score: number): ClimbCategory {
  if (score >= 7500) return 'HC';
  if (score >= 4000) return 'Cat 1';
  if (score >= 2000) return 'Cat 2';
  if (score >= 1000) return 'Cat 3';
  if (score >= 300) return 'Cat 4';
  return 'Cota';
}

/**
 * Classifies a cycling ride by terrain density, speed, and duration.
 */
export function classifyStage(
  ride: Ride,
  maxElevationM?: number,
  elevationPer10Km?: number,
): StageClassification {
  const hasGps = ride.points.some(
    (p) =>
      typeof p.lat === 'number' &&
      Number.isFinite(p.lat) &&
      typeof p.lon === 'number' &&
      Number.isFinite(p.lon),
  );

  if (!hasGps) {
    return {
      id: 'indoor',
      label: 'Rodillo',
      subtitle: 'Sesión indoor sin señal GPS',
      accent: 'slate',
    };
  }

  const distKm = Math.max(0.1, ride.summary.distanceKm);
  const gainM = ride.summary.elevationGainM;
  const mPerKm = gainM / distKm;
  const ele10 = elevationPer10Km ?? mPerKm * 10;

  if (
    mPerKm >= 22 ||
    (gainM >= 900 && mPerKm >= 11) ||
    ((maxElevationM ?? 0) >= 2900 && mPerKm >= 16)
  ) {
    return {
      id: 'mountain',
      label: 'Alta Montaña',
      subtitle: `${Math.round(ele10)} m / 10 km`,
      accent: 'ochre',
    };
  }

  if (mPerKm >= 7.5 || gainM >= 350) {
    return {
      id: 'hilly',
      label: 'Etapa Ondulada',
      subtitle: `${Math.round(ele10)} m / 10 km`,
      accent: 'ochre',
    };
  }

  if (ride.summary.avgSpeedKmh >= 30 && mPerKm < 8) {
    return {
      id: 'tempo-flat',
      label: 'Llano Rápido',
      subtitle: `${ride.summary.avgSpeedKmh.toFixed(1)} km/h medios`,
      accent: 'cobalt',
    };
  }

  if (distKm >= 40 || ride.summary.movingTimeSec >= 4500) {
    return {
      id: 'endurance',
      label: 'Fondo Aeróbico',
      subtitle: `${distKm.toFixed(1)} km · ${formatDurationShort(ride.summary.movingTimeSec)}`,
      accent: 'pine',
    };
  }

  if (mPerKm >= 4) {
    return {
      id: 'hilly',
      label: 'Etapa Ondulada',
      subtitle: `${Math.round(ele10)} m / 10 km`,
      accent: 'ochre',
    };
  }

  if (ride.summary.avgSpeedKmh >= 26) {
    return {
      id: 'tempo-flat',
      label: 'Llano Rápido',
      subtitle: `${ride.summary.avgSpeedKmh.toFixed(1)} km/h medios`,
      accent: 'cobalt',
    };
  }

  return {
    id: 'endurance',
    label: 'Fondo Aeróbico',
    subtitle: `${distKm.toFixed(1)} km`,
    accent: 'pine',
  };
}

interface RawRange {
  startIdx: number;
  endIdx: number;
}

/**
 * Deterministically detects and categorizes real climbs from GPS/barometric elevation points.
 */
export function detectClimbs(
  rawPoints: TrackPoint[],
  settings: AthleteSettings,
): DetectedClimb[] {
  if (rawPoints.length < 10) return [];

  const points = populatePointGrades(rawPoints);
  const smoothedEle = buildSmoothedElevations(points);
  const validCount = smoothedEle.filter((e) => e !== undefined).length;
  if (validCount < 10) return [];

  const firstValidIdx = smoothedEle.findIndex((e) => e !== undefined);
  if (firstValidIdx === -1) return [];

  // 1. Valley-to-peak segmentation with adaptive hysteresis
  const rawRanges: RawRange[] = [];
  let inClimb = false;
  let valleyIdx = firstValidIdx;
  let valleyEle = smoothedEle[firstValidIdx]!;
  let peakIdx = firstValidIdx;
  let peakEle = valleyEle;

  for (let i = firstValidIdx + 1; i < points.length; i++) {
    const ele = smoothedEle[i];
    if (ele === undefined) continue;

    if (!inClimb) {
      if (ele < valleyEle) {
        valleyIdx = i;
        valleyEle = ele;
      } else if (ele - valleyEle >= 8) {
        inClimb = true;
        peakIdx = i;
        peakEle = ele;
      }
    } else {
      if (ele >= peakEle) {
        peakIdx = i;
        peakEle = ele;
      } else {
        const drop = peakEle - ele;
        const gainSoFar = peakEle - valleyEle;
        const distSincePeak = points[i].distanceM - points[peakIdx].distanceM;
        const dropThreshold = gainSoFar < 50 ? 12 : 20;

        if (drop >= dropThreshold || (distSincePeak >= 600 && drop >= 6)) {
          rawRanges.push({ startIdx: valleyIdx, endIdx: peakIdx });
          inClimb = false;
          valleyIdx = i;
          valleyEle = ele;
          peakIdx = i;
          peakEle = ele;
        }
      }
    }
  }

  if (inClimb && peakIdx > valleyIdx) {
    rawRanges.push({ startIdx: valleyIdx, endIdx: peakIdx });
  }

  if (rawRanges.length === 0) return [];

  // 2. Trim flat approach and flat summit plateau so true climb slope is accurate
  const trimmedRanges: RawRange[] = rawRanges
    .map(({ startIdx, endIdx }) => {
      let s = startIdx;
      let e = endIdx;

      // Snap endIdx to true local max raw elevation within ±3 samples around peak
      let bestPeak = e;
      let bestRawEle = points[e].elevationM ?? smoothedEle[e] ?? -Infinity;
      for (let k = Math.max(s + 1, e - 3); k <= Math.min(points.length - 1, e + 3); k++) {
        const cand = points[k].elevationM ?? smoothedEle[k];
        if (cand !== undefined && cand > bestRawEle) {
          bestRawEle = cand;
          bestPeak = k;
        }
      }
      e = bestPeak;

      // Trim flat lead-in (< 2.0% over ~150m chunks while retaining >= 82% of gain)
      const totalCandidateGain = (smoothedEle[e] ?? 0) - (smoothedEle[s] ?? 0);
      while (s < e - 2) {
        let lookAhead = s + 1;
        while (lookAhead < e && points[lookAhead].distanceM - points[s].distanceM < 140) {
          lookAhead++;
        }
        const dDist = points[lookAhead].distanceM - points[s].distanceM;
        const eStart = smoothedEle[s];
        const eNext = smoothedEle[lookAhead];
        if (eStart === undefined || eNext === undefined || dDist <= 0) break;

        const localGrade = ((eNext - eStart) / dDist) * 100;
        const remainingGain = (smoothedEle[e] ?? eStart) - eNext;
        if (localGrade < 2.0 && remainingGain >= Math.max(15, totalCandidateGain * 0.82)) {
          s = lookAhead;
        } else {
          break;
        }
      }

      // Trim trailing flat plateau (< 0.8% over final ~100m)
      while (e > s + 2) {
        let lookBack = e - 1;
        while (lookBack > s && points[e].distanceM - points[lookBack].distanceM < 100) {
          lookBack--;
        }
        const dDist = points[e].distanceM - points[lookBack].distanceM;
        const ePrev = smoothedEle[lookBack];
        const eEnd = smoothedEle[e];
        if (ePrev === undefined || eEnd === undefined || dDist <= 0) break;

        const tailGrade = ((eEnd - ePrev) / dDist) * 100;
        if (tailGrade < 0.8 && eEnd - ePrev < 3) {
          e = lookBack;
        } else {
          break;
        }
      }

      return { startIdx: s, endIdx: e };
    })
    .filter((r) => r.endIdx > r.startIdx + 1);

  // 3. Merge adjacent climb segments separated by brief flat/dip (<400m, <20m drop)
  const mergedRanges: RawRange[] = [];
  for (const range of trimmedRanges) {
    const prev = mergedRanges[mergedRanges.length - 1];
    if (!prev) {
      mergedRanges.push({ ...range });
      continue;
    }
    const gapDist = points[range.startIdx].distanceM - points[prev.endIdx].distanceM;
    const prevEle = smoothedEle[prev.endIdx] ?? 0;
    const nextStartEle = smoothedEle[range.startIdx] ?? 0;
    const dip = Math.max(0, prevEle - nextStartEle);
    const combinedDist = points[range.endIdx].distanceM - points[prev.startIdx].distanceM;
    const combinedGain = (smoothedEle[range.endIdx] ?? 0) - (smoothedEle[prev.startIdx] ?? 0);
    const combinedGrade = combinedDist > 0 ? (combinedGain / combinedDist) * 100 : 0;

    if (gapDist < 400 && dip < 20 && combinedGrade >= 2.5) {
      prev.endIdx = range.endIdx;
    } else {
      mergedRanges.push({ ...range });
    }
  }

  const buildClimbCandidate = (range: RawRange): Omit<DetectedClimb, 'id' | 'label'> | null => {
    const { startIdx, endIdx } = range;
    const distM = points[endIdx].distanceM - points[startIdx].distanceM;
    if (distM < 250) return null;

    const startEle = points[startIdx].elevationM ?? smoothedEle[startIdx];
    const summitEle = points[endIdx].elevationM ?? smoothedEle[endIdx];
    if (startEle === undefined || summitEle === undefined) return null;

    const netGain = summitEle - startEle;
    if (netGain < 12) return null;

    const slice = points.slice(startIdx, endIdx + 1);
    const hysteresisGain = computeElevationGain(slice, 1.2);
    const elevationGainM = Math.max(Math.round(netGain), hysteresisGain);
    const avgGradePct = Number(((netGain / distM) * 100).toFixed(1));
    if (avgGradePct < 1.2) return null;

    const rawMaxGrade = computeWindowMaxGrade(points, smoothedEle, startIdx, endIdx);
    const maxGradePct = Number(Math.max(avgGradePct, rawMaxGrade).toFixed(1));

    let activeSec = 0;
    let pSum = 0;
    let pTime = 0;
    let hrSum = 0;
    let hrTime = 0;

    for (let i = startIdx + 1; i <= endIdx; i++) {
      const dt = getDt(points, i);
      if (dt <= 0) continue;
      activeSec += dt;
      if (
        settings.hasPowerMeter &&
        typeof points[i].powerW === 'number' &&
        Number.isFinite(points[i].powerW)
      ) {
        pSum += points[i].powerW! * dt;
        pTime += dt;
      }
      if (
        typeof points[i].heartRateBpm === 'number' &&
        Number.isFinite(points[i].heartRateBpm) &&
        points[i].heartRateBpm! > 0
      ) {
        hrSum += points[i].heartRateBpm! * dt;
        hrTime += dt;
      }
    }

    const durationSec = Math.max(
      1,
      Math.round(activeSec || points[endIdx].timeSec - points[startIdx].timeSec),
    );
    const vamMh = Math.round((elevationGainM / durationSec) * 3600);
    const score = Math.round(elevationGainM * avgGradePct);
    const category = classifyClimbCategory(score);

    const avgPowerW =
      settings.hasPowerMeter && pTime > 0 ? Math.round(pSum / pTime) : undefined;
    const avgWPerKg =
      avgPowerW !== undefined
        ? Number((avgPowerW / Math.max(30, settings.weightKg)).toFixed(2))
        : undefined;
    const avgHrBpm = hrTime > 0 ? Math.round(hrSum / hrTime) : undefined;

    // Resample up to 64 profile points with local smoothed grade
    const totalPts = endIdx - startIdx + 1;
    const maxProfilePts = 64;
    const sampledIdx: number[] = [];
    if (totalPts <= maxProfilePts) {
      for (let i = startIdx; i <= endIdx; i++) sampledIdx.push(i);
    } else {
      for (let k = 0; k < maxProfilePts; k++) {
        const idx = startIdx + Math.round((k / (maxProfilePts - 1)) * (totalPts - 1));
        if (sampledIdx[sampledIdx.length - 1] !== idx) {
          sampledIdx.push(idx);
        }
      }
      if (sampledIdx[sampledIdx.length - 1] !== endIdx) {
        sampledIdx.push(endIdx);
      }
    }

    const profile: ClimbProfilePoint[] = sampledIdx.map((idx) => {
      const ele = points[idx].elevationM ?? smoothedEle[idx] ?? startEle;
      let back = idx;
      while (back > startIdx && points[idx].distanceM - points[back].distanceM < 110) {
        back--;
      }
      let fwd = idx;
      while (fwd < endIdx && points[fwd].distanceM - points[idx].distanceM < 110) {
        fwd++;
      }
      const eBack = smoothedEle[back] ?? points[back].elevationM ?? ele;
      const eFwd = smoothedEle[fwd] ?? points[fwd].elevationM ?? ele;
      const dWin = points[fwd].distanceM - points[back].distanceM;
      const grade =
        dWin >= 40
          ? clamp(((eFwd - eBack) / dWin) * 100, -15, 25)
          : avgGradePct;

      return {
        pointIndex: idx,
        distanceKm: Number(((points[idx].distanceM - points[startIdx].distanceM) / 1000).toFixed(2)),
        elevationM: Math.round(ele),
        gradePct: Number(grade.toFixed(1)),
      };
    });

    return {
      category,
      score,
      startIndex: startIdx,
      endIndex: endIdx,
      startKm: Number((points[startIdx].distanceM / 1000).toFixed(1)),
      endKm: Number((points[endIdx].distanceM / 1000).toFixed(1)),
      distanceKm: Number((distM / 1000).toFixed(2)),
      elevationGainM,
      startElevationM: Math.round(startEle),
      summitElevationM: Math.round(summitEle),
      avgGradePct,
      maxGradePct,
      durationSec,
      vamMh,
      avgPowerW,
      avgWPerKg,
      avgHrBpm,
      profile,
    };
  };

  const allCandidates = mergedRanges
    .map(buildClimbCandidate)
    .filter((c): c is Omit<DetectedClimb, 'id' | 'label'> => c !== null);

  // Primary threshold: real climbs >= 30m gain, >= 300m distance, >= 2.5% avg grade
  let selected = allCandidates.filter(
    (c) =>
      c.elevationGainM >= 30 &&
      c.distanceKm >= 0.3 &&
      c.avgGradePct >= 2.5,
  );

  // Fallback on flatter/rolling routes: highlight up to 2 notable rises
  if (selected.length === 0) {
    selected = allCandidates
      .filter((c) => c.elevationGainM >= 15 && c.distanceKm >= 0.25 && c.avgGradePct >= 1.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2);
  } else if (selected.length > 6) {
    selected = [...selected].sort((a, b) => b.score - a.score).slice(0, 6);
  }

  // Chronological order along the route
  selected.sort((a, b) => a.startIndex - b.startIndex);

  let puertoCount = 0;
  let cotaCount = 0;
  return selected.map((climb, idx) => {
    const label =
      climb.category === 'Cota'
        ? `Cota ${++cotaCount}`
        : `Puerto ${++puertoCount}`;
    return {
      ...climb,
      id: `climb-${idx + 1}-${climb.startIndex}-${climb.endIndex}`,
      label,
    };
  });
}

/**
 * Breaks down time, distance, speed, and intensity by terrain slope (climb / flat / descent).
 */
export function computeTerrainBreakdown(
  rawPoints: TrackPoint[],
  hasPowerMeter: boolean,
): TerrainBreakdown {
  const points = populatePointGrades(rawPoints);
  const smoothedEle = buildSmoothedElevations(points);

  let minElevationM: number | undefined;
  let maxElevationM: number | undefined;
  let maxSpeedKmh = -1;
  let maxSpeedKmAt: number | undefined;

  for (const p of points) {
    if (typeof p.elevationM === 'number' && Number.isFinite(p.elevationM)) {
      if (minElevationM === undefined || p.elevationM < minElevationM) minElevationM = p.elevationM;
      if (maxElevationM === undefined || p.elevationM > maxElevationM) maxElevationM = p.elevationM;
    }
    if (
      typeof p.speedKmh === 'number' &&
      Number.isFinite(p.speedKmh) &&
      p.speedKmh <= 115 &&
      p.speedKmh > maxSpeedKmh
    ) {
      maxSpeedKmh = p.speedKmh;
      maxSpeedKmAt = Number((p.distanceM / 1000).toFixed(1));
    }
  }

  const hasElevationData = minElevationM !== undefined && maxElevationM !== undefined;

  interface Acc {
    timeSec: number;
    distM: number;
    gradeWeighted: number;
    powerSum: number;
    powerTime: number;
    hrSum: number;
    hrTime: number;
    eleGainM: number;
  }

  const makeAcc = (): Acc => ({
    timeSec: 0,
    distM: 0,
    gradeWeighted: 0,
    powerSum: 0,
    powerTime: 0,
    hrSum: 0,
    hrTime: 0,
    eleGainM: 0,
  });

  const accs: Record<'climb' | 'flat' | 'descent', Acc> = {
    climb: makeAcc(),
    flat: makeAcc(),
    descent: makeAcc(),
  };

  for (let i = 1; i < points.length; i++) {
    const dt = getDt(points, i);
    if (dt <= 0) continue;

    const prev = points[i - 1];
    const curr = points[i];
    const dDist = Math.max(0, curr.distanceM - prev.distanceM);

    let grade = curr.gradePct;
    if (grade === undefined || !Number.isFinite(grade)) {
      const ePrev = smoothedEle[i - 1];
      const eCurr = smoothedEle[i];
      grade = ePrev !== undefined && eCurr !== undefined && dDist >= 5 ? ((eCurr - ePrev) / dDist) * 100 : 0;
    }
    grade = clamp(grade, -30, 35);

    const bucketKey: 'climb' | 'flat' | 'descent' =
      hasElevationData && grade >= 1.5
        ? 'climb'
        : hasElevationData && grade <= -1.5
          ? 'descent'
          : 'flat';

    const bucket = accs[bucketKey];
    bucket.timeSec += dt;
    bucket.distM += dDist;
    bucket.gradeWeighted += grade * dt;

    if (bucketKey === 'climb') {
      const ePrev = smoothedEle[i - 1];
      const eCurr = smoothedEle[i];
      if (ePrev !== undefined && eCurr !== undefined && eCurr > ePrev) {
        bucket.eleGainM += eCurr - ePrev;
      }
    } else if (bucketKey === 'descent') {
      const ePrev = smoothedEle[i - 1];
      const eCurr = smoothedEle[i];
      if (ePrev !== undefined && eCurr !== undefined && ePrev > eCurr) {
        bucket.eleGainM -= ePrev - eCurr;
      }
    }

    if (hasPowerMeter && typeof curr.powerW === 'number' && Number.isFinite(curr.powerW)) {
      bucket.powerSum += curr.powerW * dt;
      bucket.powerTime += dt;
    }

    if (typeof curr.heartRateBpm === 'number' && Number.isFinite(curr.heartRateBpm) && curr.heartRateBpm > 0) {
      bucket.hrSum += curr.heartRateBpm * dt;
      bucket.hrTime += dt;
    }
  }

  const totalActiveTimeSec = Math.round(
    accs.climb.timeSec + accs.flat.timeSec + accs.descent.timeSec,
  );
  const totalDistM = accs.climb.distM + accs.flat.distM + accs.descent.distM;

  const finalize = (
    key: 'climb' | 'flat' | 'descent',
    label: string,
  ): TerrainSegmentStats => {
    const a = accs[key];
    const timeSec = Math.round(a.timeSec);
    const distanceKm = Number((a.distM / 1000).toFixed(1));
    const avgSpeedKmh =
      a.timeSec > 0 && a.distM > 0 ? Number(((a.distM / 1000) / (a.timeSec / 3600)).toFixed(1)) : 0;
    const avgGradePct =
      (key === 'climb' || key === 'descent') && a.distM > 20 && a.eleGainM !== 0
        ? Number(clamp((a.eleGainM / a.distM) * 100, -30, 30).toFixed(1))
        : a.timeSec > 0
          ? Number((a.gradeWeighted / a.timeSec).toFixed(1))
          : 0;
    const timePct =
      totalActiveTimeSec > 0 ? Number(((a.timeSec / totalActiveTimeSec) * 100).toFixed(1)) : 0;
    const distancePct =
      totalDistM > 0 ? Number(((a.distM / totalDistM) * 100).toFixed(1)) : 0;

    return {
      key,
      label,
      timeSec,
      timePct,
      distanceKm,
      distancePct,
      avgSpeedKmh,
      avgGradePct,
      avgPowerW: hasPowerMeter && a.powerTime > 0 ? Math.round(a.powerSum / a.powerTime) : undefined,
      avgHrBpm: a.hrTime > 0 ? Math.round(a.hrSum / a.hrTime) : undefined,
    };
  };

  const climbingVamMh =
    accs.climb.timeSec >= 60 && accs.climb.eleGainM >= 15
      ? Math.round((accs.climb.eleGainM / accs.climb.timeSec) * 3600)
      : undefined;

  const maxGradePct = hasElevationData
    ? computeWindowMaxGrade(points, smoothedEle, 0, points.length - 1)
    : 0;

  return {
    climb: finalize('climb', 'Subida'),
    flat: finalize('flat', 'Llano'),
    descent: finalize('descent', 'Bajada'),
    totalActiveTimeSec,
    totalDistanceKm: Number((totalDistM / 1000).toFixed(1)),
    hasElevationData,
    climbingVamMh,
    maxGradePct,
    elevationLossM: hasElevationData ? computeElevationLoss(points) : 0,
    minElevationM: minElevationM !== undefined ? Math.round(minElevationM) : undefined,
    maxElevationM: maxElevationM !== undefined ? Math.round(maxElevationM) : undefined,
    maxSpeedKmAt,
  };
}

/**
 * Computes aerobic decoupling (Pw:Hr with power meter, or Vel:Hr without one).
 */
export function computeAerobicDecoupling(
  points: TrackPoint[],
  settings: AthleteSettings,
): DecouplingStats | undefined {
  if (points.length < 20) return undefined;

  interface Sample {
    dt: number;
    output: number;
    hr: number;
  }

  const collectSamples = (usePower: boolean): Sample[] => {
    const out: Sample[] = [];
    for (let i = 1; i < points.length; i++) {
      const dt = getDt(points, i);
      if (dt <= 0) continue;
      const p = points[i];
      const hr = p.heartRateBpm;
      if (typeof hr !== 'number' || !Number.isFinite(hr) || hr <= 60) continue;

      if (usePower) {
        if (typeof p.powerW === 'number' && Number.isFinite(p.powerW) && p.powerW >= 30) {
          out.push({ dt, output: p.powerW, hr });
        }
      } else if (typeof p.speedKmh === 'number' && Number.isFinite(p.speedKmh) && p.speedKmh >= 4) {
        out.push({ dt, output: p.speedKmh, hr });
      }
    }
    return out;
  };

  let mode: 'power_hr' | 'speed_hr' = 'power_hr';
  let samples = settings.hasPowerMeter ? collectSamples(true) : [];
  if (samples.reduce((s, x) => s + x.dt, 0) < 600) {
    mode = 'speed_hr';
    samples = collectSamples(false);
  }

  const totalDt = samples.reduce((s, x) => s + x.dt, 0);
  if (totalDt < 600) return undefined;

  const halfTarget = totalDt / 2;
  let elapsed = 0;
  let out1 = 0;
  let hr1 = 0;
  let t1 = 0;
  let out2 = 0;
  let hr2 = 0;
  let t2 = 0;

  for (const s of samples) {
    if (elapsed + s.dt <= halfTarget) {
      out1 += s.output * s.dt;
      hr1 += s.hr * s.dt;
      t1 += s.dt;
    } else if (elapsed >= halfTarget) {
      out2 += s.output * s.dt;
      hr2 += s.hr * s.dt;
      t2 += s.dt;
    } else {
      const firstPart = halfTarget - elapsed;
      const secondPart = s.dt - firstPart;
      out1 += s.output * firstPart;
      hr1 += s.hr * firstPart;
      t1 += firstPart;
      out2 += s.output * secondPart;
      hr2 += s.hr * secondPart;
      t2 += secondPart;
    }
    elapsed += s.dt;
  }

  if (t1 <= 0 || t2 <= 0 || hr1 <= 0 || hr2 <= 0) return undefined;

  const ef1 = (out1 / t1) / (hr1 / t1);
  const ef2 = (out2 / t2) / (hr2 / t2);
  if (!Number.isFinite(ef1) || !Number.isFinite(ef2) || ef1 <= 0) return undefined;

  const decouplingPct = Number((((ef1 - ef2) / ef1) * 100).toFixed(1));
  const status: DecouplingStats['status'] =
    decouplingPct <= 5
      ? 'Estable'
      : decouplingPct <= 10
        ? 'Deriva moderada'
        : 'Deriva alta';

  return {
    mode,
    metricLabel: mode === 'power_hr' ? 'Pw:Hr' : 'Vel:Hr',
    decouplingPct,
    firstHalfRatio: Number(ef1.toFixed(2)),
    secondHalfRatio: Number(ef2.toFixed(2)),
    status,
  };
}

interface OneHzSample {
  distanceM: number;
  powerW?: number;
  speedKmh?: number;
  hrBpm?: number;
}

function buildSegmented1Hz(points: TrackPoint[]): OneHzSample[][] {
  if (points.length === 0) return [];
  const segments: OneHzSample[][] = [];
  let current: OneHzSample[] = [
    {
      distanceM: points[0].distanceM,
      powerW: points[0].powerW,
      speedKmh: points[0].speedKmh,
      hrBpm: points[0].heartRateBpm,
    },
  ];

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const dt = curr.timeSec - prev.timeSec;
    if (!Number.isFinite(dt) || dt <= 0) continue;

    if (dt > 30) {
      if (current.length > 0) segments.push(current);
      current = [
        {
          distanceM: curr.distanceM,
          powerW: curr.powerW,
          speedKmh: curr.speedKmh,
          hrBpm: curr.heartRateBpm,
        },
      ];
      continue;
    }

    const steps = Math.max(1, Math.round(dt));
    for (let s = 1; s <= steps; s++) {
      const frac = s / steps;
      const interp = (a?: number, b?: number) =>
        a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b)
          ? a + (b - a) * frac
          : b;
      current.push({
        distanceM: prev.distanceM + (curr.distanceM - prev.distanceM) * frac,
        powerW: interp(prev.powerW, curr.powerW),
        speedKmh: interp(prev.speedKmh, curr.speedKmh),
        hrBpm: interp(prev.heartRateBpm, curr.heartRateBpm),
      });
    }
  }

  if (current.length > 0) segments.push(current);
  return segments;
}

/**
 * Finds the best sustained N-second window (5 min / 20 min) by power (when available) or speed/HR.
 */
export function computeBestSustainedEffort(
  points: TrackPoint[],
  durationSec: number,
  label: string,
  settings: AthleteSettings,
): SustainedEffort | undefined {
  const segments = buildSegmented1Hz(points);
  if (segments.length === 0) return undefined;

  const hasPower =
    settings.hasPowerMeter &&
    points.some((p) => typeof p.powerW === 'number' && Number.isFinite(p.powerW) && p.powerW > 0);
  const hasSpeed = points.some(
    (p) => typeof p.speedKmh === 'number' && Number.isFinite(p.speedKmh) && p.speedKmh > 0,
  );
  const hasHr = points.some(
    (p) => typeof p.heartRateBpm === 'number' && Number.isFinite(p.heartRateBpm) && p.heartRateBpm > 0,
  );

  const mode: SustainedEffort['mode'] = hasPower ? 'power' : hasSpeed ? 'speed' : 'hr';
  if (mode === 'hr' && !hasHr) return undefined;

  let bestScore = -1;
  let bestWindow:
    | {
        avgPowerW?: number;
        avgSpeedKmh?: number;
        avgHrBpm?: number;
        startKm: number;
        endKm: number;
      }
    | undefined;

  for (const seg of segments) {
    if (seg.length < durationSec) continue;

    let pSum = 0;
    let pCount = 0;
    let sSum = 0;
    let sCount = 0;
    let hSum = 0;
    let hCount = 0;

    const add = (pt: OneHzSample, sign: 1 | -1) => {
      if (pt.powerW !== undefined && Number.isFinite(pt.powerW)) {
        pSum += sign * pt.powerW;
        pCount += sign;
      }
      if (pt.speedKmh !== undefined && Number.isFinite(pt.speedKmh)) {
        sSum += sign * pt.speedKmh;
        sCount += sign;
      }
      if (pt.hrBpm !== undefined && Number.isFinite(pt.hrBpm) && pt.hrBpm > 0) {
        hSum += sign * pt.hrBpm;
        hCount += sign;
      }
    };

    for (let i = 0; i < seg.length; i++) {
      add(seg[i], 1);
      if (i >= durationSec) {
        add(seg[i - durationSec], -1);
      }
      if (i >= durationSec - 1) {
        const score =
          mode === 'power'
            ? pCount >= durationSec * 0.8
              ? pSum / pCount
              : -1
            : mode === 'speed'
              ? sCount >= durationSec * 0.8
                ? sSum / sCount
                : -1
              : hCount >= durationSec * 0.8
                ? hSum / hCount
                : -1;

        if (score > bestScore) {
          bestScore = score;
          const startSample = seg[i - durationSec + 1];
          const endSample = seg[i];
          bestWindow = {
            avgPowerW: hasPower && pCount > 0 ? Math.round(pSum / pCount) : undefined,
            avgSpeedKmh: sCount > 0 ? Number((sSum / sCount).toFixed(1)) : undefined,
            avgHrBpm: hCount > 0 ? Math.round(hSum / hCount) : undefined,
            startKm: Number((startSample.distanceM / 1000).toFixed(1)),
            endKm: Number((endSample.distanceM / 1000).toFixed(1)),
          };
        }
      }
    }
  }

  if (!bestWindow) return undefined;

  const wPerKg =
    bestWindow.avgPowerW !== undefined
      ? Number((bestWindow.avgPowerW / Math.max(30, settings.weightKg)).toFixed(2))
      : undefined;

  return {
    label,
    durationSec,
    mode,
    avgPowerW: bestWindow.avgPowerW,
    wPerKg,
    avgSpeedKmh: bestWindow.avgSpeedKmh,
    avgHrBpm: bestWindow.avgHrBpm,
    startKm: bestWindow.startKm,
    endKm: bestWindow.endKm,
  };
}

/**
 * Computes full editorial and physiological insights for the Ride dashboard.
 */
export function computeRideInsights(ride: Ride, settings: AthleteSettings): RideInsights {
  const terrain = computeTerrainBreakdown(ride.points, settings.hasPowerMeter);
  const elevationPer10Km =
    ride.summary.distanceKm > 0.2
      ? Math.round((ride.summary.elevationGainM / ride.summary.distanceKm) * 10)
      : 0;
  const stage = classifyStage(ride, terrain.maxElevationM, elevationPer10Km);

  const hasPower =
    settings.hasPowerMeter &&
    ride.points.some((p) => typeof p.powerW === 'number' && Number.isFinite(p.powerW) && p.powerW > 0);
  const hasHr = ride.points.some(
    (p) => typeof p.heartRateBpm === 'number' && Number.isFinite(p.heartRateBpm) && p.heartRateBpm > 0,
  );

  const zoneMode: RideInsights['zoneMode'] = hasPower ? 'power' : hasHr ? 'hr' : 'none';
  const zones =
    zoneMode === 'power'
      ? computePowerZones(ride.points, settings)
      : zoneMode === 'hr'
        ? computeHrZones(ride.points, settings)
        : [];

  const dominantZone =
    zones.length > 0
      ? [...zones].sort((a, b) => b.pct - a.pct).find((z) => z.pct > 0)
      : undefined;

  const activeTimePct =
    ride.summary.elapsedTimeSec > 0
      ? Math.min(100, Math.round((ride.summary.movingTimeSec / ride.summary.elapsedTimeSec) * 100))
      : 100;

  let workKj: number | undefined;
  if (settings.hasPowerMeter) {
    let joules = 0;
    for (let i = 1; i < ride.points.length; i++) {
      const dt = getDt(ride.points, i);
      const pw = ride.points[i].powerW;
      if (dt > 0 && typeof pw === 'number' && Number.isFinite(pw) && pw >= 0) {
        joules += pw * dt;
      }
    }
    if (joules > 0) {
      workKj = Math.round(joules / 1000);
    }
  }

  const climbs = detectClimbs(ride.points, settings);
  const decoupling = computeAerobicDecoupling(ride.points, settings);
  const best5Min = computeBestSustainedEffort(ride.points, 300, '5 min', settings);
  const best20Min = computeBestSustainedEffort(ride.points, 1200, '20 min', settings);

  return {
    stage,
    zoneMode,
    zones,
    dominantZone,
    activeTimePct,
    elevationPer10Km,
    workKj,
    climbs,
    terrain,
    decoupling,
    best5Min,
    best20Min,
  };
}
