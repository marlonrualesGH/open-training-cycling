export type WorkoutTargetMetric = 'power' | 'hr';

export type WorkoutBlockType =
  | 'warmup'
  | 'interval'
  | 'recovery'
  | 'ramp'
  | 'cooldown'
  | 'repeats';

export type WorkoutZoneId = 'Z1' | 'Z2' | 'Z3' | 'Z4' | 'Z5' | 'Z6';

export interface WorkoutStep {
  id: string;
  type: WorkoutBlockType;
  label: string;
  durationSec: number;
  targetMinPct: number;
  targetMaxPct: number;
  cadenceRpm?: number;
  repeatsCount?: number;
  repeatSteps?: WorkoutStep[];
}

export interface StructuredWorkout {
  id: string;
  title: string;
  description: string;
  sport: 'cycling';
  targetMetric: WorkoutTargetMetric;
  createdAtIso: string;
  updatedAtIso: string;
  steps: WorkoutStep[];
}

export interface WorkoutZoneDefinition {
  id: WorkoutZoneId;
  name: string;
  color: string;
  minPct: number;
  maxPct: number;
  defaultMinPct: number;
  defaultMaxPct: number;
}

export interface WorkoutZoneDistribution {
  id: WorkoutZoneId;
  name: string;
  color: string;
  seconds: number;
  pct: number;
}

export interface WorkoutMetricsSummary {
  totalDurationSec: number;
  estimatedIf: number;
  estimatedTss: number;
  avgTargetPct: number;
  zones: WorkoutZoneDistribution[];
}

export interface FlattenedWorkoutSegment {
  key: string;
  stepId: string;
  subStepId?: string;
  repeatIndex?: number;
  totalRepeats?: number;
  type: Exclude<WorkoutBlockType, 'repeats'>;
  label: string;
  durationSec: number;
  startSec: number;
  endSec: number;
  startPct: number;
  endPct: number;
  avgPct: number;
  cadenceRpm?: number;
  zone: WorkoutZoneDefinition;
}
