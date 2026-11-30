import {
  computeHrBoundaryBpm,
  computePowerBoundaryWatts,
  formatHrZoneRange,
  formatPowerZoneRange,
  getEffectiveHrZones,
  getEffectivePowerZones,
  getHrZoneMethodLabel,
  getPowerZoneMethodLabel,
} from './analytics';
import type { AthleteSettings, HrCustomBasis } from '../types/ride';
import type {
  FlattenedWorkoutSegment,
  StructuredWorkout,
  WorkoutBlockType,
  WorkoutMetricsSummary,
  WorkoutStep,
  WorkoutTargetMetric,
  WorkoutZoneDefinition,
  WorkoutZoneDistribution,
} from '../types/workout';

export const WORKOUTS_STORAGE_KEY = 'etapa_workouts_v1';

export function createWorkoutId(prefix = 'wk'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getSafeMaxHrBpm(settings: AthleteSettings): number {
  return Math.max(110, Math.round(settings.maxHrBpm || 188));
}

function getSafeRestingHrBpm(settings: AthleteSettings): number {
  const safeMax = getSafeMaxHrBpm(settings);
  return Math.min(safeMax - 20, Math.max(30, Math.round(settings.restingHrBpm || 52)));
}

export function getSafeLthrBpm(settings: AthleteSettings): number {
  const safeMax = getSafeMaxHrBpm(settings);
  if (typeof settings.lthrBpm === 'number' && Number.isFinite(settings.lthrBpm)) {
    return Math.max(90, Math.min(safeMax, Math.round(settings.lthrBpm)));
  }
  return Math.round(safeMax * 0.88);
}

export function getActiveHrBasis(settings: AthleteSettings): HrCustomBasis {
  if (settings.hrZoneMethod === 'karvonen') return 'karvonen';
  if (settings.hrZoneMethod === 'friel_lthr') return 'friel_lthr';
  if (settings.hrZoneMethod === 'custom') return settings.hrCustomBasis ?? 'max_hr';
  return 'max_hr';
}

export function getMaxPctForMetric(
  metric: WorkoutTargetMetric,
  settings?: AthleteSettings,
): number {
  if (metric === 'power') return 220;
  if (settings && getActiveHrBasis(settings) === 'friel_lthr') return 120;
  return 102;
}

export function clampPctForMetric(
  pct: number,
  metric: WorkoutTargetMetric,
  settings?: AthleteSettings,
): number {
  const max = getMaxPctForMetric(metric, settings);
  const min = 35;
  if (!Number.isFinite(pct)) return 65;
  return Math.max(min, Math.min(max, Math.round(pct)));
}

export function getPctUnitLabel(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): string {
  if (metric === 'power') return '% FTP';
  const basis = getActiveHrBasis(settings);
  if (basis === 'karvonen') return '% HRR';
  if (basis === 'friel_lthr') return '% LTHR';
  return '% FC máx';
}

export function getMetricReferenceBadge(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): string {
  if (metric === 'power') {
    return `${getPowerZoneMethodLabel(settings.powerZoneMethod)} · FTP ${settings.ftpWatts} W`;
  }
  const methodLabel = getHrZoneMethodLabel(settings.hrZoneMethod);
  const basis = getActiveHrBasis(settings);
  if (basis === 'friel_lthr') {
    return `${methodLabel} · Umbral ${getSafeLthrBpm(settings)} ppm`;
  }
  if (basis === 'karvonen') {
    return `${methodLabel} · FC máx ${settings.maxHrBpm} / reposo ${settings.restingHrBpm} ppm`;
  }
  return `${methodLabel} · FC máx ${settings.maxHrBpm} ppm`;
}

export function getThresholdPctForMetric(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): number {
  if (metric === 'power') return 100;
  const basis = getActiveHrBasis(settings);
  if (basis === 'friel_lthr') return 100;

  const safeMax = getSafeMaxHrBpm(settings);
  const safeRest = getSafeRestingHrBpm(settings);
  const safeLthr = getSafeLthrBpm(settings);

  if (basis === 'karvonen') {
    return Math.round(((safeLthr - safeRest) / Math.max(20, safeMax - safeRest)) * 100);
  }
  return Math.round((safeLthr / safeMax) * 100);
}

/**
 * Returns the active workout zone definitions synchronized with the athlete's configured
 * power or heart-rate methodology in Options.
 */
export function getWorkoutZones(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): WorkoutZoneDefinition[] {
  const defs =
    metric === 'power'
      ? getEffectivePowerZones(settings)
      : getEffectiveHrZones(settings);
  const total = defs.length;
  const safeMax = getSafeMaxHrBpm(settings);
  const safeLthr = getSafeLthrBpm(settings);

  return defs.map((d, i) => {
    const rangeLabel =
      metric === 'power'
        ? formatPowerZoneRange(d, i, total, settings.ftpWatts)
        : formatHrZoneRange(d, i, total, settings);

    let rawMin: number;
    let rawMax: number;

    if (i === 0) {
      const floor =
        d.minPct > 0
          ? d.minPct
          : Math.max(35, d.maxPct - Math.min(18, Math.round(d.maxPct * 0.2)));
      const span = Math.max(1, d.maxPct - floor);
      rawMin = Math.round(floor + span * 0.35);
      rawMax = Math.round(floor + span * 0.7);
      if (d.maxPct > 36) {
        rawMax = Math.min(rawMax, d.maxPct - 1);
      }
      rawMin = Math.min(rawMin, rawMax);
    } else if (i < total - 1) {
      const span = Math.max(0, d.maxPct - d.minPct);
      if (span <= 3) {
        rawMin = d.minPct;
        rawMax = d.maxPct;
      } else {
        const pad = Math.max(1, Math.round(span * 0.2));
        rawMin = d.minPct + pad;
        rawMax = d.maxPct - pad;
      }
    } else if (metric === 'power') {
      rawMin = d.minPct + Math.min(8, Math.max(2, Math.round((d.maxPct - d.minPct) * 0.1)));
      rawMax = Math.min(d.maxPct, rawMin + 10);
    } else {
      const basis = getActiveHrBasis(settings);
      const maxRealisticPct =
        basis === 'friel_lthr'
          ? Math.max(d.minPct + 4, Math.min(120, Math.round((safeMax / safeLthr) * 100)))
          : Math.min(100, d.maxPct);
      const cap = Math.min(d.maxPct, maxRealisticPct);
      const span = Math.max(2, cap - d.minPct);
      rawMin = Math.min(cap, d.minPct + Math.max(1, Math.round(span * 0.2)));
      rawMax = Math.max(rawMin, Math.min(cap, d.minPct + Math.max(2, Math.round(span * 0.75))));
    }

    const defaultMinPct = clampPctForMetric(rawMin, metric, settings);
    const defaultMaxPct = Math.max(defaultMinPct, clampPctForMetric(rawMax, metric, settings));

    return {
      id: d.zone,
      name: d.name,
      color: d.color,
      minPct: d.minPct,
      maxPct: d.maxPct,
      defaultMinPct,
      defaultMaxPct,
      rangeLabel,
    };
  });
}

export function getZoneForPct(
  pct: number,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): WorkoutZoneDefinition {
  const zones = getWorkoutZones(metric, settings);
  for (let i = 0; i < zones.length; i++) {
    const upperLimit =
      i < zones.length - 1
        ? Math.max(zones[i].maxPct, zones[i + 1].minPct)
        : zones[i].maxPct;
    if (pct < upperLimit || i === zones.length - 1) {
      return zones[i];
    }
  }
  return zones[0];
}

export function pctToAbsoluteTarget(
  pct: number,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): number {
  if (metric === 'power') {
    return computePowerBoundaryWatts(pct, settings.ftpWatts);
  }
  return computeHrBoundaryBpm(pct, settings);
}

export function formatAbsoluteRange(
  minPct: number,
  maxPct: number,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): string {
  const unit = metric === 'power' ? 'W' : 'ppm';
  const low = pctToAbsoluteTarget(minPct, metric, settings);
  const high = pctToAbsoluteTarget(maxPct, metric, settings);
  if (low === high) {
    return `${low} ${unit}`;
  }
  return `${Math.min(low, high)}–${Math.max(low, high)} ${unit}`;
}

export function formatWorkoutDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  if (s === 0) {
    return `${m} min`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClockDuration(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function computeStepDurationSec(step: WorkoutStep): number {
  if (step.type === 'repeats') {
    const count = Math.max(1, Math.round(step.repeatsCount ?? 1));
    const subTotal = (step.repeatSteps ?? []).reduce(
      (sum, sub) => sum + Math.max(5, Math.round(sub.durationSec)),
      0,
    );
    return count * subTotal;
  }
  return Math.max(5, Math.round(step.durationSec));
}

export function computeWorkoutDurationSec(workout: StructuredWorkout): number {
  return workout.steps.reduce((sum, step) => sum + computeStepDurationSec(step), 0);
}

export function isRampBlockType(type: WorkoutBlockType): boolean {
  return type === 'warmup' || type === 'cooldown' || type === 'ramp';
}

function hrPctToExactBpm(
  pct: number,
  basis: HrCustomBasis,
  settings: AthleteSettings,
): number {
  const safeMax = getSafeMaxHrBpm(settings);
  const safeRest = getSafeRestingHrBpm(settings);
  const safeLthr = getSafeLthrBpm(settings);

  if (basis === 'karvonen') {
    return safeRest + (safeMax - safeRest) * (pct / 100);
  }
  if (basis === 'friel_lthr') {
    return safeLthr * (pct / 100);
  }
  return safeMax * (pct / 100);
}

function bpmToHrPct(
  bpm: number,
  basis: HrCustomBasis,
  settings: AthleteSettings,
): number {
  const safeMax = getSafeMaxHrBpm(settings);
  const safeRest = getSafeRestingHrBpm(settings);
  const safeLthr = getSafeLthrBpm(settings);

  if (basis === 'karvonen') {
    return ((bpm - safeRest) / Math.max(20, safeMax - safeRest)) * 100;
  }
  if (basis === 'friel_lthr') {
    return (bpm / safeLthr) * 100;
  }
  return (bpm / safeMax) * 100;
}

export function convertHrPctBetweenBases(
  pct: number,
  fromBasis: HrCustomBasis,
  toBasis: HrCustomBasis,
  settings: AthleteSettings,
): number {
  const maxPct = toBasis === 'friel_lthr' ? 120 : 102;
  if (fromBasis === toBasis) {
    return Math.max(35, Math.min(maxPct, Math.round(pct)));
  }
  const bpm = hrPctToExactBpm(pct, fromBasis, settings);
  const rawNext = bpmToHrPct(bpm, toBasis, settings);
  return Math.max(35, Math.min(maxPct, Math.round(rawNext)));
}

function convertStepHrBasis(
  step: WorkoutStep,
  fromBasis: HrCustomBasis,
  toBasis: HrCustomBasis,
  settings: AthleteSettings,
): WorkoutStep {
  return {
    ...step,
    targetMinPct: convertHrPctBetweenBases(step.targetMinPct, fromBasis, toBasis, settings),
    targetMaxPct: convertHrPctBetweenBases(step.targetMaxPct, fromBasis, toBasis, settings),
    repeatSteps: step.repeatSteps?.map((sub) =>
      convertStepHrBasis(sub, fromBasis, toBasis, settings),
    ),
  };
}

/**
 * Aligns an HR workout's step percentages when the athlete changes HR methodology in Options
 * (`oldBasisPct -> bpm -> newBasisPct`) so real target heart rates remain consistent.
 */
export function convertWorkoutHrBasis(
  workout: StructuredWorkout,
  settings: AthleteSettings,
): StructuredWorkout {
  if (workout.targetMetric !== 'hr') return workout;
  const sourceBasis: HrCustomBasis = workout.hrBasis ?? 'max_hr';
  const targetBasis = getActiveHrBasis(settings);

  if (sourceBasis === targetBasis) {
    return workout.hrBasis === targetBasis ? workout : { ...workout, hrBasis: targetBasis };
  }

  return {
    ...workout,
    hrBasis: targetBasis,
    steps: workout.steps.map((s) =>
      convertStepHrBasis(s, sourceBasis, targetBasis, settings),
    ),
  };
}

/**
 * Expands repeat blocks into flat chronological segments for timeline charting and metrics.
 */
export function flattenWorkoutSteps(
  steps: WorkoutStep[],
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): FlattenedWorkoutSegment[] {
  const segments: FlattenedWorkoutSegment[] = [];
  let cursorSec = 0;

  const pushAtomicStep = (
    step: WorkoutStep,
    parentStepId: string,
    repeatIndex?: number,
    totalRepeats?: number,
    subStepId?: string,
  ) => {
    const atomicType: Exclude<WorkoutBlockType, 'repeats'> =
      step.type === 'repeats' ? 'interval' : step.type;
    const durationSec = Math.max(5, Math.round(step.durationSec));
    const startPct = step.targetMinPct;
    const endPct = step.targetMaxPct;
    const avgPct = (startPct + endPct) / 2;
    const zone = getZoneForPct(avgPct, metric, settings);

    segments.push({
      key: subStepId
        ? `${parentStepId}_r${repeatIndex ?? 0}_${subStepId}`
        : parentStepId,
      stepId: parentStepId,
      subStepId,
      repeatIndex,
      totalRepeats,
      type: atomicType,
      label: step.label,
      durationSec,
      startSec: cursorSec,
      endSec: cursorSec + durationSec,
      startPct,
      endPct,
      avgPct,
      cadenceRpm: step.cadenceRpm,
      zone,
    });

    cursorSec += durationSec;
  };

  for (const step of steps) {
    if (step.type === 'repeats') {
      const count = Math.max(1, Math.round(step.repeatsCount ?? 1));
      const subSteps = step.repeatSteps ?? [];
      for (let r = 1; r <= count; r++) {
        for (const sub of subSteps) {
          pushAtomicStep(sub, step.id, r, count, sub.id);
        }
      }
    } else {
      pushAtomicStep(step, step.id);
    }
  }

  return segments;
}

/**
 * Computes total duration, estimated IF, estimated TSS / hrTSS, and zone breakdown.
 */
export function computeWorkoutMetrics(
  workout: StructuredWorkout,
  settings: AthleteSettings,
): WorkoutMetricsSummary {
  const aligned =
    workout.targetMetric === 'hr'
      ? convertWorkoutHrBasis(workout, settings)
      : workout;

  const segments = flattenWorkoutSteps(aligned.steps, aligned.targetMetric, settings);
  const zonesDef = getWorkoutZones(aligned.targetMetric, settings);
  const zoneSeconds = new Map<string, number>();
  for (const z of zonesDef) {
    zoneSeconds.set(z.id, 0);
  }

  let totalDurationSec = 0;
  let weightedLinearSum = 0;
  let weightedFourthPowerSum = 0;

  const thresholdPct = Math.max(40, getThresholdPctForMetric(aligned.targetMetric, settings));

  for (const seg of segments) {
    const dur = seg.durationSec;
    totalDurationSec += dur;
    weightedLinearSum += seg.avgPct * dur;

    const isRamp = isRampBlockType(seg.type) || seg.startPct !== seg.endPct;
    if (isRamp && dur >= 20) {
      // Sample 10 slices across the ramp so both IF and time-in-zone reflect the progression
      const slices = 10;
      const sliceDur = dur / slices;
      for (let i = 0; i < slices; i++) {
        const t = (i + 0.5) / slices;
        const pct = seg.startPct + (seg.endPct - seg.startPct) * t;
        const ratio = pct / thresholdPct;
        weightedFourthPowerSum += Math.pow(ratio, 4) * sliceDur;
        const z = getZoneForPct(pct, aligned.targetMetric, settings);
        zoneSeconds.set(z.id, (zoneSeconds.get(z.id) ?? 0) + sliceDur);
      }
    } else {
      const ratio = seg.avgPct / thresholdPct;
      weightedFourthPowerSum += Math.pow(ratio, 4) * dur;
      const z = getZoneForPct(seg.avgPct, aligned.targetMetric, settings);
      zoneSeconds.set(z.id, (zoneSeconds.get(z.id) ?? 0) + dur);
    }
  }

  const estimatedIf =
    totalDurationSec > 0
      ? Number(Math.pow(weightedFourthPowerSum / totalDurationSec, 0.25).toFixed(2))
      : 0;
  const durationHours = totalDurationSec / 3600;
  const estimatedTss = Math.round(durationHours * estimatedIf * estimatedIf * 100);
  const avgTargetPct = totalDurationSec > 0 ? Math.round(weightedLinearSum / totalDurationSec) : 0;

  const zones: WorkoutZoneDistribution[] = zonesDef.map((z) => {
    const sec = Math.round(zoneSeconds.get(z.id) ?? 0);
    const pct = totalDurationSec > 0 ? Number(((sec / totalDurationSec) * 100).toFixed(1)) : 0;
    return {
      id: z.id,
      name: z.name,
      color: z.color,
      rangeLabel: z.rangeLabel,
      seconds: sec,
      pct,
    };
  });

  return {
    totalDurationSec,
    estimatedIf,
    estimatedTss,
    avgTargetPct,
    zones,
  };
}

const POWER_TO_LTHR_ANCHORS: Array<[number, number]> = [
  [45, 70],
  [55, 78],
  [70, 85],
  [85, 92],
  [95, 97],
  [100, 100],
  [115, 105],
  [135, 112],
];

function interpolateAnchors(val: number, anchors: Array<[number, number]>): number {
  if (val <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x0, y0] = anchors[i - 1];
    const [x1, y1] = anchors[i];
    if (val <= x1) {
      return y0 + ((val - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return anchors[anchors.length - 1][1];
}

function mapPctBetweenMetrics(
  pct: number,
  from: WorkoutTargetMetric,
  to: WorkoutTargetMetric,
  settings?: AthleteSettings,
  hrBasis?: HrCustomBasis,
): number {
  if (from === to) return pct;

  const activeBasis = settings ? getActiveHrBasis(settings) : 'max_hr';
  const effectiveHrBasis = hrBasis ?? activeBasis;

  if (from === 'power' && to === 'hr') {
    const lthrPct = interpolateAnchors(pct, POWER_TO_LTHR_ANCHORS);
    if (!settings) {
      return clampPctForMetric(Math.round(lthrPct * 0.88), 'hr');
    }
    const targetPct = convertHrPctBetweenBases(lthrPct, 'friel_lthr', activeBasis, settings);
    return clampPctForMetric(targetPct, 'hr', settings);
  }

  const lthrToPowerAnchors: Array<[number, number]> = POWER_TO_LTHR_ANCHORS.map(
    ([ftpPct, lthrPct]) => [lthrPct, ftpPct],
  );
  const lthrPct = settings
    ? convertHrPctBetweenBases(pct, effectiveHrBasis, 'friel_lthr', settings)
    : pct / 0.88;
  return clampPctForMetric(
    Math.round(interpolateAnchors(lthrPct, lthrToPowerAnchors)),
    'power',
    settings,
  );
}

function convertStepMetric(
  step: WorkoutStep,
  from: WorkoutTargetMetric,
  to: WorkoutTargetMetric,
  settings: AthleteSettings,
  sourceHrBasis?: HrCustomBasis,
): WorkoutStep {
  return {
    ...step,
    targetMinPct: mapPctBetweenMetrics(step.targetMinPct, from, to, settings, sourceHrBasis),
    targetMaxPct: mapPctBetweenMetrics(step.targetMaxPct, from, to, settings, sourceHrBasis),
    repeatSteps: step.repeatSteps?.map((sub) =>
      convertStepMetric(sub, from, to, settings, sourceHrBasis),
    ),
  };
}

export function convertWorkoutMetric(
  workout: StructuredWorkout,
  nextMetric: WorkoutTargetMetric,
  settings: AthleteSettings,
): StructuredWorkout {
  if (workout.targetMetric === nextMetric) {
    return nextMetric === 'hr' ? convertWorkoutHrBasis(workout, settings) : workout;
  }
  const sourceHrBasis = workout.targetMetric === 'hr' ? workout.hrBasis ?? 'max_hr' : undefined;
  return {
    ...workout,
    targetMetric: nextMetric,
    hrBasis: nextMetric === 'hr' ? getActiveHrBasis(settings) : undefined,
    updatedAtIso: new Date().toISOString(),
    steps: workout.steps.map((s) =>
      convertStepMetric(s, workout.targetMetric, nextMetric, settings, sourceHrBasis),
    ),
  };
}

type ZoneRole = 'recovery' | 'endurance' | 'tempo' | 'threshold' | 'vo2' | 'anaerobic';

function pickZoneByRole(
  zones: WorkoutZoneDefinition[],
  role: ZoneRole,
): WorkoutZoneDefinition {
  const len = zones.length;
  if (len === 0) {
    return {
      id: 'Z1',
      name: 'Base',
      color: '#1B5E9E',
      minPct: 50,
      maxPct: 75,
      defaultMinPct: 60,
      defaultMaxPct: 68,
      rangeLabel: '',
    };
  }
  switch (role) {
    case 'recovery':
      return zones[0];
    case 'endurance':
      return len <= 3 ? zones[0] : zones[1];
    case 'tempo':
      return len <= 3 ? zones[1] : zones[Math.min(2, len - 1)];
    case 'threshold':
      if (len <= 3) return zones[Math.min(1, len - 1)];
      if (len === 4) return zones[2];
      return zones[3];
    case 'vo2':
      if (len <= 3) return zones[len - 1];
      if (len === 4) return zones[3];
      if (len >= 7) return zones[5];
      return zones[4];
    case 'anaerobic':
      return zones[len - 1];
  }
}

function getWarmupFloorPct(
  zRec: WorkoutZoneDefinition,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): number {
  return clampPctForMetric(zRec.defaultMinPct - 6, metric, settings);
}

function getCooldownFloorPct(
  zRec: WorkoutZoneDefinition,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): number {
  return clampPctForMetric(zRec.defaultMinPct - 8, metric, settings);
}

export function createQuickWorkoutStep(
  type: WorkoutBlockType,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): WorkoutStep {
  const zones = getWorkoutZones(metric, settings);
  const zRec = pickZoneByRole(zones, 'recovery');
  const zEnd = pickZoneByRole(zones, 'endurance');
  const zThr = pickZoneByRole(zones, 'threshold');
  const zVo2 = pickZoneByRole(zones, 'vo2');
  const warmupStart = getWarmupFloorPct(zRec, metric, settings);
  const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);

  switch (type) {
    case 'warmup':
      return {
        id: createWorkoutId('st'),
        type: 'warmup',
        label: 'Calentamiento',
        durationSec: 600,
        targetMinPct: warmupStart,
        targetMaxPct: zEnd.defaultMaxPct,
        cadenceRpm: 90,
      };
    case 'interval':
      return {
        id: createWorkoutId('st'),
        type: 'interval',
        label: 'Intervalo principal',
        durationSec: 300,
        targetMinPct: zThr.defaultMinPct,
        targetMaxPct: zThr.defaultMaxPct,
        cadenceRpm: 92,
      };
    case 'recovery':
      return {
        id: createWorkoutId('st'),
        type: 'recovery',
        label: `Recuperación ${zRec.id}`,
        durationSec: 180,
        targetMinPct: zRec.defaultMinPct,
        targetMaxPct: zRec.defaultMinPct,
        cadenceRpm: 85,
      };
    case 'ramp':
      return {
        id: createWorkoutId('st'),
        type: 'ramp',
        label: 'Rampa progresiva',
        durationSec: 360,
        targetMinPct: zEnd.defaultMinPct,
        targetMaxPct: zThr.defaultMaxPct,
        cadenceRpm: 92,
      };
    case 'cooldown':
      return {
        id: createWorkoutId('st'),
        type: 'cooldown',
        label: 'Enfriamiento',
        durationSec: 600,
        targetMinPct: zEnd.defaultMinPct,
        targetMaxPct: cooldownEnd,
        cadenceRpm: 84,
      };
    case 'repeats':
      return {
        id: createWorkoutId('st'),
        type: 'repeats',
        label: 'Serie repetida 4×',
        durationSec: 0,
        targetMinPct: zVo2.defaultMinPct,
        targetMaxPct: zVo2.defaultMaxPct,
        repeatsCount: 4,
        repeatSteps: [
          {
            id: createWorkoutId('sub'),
            type: 'interval',
            label: 'Esfuerzo',
            durationSec: 180,
            targetMinPct: zVo2.defaultMinPct,
            targetMaxPct: zVo2.defaultMaxPct,
            cadenceRpm: 95,
          },
          {
            id: createWorkoutId('sub'),
            type: 'recovery',
            label: 'Recuperación',
            durationSec: 180,
            targetMinPct: zRec.defaultMinPct,
            targetMaxPct: zRec.defaultMinPct,
            cadenceRpm: 85,
          },
        ],
      };
  }
}

export interface WorkoutTemplatePreset {
  templateKey: string;
  getTitle: (metric: WorkoutTargetMetric, settings: AthleteSettings) => string;
  getSubtitle: (metric: WorkoutTargetMetric, settings: AthleteSettings) => string;
  create: (metric: WorkoutTargetMetric, settings: AthleteSettings) => StructuredWorkout;
}

export const WORKOUT_TEMPLATES: WorkoutTemplatePreset[] = [
  {
    templateKey: 'base-z2-90',
    getTitle: (metric, settings) => {
      const zEnd = pickZoneByRole(getWorkoutZones(metric, settings), 'endurance');
      return `Base Aeróbica ${zEnd.id} (90 min)`;
    },
    getSubtitle: (metric, settings) => {
      const zEnd = pickZoneByRole(getWorkoutZones(metric, settings), 'endurance');
      return `90 min · ${zEnd.id} constante (${zEnd.rangeLabel})`;
    },
    create: (metric, settings) => {
      const now = new Date().toISOString();
      const zones = getWorkoutZones(metric, settings);
      const zRec = pickZoneByRole(zones, 'recovery');
      const zEnd = pickZoneByRole(zones, 'endurance');
      const unitLabel = getPctUnitLabel(metric, settings);
      const warmupStart = getWarmupFloorPct(zRec, metric, settings);
      const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);
      const steadyPct = Math.round((zEnd.defaultMinPct + zEnd.defaultMaxPct) / 2);

      return {
        id: metric === 'power' ? 'tpl_base_z2_90' : 'tpl_hr_base_z2_90',
        title: `Base Aeróbica ${zEnd.id} (90 min)`,
        description:
          metric === 'power'
            ? `Sesión continua en ${zEnd.id} (${zEnd.name}) con calentamiento progresivo.`
            : `Sesión continua en ${zEnd.id} (${unitLabel}) con calentamiento progresivo.`,
        sport: 'cycling',
        targetMetric: metric,
        hrBasis: metric === 'hr' ? getActiveHrBasis(settings) : undefined,
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: warmupStart,
            targetMaxPct: zEnd.defaultMaxPct,
            cadenceRpm: 88,
          },
          {
            id: createWorkoutId('st'),
            type: 'interval',
            label: `Rodaje continuo ${zEnd.id}`,
            durationSec: 3600,
            targetMinPct: steadyPct,
            targetMaxPct: steadyPct,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Vuelta a la calma',
            durationSec: 900,
            targetMinPct: zEnd.defaultMinPct,
            targetMaxPct: cooldownEnd,
            cadenceRpm: 85,
          },
        ],
      };
    },
  },
  {
    templateKey: 'umbral-2x20',
    getTitle: (metric, settings) => {
      const zThr = pickZoneByRole(getWorkoutZones(metric, settings), 'threshold');
      return metric === 'power'
        ? 'Umbral 2×20 min (Sweet Spot / FTP)'
        : `Umbral 2×20 min (${zThr.id} · FC)`;
    },
    getSubtitle: (metric, settings) => {
      const zThr = pickZoneByRole(getWorkoutZones(metric, settings), 'threshold');
      return `85 min · 2×20 min ${zThr.id} (${zThr.rangeLabel})`;
    },
    create: (metric, settings) => {
      const now = new Date().toISOString();
      const zones = getWorkoutZones(metric, settings);
      const zRec = pickZoneByRole(zones, 'recovery');
      const zEnd = pickZoneByRole(zones, 'endurance');
      const zThr = pickZoneByRole(zones, 'threshold');
      const unitLabel = getPctUnitLabel(metric, settings);
      const warmupStart = getWarmupFloorPct(zRec, metric, settings);
      const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);

      return {
        id: metric === 'power' ? 'tpl_umbral_2x20' : 'tpl_hr_umbral_2x20',
        title:
          metric === 'power'
            ? 'Umbral 2×20 min (Sweet Spot / FTP)'
            : `Umbral 2×20 min (${zThr.id} · FC)`,
        description:
          metric === 'power'
            ? 'Bloques largos cerca del FTP para elevar el umbral funcional y la tolerancia.'
            : `Bloques largos en ${zThr.id} (${unitLabel}) para elevar el umbral aeróbico y de lactato.`,
        sport: 'cycling',
        targetMetric: metric,
        hrBasis: metric === 'hr' ? getActiveHrBasis(settings) : undefined,
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: warmupStart,
            targetMaxPct: zEnd.defaultMaxPct,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label: 'Serie Umbral 2×20 min',
            durationSec: 0,
            targetMinPct: zThr.defaultMinPct,
            targetMaxPct: zThr.defaultMaxPct,
            repeatsCount: 2,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: metric === 'power' ? 'Bloque Umbral FTP' : `Bloque Umbral ${zThr.id}`,
                durationSec: 1200,
                targetMinPct: zThr.defaultMinPct,
                targetMaxPct: zThr.defaultMaxPct,
                cadenceRpm: 92,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: `Recuperación ${zRec.id}`,
                durationSec: 600,
                targetMinPct: zRec.defaultMinPct,
                targetMaxPct: zRec.defaultMinPct,
                cadenceRpm: 85,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Enfriamiento suave',
            durationSec: 600,
            targetMinPct: zEnd.defaultMinPct,
            targetMaxPct: cooldownEnd,
            cadenceRpm: 82,
          },
        ],
      };
    },
  },
  {
    templateKey: 'vo2max-5x4',
    getTitle: (metric, settings) => {
      const zVo2 = pickZoneByRole(getWorkoutZones(metric, settings), 'vo2');
      return `VO2max 5×4 min (${zVo2.id})`;
    },
    getSubtitle: (metric, settings) => {
      const zVo2 = pickZoneByRole(getWorkoutZones(metric, settings), 'vo2');
      return `72 min · 5×4 min ${zVo2.id} (${zVo2.rangeLabel})`;
    },
    create: (metric, settings) => {
      const now = new Date().toISOString();
      const zones = getWorkoutZones(metric, settings);
      const zRec = pickZoneByRole(zones, 'recovery');
      const zEnd = pickZoneByRole(zones, 'endurance');
      const zVo2 = pickZoneByRole(zones, 'vo2');
      const unitLabel = getPctUnitLabel(metric, settings);
      const warmupStart = getWarmupFloorPct(zRec, metric, settings);
      const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);

      return {
        id: metric === 'power' ? 'tpl_vo2max_5x4' : 'tpl_hr_vo2max_5x4',
        title: `VO2max 5×4 min (${zVo2.id})`,
        description:
          metric === 'power'
            ? `Intervalos al ${zVo2.defaultMinPct}–${zVo2.defaultMaxPct}% FTP para estimular el VO2 máx.`
            : `Intervalos en ${zVo2.id} (${zVo2.defaultMinPct}–${zVo2.defaultMaxPct} ${unitLabel}) para estimular el VO2 máx.`,
        sport: 'cycling',
        targetMetric: metric,
        hrBasis: metric === 'hr' ? getActiveHrBasis(settings) : undefined,
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento + activación',
            durationSec: 900,
            targetMinPct: warmupStart,
            targetMaxPct: zEnd.defaultMaxPct,
            cadenceRpm: 92,
          },
          {
            id: createWorkoutId('st'),
            type: 'recovery',
            label: `Transición ${zEnd.id} suave`,
            durationSec: 300,
            targetMinPct: zEnd.defaultMinPct,
            targetMaxPct: zEnd.defaultMinPct,
            cadenceRpm: 88,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label: 'Serie VO2max 5×4 min',
            durationSec: 0,
            targetMinPct: zVo2.defaultMinPct,
            targetMaxPct: zVo2.defaultMaxPct,
            repeatsCount: 5,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: 'Esfuerzo VO2 máx.',
                durationSec: 240,
                targetMinPct: zVo2.defaultMinPct,
                targetMaxPct: zVo2.defaultMaxPct,
                cadenceRpm: 98,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: `Recuperación ${zRec.id}`,
                durationSec: 240,
                targetMinPct: zRec.defaultMinPct,
                targetMaxPct: zRec.defaultMinPct,
                cadenceRpm: 82,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Enfriamiento progresivo',
            durationSec: 720,
            targetMinPct: zEnd.defaultMinPct,
            targetMaxPct: cooldownEnd,
            cadenceRpm: 84,
          },
        ],
      };
    },
  },
  {
    templateKey: 'sweet-spot-3x15',
    getTitle: (metric, settings) => {
      const zTem = pickZoneByRole(getWorkoutZones(metric, settings), 'tempo');
      return metric === 'power'
        ? 'Sweet Spot 3×15 min'
        : `Tempo sostenido 3×15 min (${zTem.id})`;
    },
    getSubtitle: (metric, settings) => {
      const zones = getWorkoutZones(metric, settings);
      const zTem = pickZoneByRole(zones, 'tempo');
      const zThr = pickZoneByRole(zones, 'threshold');
      if (metric === 'power') {
        const zoneTag = zTem.id === zThr.id ? zTem.id : `${zTem.id}–${zThr.id}`;
        return `85 min · 3×15 min ${zoneTag}`;
      }
      return `85 min · 3×15 min ${zTem.id} (${zTem.rangeLabel})`;
    },
    create: (metric, settings) => {
      const now = new Date().toISOString();
      const zones = getWorkoutZones(metric, settings);
      const zRec = pickZoneByRole(zones, 'recovery');
      const zEnd = pickZoneByRole(zones, 'endurance');
      const zTem = pickZoneByRole(zones, 'tempo');
      const zThr = pickZoneByRole(zones, 'threshold');
      const unitLabel = getPctUnitLabel(metric, settings);
      const warmupStart = getWarmupFloorPct(zRec, metric, settings);
      const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);

      const powerMin = clampPctForMetric(
        Math.round((zTem.defaultMaxPct + zThr.defaultMinPct) / 2) - 2,
        'power',
        settings,
      );
      const powerMax = clampPctForMetric(powerMin + 4, 'power', settings);

      const blockMin = metric === 'power' ? powerMin : zTem.defaultMinPct;
      const blockMax = metric === 'power' ? powerMax : zTem.defaultMaxPct;

      return {
        id: metric === 'power' ? 'tpl_sweet_spot_3x15' : 'tpl_hr_tempo_3x15',
        title:
          metric === 'power'
            ? 'Sweet Spot 3×15 min'
            : `Tempo sostenido 3×15 min (${zTem.id})`,
        description:
          metric === 'power'
            ? `Trabajo en punto dulce (${blockMin}–${blockMax}% FTP) con fatiga controlada.`
            : `Trabajo sostenido en ${zTem.id} (${blockMin}–${blockMax} ${unitLabel}) con fatiga controlada.`,
        sport: 'cycling',
        targetMetric: metric,
        hrBasis: metric === 'hr' ? getActiveHrBasis(settings) : undefined,
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: warmupStart,
            targetMaxPct: zEnd.defaultMaxPct,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label:
              metric === 'power'
                ? 'Serie Sweet Spot 3×15 min'
                : `Serie ${zTem.id} 3×15 min`,
            durationSec: 0,
            targetMinPct: blockMin,
            targetMaxPct: blockMax,
            repeatsCount: 3,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: metric === 'power' ? 'Sweet Spot' : `Bloque ${zTem.id} sostenido`,
                durationSec: 900,
                targetMinPct: blockMin,
                targetMaxPct: blockMax,
                cadenceRpm: 90,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: 'Recuperación activa',
                durationSec: 300,
                targetMinPct: zRec.defaultMaxPct,
                targetMaxPct: zRec.defaultMaxPct,
                cadenceRpm: 85,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Vuelta a la calma',
            durationSec: 600,
            targetMinPct: zEnd.defaultMinPct,
            targetMaxPct: cooldownEnd,
            cadenceRpm: 82,
          },
        ],
      };
    },
  },
];

export function getDefaultWorkoutTemplates(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): StructuredWorkout[] {
  return WORKOUT_TEMPLATES.map((t) => t.create(metric, settings));
}

export function createBlankWorkout(
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): StructuredWorkout {
  const now = new Date().toISOString();
  const zones = getWorkoutZones(metric, settings);
  const zRec = pickZoneByRole(zones, 'recovery');
  const zEnd = pickZoneByRole(zones, 'endurance');
  const zTem = pickZoneByRole(zones, 'tempo');
  const warmupStart = getWarmupFloorPct(zRec, metric, settings);
  const cooldownEnd = getCooldownFloorPct(zRec, metric, settings);

  return {
    id: createWorkoutId('wk'),
    title: 'Nuevo entrenamiento',
    description: 'Sesión personalizada creada en Etapa.',
    sport: 'cycling',
    targetMetric: metric,
    hrBasis: metric === 'hr' ? getActiveHrBasis(settings) : undefined,
    createdAtIso: now,
    updatedAtIso: now,
    steps: [
      {
        id: createWorkoutId('st'),
        type: 'warmup',
        label: 'Calentamiento',
        durationSec: 600,
        targetMinPct: warmupStart,
        targetMaxPct: zEnd.defaultMaxPct,
        cadenceRpm: 90,
      },
      {
        id: createWorkoutId('st'),
        type: 'interval',
        label: 'Bloque principal',
        durationSec: 1200,
        targetMinPct: zTem.defaultMinPct,
        targetMaxPct: zTem.defaultMaxPct,
        cadenceRpm: 90,
      },
      {
        id: createWorkoutId('st'),
        type: 'cooldown',
        label: 'Enfriamiento',
        durationSec: 600,
        targetMinPct: zEnd.defaultMinPct,
        targetMaxPct: cooldownEnd,
        cadenceRpm: 85,
      },
    ],
  };
}

function readRawWorkoutsFromStorage(): StructuredWorkout[] | null {
  try {
    const raw = localStorage.getItem(WORKOUTS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed as StructuredWorkout[];
  } catch {
    return null;
  }
}

export function ensureHrWorkoutsSeeded(
  workouts: StructuredWorkout[],
  settings: AthleteSettings,
): { workouts: StructuredWorkout[]; changed: boolean } {
  if (settings.hasPowerMeter || workouts.some((w) => w.targetMetric === 'hr')) {
    return { workouts, changed: false };
  }
  const hrSeeds = getDefaultWorkoutTemplates('hr', settings);
  return {
    workouts: [...hrSeeds, ...workouts],
    changed: true,
  };
}

export function loadWorkouts(settings: AthleteSettings): StructuredWorkout[] {
  const existing = readRawWorkoutsFromStorage();
  if (existing) return existing;

  const initialMetric: WorkoutTargetMetric = settings.hasPowerMeter ? 'power' : 'hr';
  const seeded = getDefaultWorkoutTemplates(initialMetric, settings);
  saveWorkouts(seeded);
  return seeded;
}

export function loadWorkoutsForSettings(settings: AthleteSettings): StructuredWorkout[] {
  const existing = loadWorkouts(settings);
  if (settings.hasPowerMeter) return existing;
  const { workouts, changed } = ensureHrWorkoutsSeeded(existing, settings);
  if (changed) {
    saveWorkouts(workouts);
  }
  return workouts;
}

export function saveWorkouts(workouts: StructuredWorkout[]): void {
  try {
    localStorage.setItem(WORKOUTS_STORAGE_KEY, JSON.stringify(workouts));
  } catch {
    // Ignore storage quota/restriction errors
  }
}

export function upsertWorkout(workout: StructuredWorkout): StructuredWorkout[] {
  const existing = readRawWorkoutsFromStorage() ?? [];
  const now = new Date().toISOString();
  const updated: StructuredWorkout = {
    ...workout,
    updatedAtIso: now,
    createdAtIso: workout.createdAtIso || now,
  };
  const idx = existing.findIndex((w) => w.id === updated.id);
  const next =
    idx >= 0
      ? existing.map((w, i) => (i === idx ? updated : w))
      : [updated, ...existing];
  saveWorkouts(next);
  return next;
}

export function deleteWorkoutFromStorage(id: string): StructuredWorkout[] {
  const existing = readRawWorkoutsFromStorage() ?? [];
  const next = existing.filter((w) => w.id !== id);
  saveWorkouts(next);
  return next;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function toZwoPowerRatio(
  pct: number,
  metric: WorkoutTargetMetric,
  hrBasis: HrCustomBasis | undefined,
  settings?: AthleteSettings,
): string {
  const powerPct =
    metric === 'power'
      ? pct
      : mapPctBetweenMetrics(pct, 'hr', 'power', settings, hrBasis);
  return (powerPct / 100).toFixed(2);
}

/**
 * Exports a StructuredWorkout to Zwift/TrainingPeaks-compatible .zwo XML format.
 */
export function exportWorkoutToZwo(
  workout: StructuredWorkout,
  settings?: AthleteSettings,
): string {
  const hrBasis =
    workout.targetMetric === 'hr'
      ? workout.hrBasis ?? (settings ? getActiveHrBasis(settings) : 'max_hr')
      : undefined;

  const hrNote =
    workout.targetMetric === 'hr' && settings
      ? ` [Objetivo original en FC: ${getMetricReferenceBadge('hr', settings)}]`
      : '';

  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<workout_file>',
    '  <author>Etapa · Libro de Ruta</author>',
    `  <name>${escapeXml(workout.title)}</name>`,
    `  <description>${escapeXml(`${workout.description}${hrNote}`)}</description>`,
    '  <sportType>bike</sportType>',
    '  <tags />',
    '  <workout>',
  ];

  const emitAtomicXml = (step: WorkoutStep, indent = '    ') => {
    const dur = Math.max(5, Math.round(step.durationSec));
    const cadenceAttr =
      typeof step.cadenceRpm === 'number' && step.cadenceRpm > 0
        ? ` Cadence="${Math.round(step.cadenceRpm)}"`
        : '';
    const pLow = toZwoPowerRatio(step.targetMinPct, workout.targetMetric, hrBasis, settings);
    const pHigh = toZwoPowerRatio(step.targetMaxPct, workout.targetMetric, hrBasis, settings);
    const pMid = toZwoPowerRatio(
      (step.targetMinPct + step.targetMaxPct) / 2,
      workout.targetMetric,
      hrBasis,
      settings,
    );

    if (step.type === 'warmup') {
      lines.push(`${indent}<Warmup Duration="${dur}" PowerLow="${pLow}" PowerHigh="${pHigh}"${cadenceAttr} />`);
    } else if (step.type === 'cooldown') {
      lines.push(`${indent}<Cooldown Duration="${dur}" PowerLow="${pLow}" PowerHigh="${pHigh}"${cadenceAttr} />`);
    } else if (step.type === 'ramp' || step.targetMinPct !== step.targetMaxPct) {
      lines.push(`${indent}<Ramp Duration="${dur}" PowerLow="${pLow}" PowerHigh="${pHigh}"${cadenceAttr} />`);
    } else {
      lines.push(`${indent}<SteadyState Duration="${dur}" Power="${pMid}"${cadenceAttr} />`);
    }
  };

  for (const step of workout.steps) {
    if (step.type === 'repeats') {
      const count = Math.max(1, Math.round(step.repeatsCount ?? 1));
      const subSteps = step.repeatSteps ?? [];
      if (
        subSteps.length === 2 &&
        !isRampBlockType(subSteps[0].type) &&
        !isRampBlockType(subSteps[1].type)
      ) {
        const on = subSteps[0];
        const off = subSteps[1];
        const onPower = toZwoPowerRatio(
          (on.targetMinPct + on.targetMaxPct) / 2,
          workout.targetMetric,
          hrBasis,
          settings,
        );
        const offPower = toZwoPowerRatio(
          (off.targetMinPct + off.targetMaxPct) / 2,
          workout.targetMetric,
          hrBasis,
          settings,
        );
        const cadenceAttr =
          typeof on.cadenceRpm === 'number' && on.cadenceRpm > 0
            ? ` Cadence="${Math.round(on.cadenceRpm)}"`
            : '';
        lines.push(
          `    <IntervalsT Repeat="${count}" OnDuration="${Math.round(on.durationSec)}" OffDuration="${Math.round(off.durationSec)}" OnPower="${onPower}" OffPower="${offPower}"${cadenceAttr} />`,
        );
      } else {
        for (let r = 0; r < count; r++) {
          for (const sub of subSteps) {
            emitAtomicXml(sub);
          }
        }
      }
    } else {
      emitAtomicXml(step);
    }
  }

  lines.push('  </workout>');
  lines.push('</workout_file>');
  return lines.join('\n');
}

/**
 * Exports a StructuredWorkout to pretty-printed JSON.
 */
export function exportWorkoutToJson(workout: StructuredWorkout): string {
  return JSON.stringify(workout, null, 2);
}
