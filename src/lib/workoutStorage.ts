import type { AthleteSettings } from '../types/ride';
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

export const POWER_ZONES: WorkoutZoneDefinition[] = [
  { id: 'Z1', name: 'Recuperación', color: '#86909A', minPct: 0, maxPct: 55, defaultMinPct: 50, defaultMaxPct: 50 },
  { id: 'Z2', name: 'Aeróbico Z2', color: '#1B5E9E', minPct: 55, maxPct: 75, defaultMinPct: 65, defaultMaxPct: 68 },
  { id: 'Z3', name: 'Tempo', color: '#2D7D5F', minPct: 75, maxPct: 90, defaultMinPct: 82, defaultMaxPct: 88 },
  { id: 'Z4', name: 'Umbral', color: '#C97A16', minPct: 90, maxPct: 105, defaultMinPct: 95, defaultMaxPct: 100 },
  { id: 'Z5', name: 'VO2 máx.', color: '#E05A2B', minPct: 105, maxPct: 120, defaultMinPct: 112, defaultMaxPct: 118 },
  { id: 'Z6', name: 'Anaeróbico', color: '#C83E3B', minPct: 120, maxPct: 250, defaultMinPct: 128, defaultMaxPct: 135 },
];

export const HR_ZONES: WorkoutZoneDefinition[] = [
  { id: 'Z1', name: 'Recuperación', color: '#86909A', minPct: 0, maxPct: 60, defaultMinPct: 55, defaultMaxPct: 58 },
  { id: 'Z2', name: 'Aeróbico base', color: '#1B5E9E', minPct: 60, maxPct: 70, defaultMinPct: 64, defaultMaxPct: 68 },
  { id: 'Z3', name: 'Tempo aeróbico', color: '#2D7D5F', minPct: 70, maxPct: 80, defaultMinPct: 74, defaultMaxPct: 78 },
  { id: 'Z4', name: 'Umbral anaeróbico', color: '#C97A16', minPct: 80, maxPct: 90, defaultMinPct: 84, defaultMaxPct: 88 },
  { id: 'Z5', name: 'VO2 máx.', color: '#E05A2B', minPct: 90, maxPct: 96, defaultMinPct: 91, defaultMaxPct: 94 },
  { id: 'Z6', name: 'Máximo', color: '#C83E3B', minPct: 96, maxPct: 105, defaultMinPct: 96, defaultMaxPct: 99 },
];

export function createWorkoutId(prefix = 'wk'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function getZonesForMetric(metric: WorkoutTargetMetric): WorkoutZoneDefinition[] {
  return metric === 'power' ? POWER_ZONES : HR_ZONES;
}

export function getZoneForPct(pct: number, metric: WorkoutTargetMetric): WorkoutZoneDefinition {
  const zones = getZonesForMetric(metric);
  for (let i = 0; i < zones.length; i++) {
    if (pct < zones[i].maxPct || i === zones.length - 1) {
      return zones[i];
    }
  }
  return zones[0];
}

export function clampPctForMetric(pct: number, metric: WorkoutTargetMetric): number {
  const max = metric === 'power' ? 220 : 102;
  const min = 35;
  if (!Number.isFinite(pct)) return metric === 'power' ? 65 : 65;
  return Math.max(min, Math.min(max, Math.round(pct)));
}

export function pctToAbsoluteTarget(
  pct: number,
  metric: WorkoutTargetMetric,
  settings: AthleteSettings,
): number {
  if (metric === 'power') {
    return Math.round((pct / 100) * settings.ftpWatts);
  }
  return Math.round((pct / 100) * settings.maxHrBpm);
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

/**
 * Expands repeat blocks into flat chronological segments for timeline charting and metrics.
 */
export function flattenWorkoutSteps(
  steps: WorkoutStep[],
  metric: WorkoutTargetMetric,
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
    const zone = getZoneForPct(avgPct, metric);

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
  _settings: AthleteSettings,
): WorkoutMetricsSummary {
  const segments = flattenWorkoutSteps(workout.steps, workout.targetMetric);
  const zonesDef = getZonesForMetric(workout.targetMetric);
  const zoneSeconds = new Map<string, number>();
  for (const z of zonesDef) {
    zoneSeconds.set(z.id, 0);
  }

  let totalDurationSec = 0;
  let weightedLinearSum = 0;
  let weightedFourthPowerSum = 0;

  // Reference threshold percent for IF calculation:
  // 100% FTP for power, ~85% FC máx. as LTHR approximation for HR workouts
  const thresholdPct = workout.targetMetric === 'power' ? 100 : 85;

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
        const z = getZoneForPct(pct, workout.targetMetric);
        zoneSeconds.set(z.id, (zoneSeconds.get(z.id) ?? 0) + sliceDur);
      }
    } else {
      const ratio = seg.avgPct / thresholdPct;
      weightedFourthPowerSum += Math.pow(ratio, 4) * dur;
      const z = getZoneForPct(seg.avgPct, workout.targetMetric);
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

function mapPctBetweenMetrics(
  pct: number,
  from: WorkoutTargetMetric,
  to: WorkoutTargetMetric,
): number {
  if (from === to) return pct;
  // Piecewise linear conversion between % FTP (40..135) and % FC máx (52..98)
  if (from === 'power' && to === 'hr') {
    const anchors: Array<[number, number]> = [
      [45, 55],
      [55, 60],
      [75, 70],
      [90, 80],
      [100, 85],
      [105, 90],
      [120, 96],
      [140, 99],
    ];
    if (pct <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) {
      const [x0, y0] = anchors[i - 1];
      const [x1, y1] = anchors[i];
      if (pct <= x1) {
        return Math.round(y0 + ((pct - x0) / (x1 - x0)) * (y1 - y0));
      }
    }
    return 99;
  }

  const anchors: Array<[number, number]> = [
    [55, 45],
    [60, 55],
    [70, 75],
    [80, 90],
    [85, 100],
    [90, 105],
    [96, 120],
    [100, 135],
  ];
  if (pct <= anchors[0][0]) return anchors[0][1];
  for (let i = 1; i < anchors.length; i++) {
    const [x0, y0] = anchors[i - 1];
    const [x1, y1] = anchors[i];
    if (pct <= x1) {
      return Math.round(y0 + ((pct - x0) / (x1 - x0)) * (y1 - y0));
    }
  }
  return 135;
}

function convertStepMetric(
  step: WorkoutStep,
  from: WorkoutTargetMetric,
  to: WorkoutTargetMetric,
): WorkoutStep {
  return {
    ...step,
    targetMinPct: mapPctBetweenMetrics(step.targetMinPct, from, to),
    targetMaxPct: mapPctBetweenMetrics(step.targetMaxPct, from, to),
    repeatSteps: step.repeatSteps?.map((sub) => convertStepMetric(sub, from, to)),
  };
}

export function convertWorkoutMetric(
  workout: StructuredWorkout,
  nextMetric: WorkoutTargetMetric,
): StructuredWorkout {
  if (workout.targetMetric === nextMetric) return workout;
  return {
    ...workout,
    targetMetric: nextMetric,
    updatedAtIso: new Date().toISOString(),
    steps: workout.steps.map((s) => convertStepMetric(s, workout.targetMetric, nextMetric)),
  };
}

export interface WorkoutTemplatePreset {
  templateKey: string;
  title: string;
  subtitle: string;
  create: () => StructuredWorkout;
}

export const WORKOUT_TEMPLATES: WorkoutTemplatePreset[] = [
  {
    templateKey: 'base-z2-90',
    title: 'Base Aeróbica Z2 (90 min)',
    subtitle: '90 min · Z2 constante',
    create: () => {
      const now = new Date().toISOString();
      return {
        id: 'tpl_base_z2_90',
        title: 'Base Aeróbica Z2 (90 min)',
        description:
          'Sesión continua de resistencia aeróbica en Zona 2 con calentamiento progresivo y cadencia ágil.',
        sport: 'cycling',
        targetMetric: 'power',
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: 50,
            targetMaxPct: 68,
            cadenceRpm: 88,
          },
          {
            id: createWorkoutId('st'),
            type: 'interval',
            label: 'Rodaje continuo Z2',
            durationSec: 3600,
            targetMinPct: 68,
            targetMaxPct: 68,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Vuelta a la calma',
            durationSec: 900,
            targetMinPct: 65,
            targetMaxPct: 45,
            cadenceRpm: 85,
          },
        ],
      };
    },
  },
  {
    templateKey: 'umbral-2x20',
    title: 'Umbral 2×20 min (Sweet Spot / FTP)',
    subtitle: '85 min · 2×20 min Z4',
    create: () => {
      const now = new Date().toISOString();
      return {
        id: 'tpl_umbral_2x20',
        title: 'Umbral 2×20 min (Sweet Spot / FTP)',
        description:
          'Bloques largos sostenidos cerca del FTP para elevar el umbral funcional y la tolerancia al lactato.',
        sport: 'cycling',
        targetMetric: 'power',
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: 50,
            targetMaxPct: 75,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label: 'Serie Umbral 2×20 min',
            durationSec: 0,
            targetMinPct: 95,
            targetMaxPct: 100,
            repeatsCount: 2,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: 'Bloque Umbral FTP',
                durationSec: 1200,
                targetMinPct: 95,
                targetMaxPct: 100,
                cadenceRpm: 92,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: 'Recuperación Z1',
                durationSec: 600,
                targetMinPct: 52,
                targetMaxPct: 52,
                cadenceRpm: 85,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Enfriamiento suave',
            durationSec: 600,
            targetMinPct: 60,
            targetMaxPct: 45,
            cadenceRpm: 82,
          },
        ],
      };
    },
  },
  {
    templateKey: 'vo2max-5x4',
    title: 'VO2max 5×4 min',
    subtitle: '72 min · 5×4 min Z5',
    create: () => {
      const now = new Date().toISOString();
      return {
        id: 'tpl_vo2max_5x4',
        title: 'VO2max 5×4 min',
        description:
          'Intervalos de alta intensidad al 112–118% FTP para estimular el consumo máximo de oxígeno.',
        sport: 'cycling',
        targetMetric: 'power',
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento + activación',
            durationSec: 900,
            targetMinPct: 50,
            targetMaxPct: 78,
            cadenceRpm: 92,
          },
          {
            id: createWorkoutId('st'),
            type: 'recovery',
            label: 'Transición Z2 suave',
            durationSec: 300,
            targetMinPct: 58,
            targetMaxPct: 58,
            cadenceRpm: 88,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label: 'Serie VO2max 5×4 min',
            durationSec: 0,
            targetMinPct: 112,
            targetMaxPct: 118,
            repeatsCount: 5,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: 'Esfuerzo VO2 máx.',
                durationSec: 240,
                targetMinPct: 112,
                targetMaxPct: 118,
                cadenceRpm: 98,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: 'Recuperación Z1',
                durationSec: 240,
                targetMinPct: 50,
                targetMaxPct: 50,
                cadenceRpm: 82,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Enfriamiento progresivo',
            durationSec: 720,
            targetMinPct: 60,
            targetMaxPct: 45,
            cadenceRpm: 84,
          },
        ],
      };
    },
  },
  {
    templateKey: 'sweet-spot-3x15',
    title: 'Sweet Spot 3×15 min',
    subtitle: '85 min · 3×15 min Z3–Z4',
    create: () => {
      const now = new Date().toISOString();
      return {
        id: 'tpl_sweet_spot_3x15',
        title: 'Sweet Spot 3×15 min',
        description:
          'Trabajo eficiente en punto dulce (88–92% FTP) para acumular carga aeróbica con fatiga controlada.',
        sport: 'cycling',
        targetMetric: 'power',
        createdAtIso: now,
        updatedAtIso: now,
        steps: [
          {
            id: createWorkoutId('st'),
            type: 'warmup',
            label: 'Calentamiento progresivo',
            durationSec: 900,
            targetMinPct: 50,
            targetMaxPct: 75,
            cadenceRpm: 90,
          },
          {
            id: createWorkoutId('st'),
            type: 'repeats',
            label: 'Serie Sweet Spot 3×15 min',
            durationSec: 0,
            targetMinPct: 88,
            targetMaxPct: 92,
            repeatsCount: 3,
            repeatSteps: [
              {
                id: createWorkoutId('sub'),
                type: 'interval',
                label: 'Sweet Spot',
                durationSec: 900,
                targetMinPct: 88,
                targetMaxPct: 92,
                cadenceRpm: 90,
              },
              {
                id: createWorkoutId('sub'),
                type: 'recovery',
                label: 'Recuperación activa',
                durationSec: 300,
                targetMinPct: 55,
                targetMaxPct: 55,
                cadenceRpm: 85,
              },
            ],
          },
          {
            id: createWorkoutId('st'),
            type: 'cooldown',
            label: 'Vuelta a la calma',
            durationSec: 600,
            targetMinPct: 62,
            targetMaxPct: 45,
            cadenceRpm: 82,
          },
        ],
      };
    },
  },
];

export function getDefaultWorkoutTemplates(): StructuredWorkout[] {
  return WORKOUT_TEMPLATES.map((t) => t.create());
}

export function createBlankWorkout(metric: WorkoutTargetMetric = 'power'): StructuredWorkout {
  const now = new Date().toISOString();
  const isPower = metric === 'power';
  return {
    id: createWorkoutId('wk'),
    title: 'Nuevo entrenamiento',
    description: 'Sesión personalizada creada en Etapa.',
    sport: 'cycling',
    targetMetric: metric,
    createdAtIso: now,
    updatedAtIso: now,
    steps: [
      {
        id: createWorkoutId('st'),
        type: 'warmup',
        label: 'Calentamiento',
        durationSec: 600,
        targetMinPct: isPower ? 50 : 58,
        targetMaxPct: isPower ? 70 : 68,
        cadenceRpm: 90,
      },
      {
        id: createWorkoutId('st'),
        type: 'interval',
        label: 'Bloque principal',
        durationSec: 1200,
        targetMinPct: isPower ? 85 : 75,
        targetMaxPct: isPower ? 85 : 78,
        cadenceRpm: 90,
      },
      {
        id: createWorkoutId('st'),
        type: 'cooldown',
        label: 'Enfriamiento',
        durationSec: 600,
        targetMinPct: isPower ? 60 : 64,
        targetMaxPct: isPower ? 45 : 54,
        cadenceRpm: 85,
      },
    ],
  };
}

export function loadWorkouts(): StructuredWorkout[] {
  try {
    const raw = localStorage.getItem(WORKOUTS_STORAGE_KEY);
    if (!raw) {
      const seeded = getDefaultWorkoutTemplates();
      saveWorkouts(seeded);
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      const seeded = getDefaultWorkoutTemplates();
      saveWorkouts(seeded);
      return seeded;
    }
    return parsed as StructuredWorkout[];
  } catch {
    return getDefaultWorkoutTemplates();
  }
}

export function saveWorkouts(workouts: StructuredWorkout[]): void {
  try {
    localStorage.setItem(WORKOUTS_STORAGE_KEY, JSON.stringify(workouts));
  } catch {
    // Ignore storage quota/restriction errors
  }
}

export function upsertWorkout(workout: StructuredWorkout): StructuredWorkout[] {
  const existing = loadWorkouts();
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
  const existing = loadWorkouts();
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
): string {
  const powerPct = metric === 'power' ? pct : mapPctBetweenMetrics(pct, 'hr', 'power');
  return (powerPct / 100).toFixed(2);
}

/**
 * Exports a StructuredWorkout to Zwift/TrainingPeaks-compatible .zwo XML format.
 */
export function exportWorkoutToZwo(
  workout: StructuredWorkout,
  settings?: AthleteSettings,
): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<workout_file>',
    '  <author>Etapa · Libro de Ruta</author>',
    `  <name>${escapeXml(workout.title)}</name>`,
    `  <description>${escapeXml(
      workout.targetMetric === 'hr' && settings
        ? `${workout.description} [Objetivo original en FC % de ${settings.maxHrBpm} ppm]`
        : workout.description,
    )}</description>`,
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
    const pLow = toZwoPowerRatio(step.targetMinPct, workout.targetMetric);
    const pHigh = toZwoPowerRatio(step.targetMaxPct, workout.targetMetric);
    const pMid = toZwoPowerRatio((step.targetMinPct + step.targetMaxPct) / 2, workout.targetMetric);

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
        const onPower = toZwoPowerRatio((on.targetMinPct + on.targetMaxPct) / 2, workout.targetMetric);
        const offPower = toZwoPowerRatio((off.targetMinPct + off.targetMaxPct) / 2, workout.targetMetric);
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
