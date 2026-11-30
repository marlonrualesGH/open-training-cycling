import type { AthleteSettings, Ride, ZoneBucket } from '../types/ride';
import {
  computeHrZones,
  computePowerZones,
  formatHrZoneRange,
  formatPowerZoneRange,
  getEffectiveHrZones,
  getEffectivePowerZones,
  getHrZoneMethodLabel,
  getPowerZoneMethodLabel,
} from './analytics';

export type SeasonProposal = 'intervals' | 'training-log' | 'bento';
export type SeasonRange = '4w' | '8w' | '12w' | 'all';
export type FormZoneId = 'risk' | 'optimal' | 'grey' | 'fresh' | 'transition';

export interface FormZoneInfo {
  id: FormZoneId;
  label: string;
  rangeText: string;
  color: string;
  tint: string;
  shortNote: string;
}

export interface PmcDayPoint {
  dateIso: string;
  label: string;
  fullDateLabel: string;
  dayTss: number;
  ctl: number;
  atl: number;
  tsb: number;
  acRatio: number | null;
  rides: Ride[];
}

export interface TrainingLogDay {
  dateIso: string;
  dayOfMonth: number;
  dayOfWeek: number; // 0 = Mon .. 6 = Sun
  isToday: boolean;
  isFuture: boolean;
  rides: Ride[];
  totalTss: number;
  totalDurationSec: number;
  totalDistanceKm: number;
  totalElevationM: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
}

export interface WeeklyBucket {
  weekKey: string;
  startDate: Date;
  endDate: Date;
  weekLabel: string;
  weekRangeLabel: string;
  isCurrentWeek: boolean;
  ridesCount: number;
  distanceKm: number;
  elevationGainM: number;
  movingTimeSec: number;
  tss: number;
  rides: Ride[];
  days: TrainingLogDay[];
  zones: ZoneBucket[];
}

export interface SeasonRecord {
  id: string;
  label: string;
  valueText: string;
  subValue?: string;
  rideName: string;
  dateLabel: string;
  tone: 'cobalt' | 'ochre' | 'crimson' | 'pine' | 'ink';
}

export interface TerrainBucket {
  id: 'flat' | 'rolling' | 'mountain';
  label: string;
  criteria: string;
  ridesCount: number;
  distanceKm: number;
  elevationGainM: number;
  pct: number;
  color: string;
}

export interface HeatmapDay {
  dateIso: string;
  label: string;
  weekIndex: number;
  dayOfWeek: number;
  isToday: boolean;
  isFuture: boolean;
  ridesCount: number;
  tss: number;
  distanceKm: number;
  movingTimeSec: number;
  intensityLevel: 0 | 1 | 2 | 3 | 4;
  rideNames: string[];
}

export interface TopStageItem {
  rank: number;
  ride: Ride;
  dateLabel: string;
  terrainLabel: string;
  profileLinePath: string;
  profileAreaPath: string;
  minEleM: number;
  maxEleM: number;
}

export interface SeasonTotals {
  ridesCount: number;
  distanceKm: number;
  elevationGainM: number;
  movingTimeSec: number;
  tss: number;
  avgWeeklyHours: number;
  avgRideDistanceKm: number;
  elevPerKm: number;
  activeDaysInRange: number;
  everestingPct: number;
}

export interface AnnualMonthPoint {
  monthIndex: number;
  label: string;
  distanceKm: number;
  elevationGainM: number;
  movingTimeSec: number;
  tss: number;
  ridesCount: number;
  isCurrentMonth: boolean;
  isFuture: boolean;
}

export interface AnnualProgress {
  year: number;
  months: AnnualMonthPoint[];
  totals: SeasonTotals;
  maxMonthDistanceKm: number;
  elapsedPct: number;
  activeMonths: number;
  records: SeasonRecord[];
}

export interface SeasonDataset {
  range: SeasonRange;
  rangeLabel: string;
  pmcDays: PmcDayPoint[];
  latestPmc: PmcDayPoint;
  rampRatePerWeek: number;
  acRatio: number | null;
  acStatusLabel: string;
  formZone: FormZoneInfo;
  formSpectrumPct: number;
  naturalDiagnosis: string;
  weeks: WeeklyBucket[];
  weeksDesc: WeeklyBucket[];
  calendar6w: WeeklyBucket[];
  totals: SeasonTotals;
  activeWeekStreak: number;
  hasPowerData: boolean;
  hasHrData: boolean;
  canToggleZones: boolean;
  zoneModeUsed: 'power' | 'hr';
  zoneModeSubtitle: string;
  seasonZones: ZoneBucket[];
  records: SeasonRecord[];
  terrain: TerrainBucket[];
  heatmap12w: {
    days: HeatmapDay[];
    monthMarkers: Array<{ weekIndex: number; label: string }>;
    activeDaysCount: number;
    totalRidesCount: number;
  };
  topStages: TopStageItem[];
  annual: AnnualProgress;
  sparklines: {
    distance: number[];
    elevation: number[];
    hours: number[];
    tss: number[];
  };
  calibrationLabel: string;
}

export const FORM_ZONES: FormZoneInfo[] = [
  {
    id: 'risk',
    label: 'Riesgo',
    rangeText: '< -30',
    color: 'var(--status-risk)',
    tint: 'var(--status-risk-bg)',
    shortNote: 'Fatiga acumulada alta. Prioriza rodaje suave o descanso.',
  },
  {
    id: 'optimal',
    label: 'Óptimo',
    rangeText: '-30 a -10',
    color: 'var(--status-ok)',
    tint: 'var(--status-ok-bg)',
    shortNote: 'Zona productiva de carga: estímulo eficaz sin sobreentrenar.',
  },
  {
    id: 'grey',
    label: 'Zona gris',
    rangeText: '-10 a +5',
    color: 'var(--ink-2)',
    tint: 'color-mix(in oklch, var(--ink-2) 12%, transparent)',
    shortNote: 'Equilibrio neutro entre carga reciente y frescura.',
  },
  {
    id: 'fresh',
    label: 'Fresco',
    rangeText: '+5 a +25',
    color: 'var(--c-speed)',
    tint: 'color-mix(in oklch, var(--c-speed) 14%, transparent)',
    shortNote: 'Buena recuperación y piernas listas para esfuerzos clave.',
  },
  {
    id: 'transition',
    label: 'Transición',
    rangeText: '> +25',
    color: 'var(--status-warn)',
    tint: 'var(--status-warn-bg)',
    shortNote: 'Descarga prolongada. Retoma volumen gradualmente.',
  },
];

const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];

const RANGE_LABELS: Record<SeasonRange, string> = {
  '4w': 'Últimas 4 semanas',
  '8w': 'Últimas 8 semanas',
  '12w': 'Últimas 12 semanas',
  all: 'Toda la temporada',
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseRideDateLocal(dateIso: string): Date | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    const [y, m, d] = dateIso.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }
  const parsed = new Date(dateIso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

function getMondayStart(date: Date): Date {
  const d = startOfDay(date);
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

function formatShortDayMonth(date: Date): string {
  return `${date.getDate()} ${MONTHS_SHORT_ES[date.getMonth()]}`;
}

function formatWeekRangeLabel(start: Date, endInclusive: Date): string {
  if (start.getMonth() === endInclusive.getMonth()) {
    return `${start.getDate()}–${endInclusive.getDate()} ${MONTHS_SHORT_ES[endInclusive.getMonth()]}`;
  }
  return `${start.getDate()} ${MONTHS_SHORT_ES[start.getMonth()]}–${endInclusive.getDate()} ${MONTHS_SHORT_ES[endInclusive.getMonth()]}`;
}

export function formatDurationHm(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s === 0) return '0 min';
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return `${Math.max(1, m)} min`;
}

export function formatCompactHours(seconds: number): string {
  const hours = Math.max(0, seconds) / 3600;
  if (hours === 0) return '0.0 h';
  return `${hours.toFixed(1)} h`;
}

export function formatNumberEs(value: number, decimals = 0): string {
  if (decimals > 0) {
    return value.toFixed(decimals);
  }
  const rounded = Math.round(value);
  const absStr = String(Math.abs(rounded));
  const formatted = absStr.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return rounded < 0 ? `-${formatted}` : formatted;
}

export function getFormZoneInfo(tsb: number): FormZoneInfo {
  if (tsb < -30) return FORM_ZONES[0];
  if (tsb < -10) return FORM_ZONES[1];
  if (tsb < 5) return FORM_ZONES[2];
  if (tsb <= 25) return FORM_ZONES[3];
  return FORM_ZONES[4];
}

/**
 * Maps TSB linearly across 5 equal 20%-width spectrum bands so the marker always
 * aligns inside the matching visual segment.
 */
export function getTsbSpectrumPct(tsb: number): number {
  const lerp = (v: number, inMin: number, inMax: number, outMin: number, outMax: number) => {
    const t = clamp((v - inMin) / (inMax - inMin), 0, 1);
    return outMin + t * (outMax - outMin);
  };

  let pct: number;
  if (tsb < -30) {
    pct = lerp(tsb, -45, -30, 2, 20);
  } else if (tsb < -10) {
    pct = lerp(tsb, -30, -10, 20, 40);
  } else if (tsb < 5) {
    pct = lerp(tsb, -10, 5, 40, 60);
  } else if (tsb <= 25) {
    pct = lerp(tsb, 5, 25, 60, 80);
  } else {
    pct = lerp(tsb, 25, 40, 80, 98);
  }
  return Number(clamp(pct, 2, 98).toFixed(1));
}

function getAcStatusLabel(ctl: number, atl: number, acRatio: number | null, ridesCount: number): string {
  if (ridesCount === 0 || (ctl < 0.5 && atl < 0.5)) return 'Sin carga';
  if (ctl < 12 && (ridesCount > 0 || atl > 0)) return 'Inicio de bloque';
  if (acRatio === null) return 'Inicio de bloque';
  if (acRatio < 0.8) return 'Recuperación';
  if (acRatio <= 1.3) return 'Carga óptima';
  if (acRatio <= 1.5) return 'Carga exigente';
  return 'Sobrecarga';
}

function buildNaturalDiagnosis(
  latest: PmcDayPoint,
  rampRatePerWeek: number,
  ridesCount: number,
): string {
  if (ridesCount === 0) {
    return 'Aún no hay salidas registradas. Carga un archivo .FIT, .GPX o importa desde Strava para modelar tu curva de forma.';
  }

  const zone = getFormZoneInfo(latest.tsb);
  const tsbText = `${latest.tsb >= 0 ? '+' : ''}${latest.tsb.toFixed(1)}`;
  const rampText = `${rampRatePerWeek >= 0 ? '+' : ''}${rampRatePerWeek.toFixed(1)}`;

  if (latest.ctl < 12) {
    return `Estás construyendo base aeróbica (CTL ${latest.ctl.toFixed(1)}, ${rampText}/sem) con TSB en ${tsbText}. Mantén continuidad de 2–3 salidas semanales antes de elevar la carga.`;
  }

  switch (zone.id) {
    case 'risk':
      return `Fatiga elevada con TSB en ${tsbText} mientras tu aptitud marca ${latest.ctl.toFixed(1)} (${rampText}/sem). Conviene intercalar 1–2 días de recuperación para asimilar el bloque.`;
    case 'optimal':
      return `Te encuentras en la zona óptima de entrenamiento (TSB ${tsbText}) con progresión semanal de ${rampText} CTL. Estímulo ideal para seguir sumando calidad y volumen controlado.`;
    case 'grey':
      return `Balance estable en zona gris (TSB ${tsbText}, CTL ${latest.ctl.toFixed(1)}). Puedes sostener sesiones de umbral o sumar fondo sin comprometer la recuperación.`;
    case 'fresh':
      return `Llegas con piernas frescas (TSB ${tsbText}) y buena base (CTL ${latest.ctl.toFixed(1)}). Momento favorable para un test de esfuerzo, puerto exigente o día objetivo.`;
    case 'transition':
      return `Frescura alta por descarga reciente (TSB ${tsbText}, tendencia ${rampText}/sem). Retoma rodajes progresivos en Z2–Z3 para reactivar tu aptitud.`;
  }
}

function computeDayIntensityLevel(
  dayRides: Ride[],
  totalTss: number,
  settings: AthleteSettings,
): 0 | 1 | 2 | 3 | 4 {
  if (dayRides.length === 0) return 0;

  let maxIf = 0;
  let maxHrPct = 0;
  const safeMaxHr = Math.max(120, settings.maxHrBpm);

  for (const ride of dayRides) {
    if (settings.hasPowerMeter && typeof ride.summary.intensityFactor === 'number') {
      maxIf = Math.max(maxIf, ride.summary.intensityFactor);
    }
    if (typeof ride.summary.avgHrBpm === 'number') {
      maxHrPct = Math.max(maxHrPct, ride.summary.avgHrBpm / safeMaxHr);
    }
  }

  if (totalTss >= 150 || maxIf >= 0.9 || maxHrPct >= 0.85) return 4;
  if (totalTss >= 105 || maxIf >= 0.82 || maxHrPct >= 0.78) return 3;
  if (totalTss >= 45 || maxIf >= 0.7 || maxHrPct >= 0.68) return 2;
  return 1;
}

export function aggregateZonesForRides(
  rides: Ride[],
  settings: AthleteSettings,
  mode: 'power' | 'hr',
): ZoneBucket[] {
  const effectiveMode: 'power' | 'hr' = settings.hasPowerMeter ? mode : 'hr';
  const defs =
    effectiveMode === 'power' ? getEffectivePowerZones(settings) : getEffectiveHrZones(settings);
  const safeFtp = Math.max(50, settings.ftpWatts);
  const totalsSec = new Array<number>(defs.length).fill(0);

  for (const ride of rides) {
    if (!ride.points || ride.points.length < 2) continue;
    if (effectiveMode === 'power') {
      const hasRidePower = ride.points.some((p) => typeof p.powerW === 'number' && p.powerW > 0);
      if (!hasRidePower) continue;
      const buckets = computePowerZones(ride.points, settings);
      buckets.forEach((b, idx) => {
        if (idx < totalsSec.length) totalsSec[idx] += b.seconds;
      });
    } else {
      const hasRideHr = ride.points.some(
        (p) => typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0,
      );
      if (!hasRideHr) continue;
      const buckets = computeHrZones(ride.points, settings);
      buckets.forEach((b, idx) => {
        if (idx < totalsSec.length) totalsSec[idx] += b.seconds;
      });
    }
  }

  const grandTotal = totalsSec.reduce((acc, s) => acc + s, 0);

  return defs.map((def, idx) => {
    const sec = Math.round(totalsSec[idx]);
    const pct = grandTotal > 0 ? Number(((sec / grandTotal) * 100).toFixed(1)) : 0;
    const rangeLabel =
      effectiveMode === 'power'
        ? formatPowerZoneRange(def, idx, defs.length, safeFtp)
        : formatHrZoneRange(def, idx, defs.length, settings);

    return {
      zone: def.zone,
      name: def.name,
      rangeLabel,
      seconds: sec,
      pct,
      color: def.color,
    };
  });
}

function classifyRideTerrain(ride: Ride): 'flat' | 'rolling' | 'mountain' {
  const distKm = ride.summary.distanceKm;
  const elevM = ride.summary.elevationGainM;
  const elevPerKm = distKm > 0.5 ? elevM / distKm : 0;

  if (elevPerKm >= 13 || elevM >= 950) return 'mountain';
  if (elevPerKm >= 7 && elevPerKm < 13 && elevM < 950) return 'rolling';
  return 'flat';
}

function getTerrainLabel(kind: 'flat' | 'rolling' | 'mountain'): string {
  switch (kind) {
    case 'mountain':
      return 'Montaña';
    case 'rolling':
      return 'Ondulado';
    case 'flat':
      return 'Llano';
  }
}

function computeTerrainDistribution(rides: Ride[]): TerrainBucket[] {
  const acc: Record<
    'flat' | 'rolling' | 'mountain',
    { ridesCount: number; distanceKm: number; elevationGainM: number }
  > = {
    flat: { ridesCount: 0, distanceKm: 0, elevationGainM: 0 },
    rolling: { ridesCount: 0, distanceKm: 0, elevationGainM: 0 },
    mountain: { ridesCount: 0, distanceKm: 0, elevationGainM: 0 },
  };

  for (const ride of rides) {
    const kind = classifyRideTerrain(ride);
    acc[kind].ridesCount += 1;
    acc[kind].distanceKm = Number((acc[kind].distanceKm + ride.summary.distanceKm).toFixed(1));
    acc[kind].elevationGainM += Math.round(ride.summary.elevationGainM);
  }

  const totalRides = rides.length;

  const defs: Array<{
    id: 'flat' | 'rolling' | 'mountain';
    label: string;
    criteria: string;
    color: string;
  }> = [
    { id: 'flat', label: 'Llano', criteria: '< 7 m/km', color: 'var(--c-cad)' },
    { id: 'rolling', label: 'Ondulado', criteria: '7–13 m/km', color: 'var(--c-speed)' },
    { id: 'mountain', label: 'Montaña', criteria: '≥ 13 m/km', color: 'var(--accent)' },
  ];

  return defs.map((d) => ({
    id: d.id,
    label: d.label,
    criteria: d.criteria,
    ridesCount: acc[d.id].ridesCount,
    distanceKm: acc[d.id].distanceKm,
    elevationGainM: acc[d.id].elevationGainM,
    pct: totalRides > 0 ? Math.round((acc[d.id].ridesCount / totalRides) * 100) : 0,
    color: d.color,
  }));
}

function buildMiniProfilePaths(ride: Ride): {
  profileLinePath: string;
  profileAreaPath: string;
  minEleM: number;
  maxEleM: number;
} {
  const W = 144;
  const H = 38;
  const PAD_X = 2;
  const PAD_T = 4;
  const PAD_B = 4;
  const plotW = W - PAD_X * 2;
  const baseY = H - PAD_B;
  const plotH = baseY - PAD_T;

  const valid = ride.points.filter(
    (p) => typeof p.elevationM === 'number' && Number.isFinite(p.elevationM),
  );

  if (valid.length < 2) {
    const midY = (PAD_T + baseY) / 2;
    return {
      profileLinePath: `M${PAD_X},${midY} L${W - PAD_X},${midY}`,
      profileAreaPath: `M${PAD_X},${midY} L${W - PAD_X},${midY} L${W - PAD_X},${baseY} L${PAD_X},${baseY} Z`,
      minEleM: 0,
      maxEleM: 0,
    };
  }

  const maxSamples = 44;
  const sampled: typeof valid = [];
  if (valid.length <= maxSamples) {
    sampled.push(...valid);
  } else {
    for (let i = 0; i < maxSamples; i++) {
      const idx = Math.round((i / (maxSamples - 1)) * (valid.length - 1));
      sampled.push(valid[idx]);
    }
  }

  let minEle = Infinity;
  let maxEle = -Infinity;
  for (const p of sampled) {
    const ele = p.elevationM!;
    if (ele < minEle) minEle = ele;
    if (ele > maxEle) maxEle = ele;
  }

  const rawSpan = maxEle - minEle;
  const span = Math.max(35, rawSpan);
  const baseEle = rawSpan < 35 ? minEle - (35 - rawSpan) / 2 : minEle;

  const firstDist = sampled[0].distanceM;
  const lastDist = sampled[sampled.length - 1].distanceM;
  const distSpan = lastDist - firstDist;

  const coords = sampled.map((p, idx) => {
    const rx =
      distSpan > 10 ? (p.distanceM - firstDist) / distSpan : idx / (sampled.length - 1);
    const ry = clamp((p.elevationM! - baseEle) / span, 0, 1);
    const x = PAD_X + rx * plotW;
    const y = baseY - ry * plotH;
    return { x, y };
  });

  const linePath = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${coords[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;

  return {
    profileLinePath: linePath,
    profileAreaPath: areaPath,
    minEleM: Math.round(minEle),
    maxEleM: Math.round(maxEle),
  };
}

function buildTopStages(rides: Ride[]): TopStageItem[] {
  if (rides.length === 0) return [];
  const scored = [...rides].sort((a, b) => {
    const scoreA =
      (a.summary.tss ?? 0) + a.summary.elevationGainM * 0.08 + a.summary.distanceKm * 0.6;
    const scoreB =
      (b.summary.tss ?? 0) + b.summary.elevationGainM * 0.08 + b.summary.distanceKm * 0.6;
    return scoreB - scoreA;
  });

  return scored.slice(0, 3).map((ride, idx) => {
    const parsed = parseRideDateLocal(ride.dateIso);
    const profile = buildMiniProfilePaths(ride);
    return {
      rank: idx + 1,
      ride,
      dateLabel: parsed ? formatShortDayMonth(parsed) : '—',
      terrainLabel: getTerrainLabel(classifyRideTerrain(ride)),
      ...profile,
    };
  });
}

function buildSeasonRecords(rides: Ride[], settings: AthleteSettings): SeasonRecord[] {
  if (rides.length === 0) return [];

  const fmtDate = (ride: Ride) => {
    const parsed = parseRideDateLocal(ride.dateIso);
    return parsed ? formatShortDayMonth(parsed) : '—';
  };

  const longest = [...rides].sort((a, b) => b.summary.distanceKm - a.summary.distanceKm)[0];
  const mostClimbed = [...rides].sort(
    (a, b) => b.summary.elevationGainM - a.summary.elevationGainM,
  )[0];
  const highestTss = [...rides].sort(
    (a, b) => (b.summary.tss ?? -1) - (a.summary.tss ?? -1),
  )[0];
  const fastest = [...rides].sort((a, b) => b.summary.avgSpeedKmh - a.summary.avgSpeedKmh)[0];

  const records: SeasonRecord[] = [
    {
      id: 'longest',
      label: 'Etapa más larga',
      valueText: `${longest.summary.distanceKm.toFixed(1)} km`,
      subValue: formatDurationHm(longest.summary.movingTimeSec),
      rideName: longest.name,
      dateLabel: fmtDate(longest),
      tone: 'cobalt',
    },
    {
      id: 'climb',
      label: 'Mayor desnivel+',
      valueText: `+${formatNumberEs(Math.round(mostClimbed.summary.elevationGainM))} m`,
      subValue:
        mostClimbed.summary.distanceKm > 0
          ? `${(mostClimbed.summary.elevationGainM / mostClimbed.summary.distanceKm).toFixed(1)} m/km`
          : undefined,
      rideName: mostClimbed.name,
      dateLabel: fmtDate(mostClimbed),
      tone: 'ochre',
    },
    {
      id: 'tss',
      label: 'Mayor carga TSS',
      valueText:
        highestTss.summary.tss !== undefined ? `${Math.round(highestTss.summary.tss)} TSS` : '—',
      subValue:
        settings.hasPowerMeter && highestTss.summary.intensityFactor !== undefined
          ? `IF ${highestTss.summary.intensityFactor.toFixed(2)}`
          : highestTss.summary.avgHrBpm !== undefined
            ? `${Math.round(highestTss.summary.avgHrBpm)} ppm med.`
            : undefined,
      rideName: highestTss.name,
      dateLabel: fmtDate(highestTss),
      tone: 'ink',
    },
    {
      id: 'speed',
      label: 'Mejor velocidad media',
      valueText: `${fastest.summary.avgSpeedKmh.toFixed(1)} km/h`,
      subValue: `${fastest.summary.distanceKm.toFixed(1)} km`,
      rideName: fastest.name,
      dateLabel: fmtDate(fastest),
      tone: 'pine',
    },
  ];

  if (settings.hasPowerMeter) {
    const withPower = rides.filter(
      (r) =>
        typeof r.summary.maxPowerW === 'number' || typeof r.summary.normalizedPowerW === 'number',
    );
    const bestPowerRide =
      withPower.sort(
        (a, b) =>
          (b.summary.maxPowerW ?? b.summary.normalizedPowerW ?? 0) -
          (a.summary.maxPowerW ?? a.summary.normalizedPowerW ?? 0),
      )[0] ?? rides[0];
    const peakW = bestPowerRide.summary.maxPowerW ?? bestPowerRide.summary.normalizedPowerW;
    const safeWeight = Math.max(35, settings.weightKg);

    records.push({
      id: 'power-peak',
      label: bestPowerRide.summary.maxPowerW !== undefined ? 'Pico de potencia' : 'Mejor potencia NP',
      valueText: peakW !== undefined ? `${Math.round(peakW)} W` : '—',
      subValue:
        peakW !== undefined ? `${(peakW / safeWeight).toFixed(2)} W/kg` : 'Sin datos de potencia',
      rideName: bestPowerRide.name,
      dateLabel: fmtDate(bestPowerRide),
      tone: 'cobalt',
    });
  } else {
    const withHr = rides.filter(
      (r) => typeof r.summary.maxHrBpm === 'number' || typeof r.summary.avgHrBpm === 'number',
    );
    const bestHrRide =
      withHr.sort(
        (a, b) =>
          (b.summary.maxHrBpm ?? b.summary.avgHrBpm ?? 0) -
          (a.summary.maxHrBpm ?? a.summary.avgHrBpm ?? 0),
      )[0] ?? rides[0];
    const peakHr = bestHrRide.summary.maxHrBpm ?? bestHrRide.summary.avgHrBpm;
    const safeMaxHr = Math.max(110, settings.maxHrBpm);

    records.push({
      id: 'hr-peak',
      label: 'Pulso máximo',
      valueText: peakHr !== undefined ? `${Math.round(peakHr)} ppm` : '—',
      subValue:
        peakHr !== undefined
          ? `${Math.round((peakHr / safeMaxHr) * 100)}% FC máx`
          : 'Sin datos de FC',
      rideName: bestHrRide.name,
      dateLabel: fmtDate(bestHrRide),
      tone: 'crimson',
    });
  }

  return records;
}

function buildAnnualProgress(
  rides: Ride[],
  settings: AthleteSettings,
  today: Date,
): AnnualProgress {
  const year = today.getFullYear();
  const months: AnnualMonthPoint[] = MONTHS_SHORT_ES.map((label, monthIndex) => ({
    monthIndex,
    label,
    distanceKm: 0,
    elevationGainM: 0,
    movingTimeSec: 0,
    tss: 0,
    ridesCount: 0,
    isCurrentMonth: monthIndex === today.getMonth(),
    isFuture: monthIndex > today.getMonth(),
  }));

  const yearRides: Ride[] = [];
  const activeDays = new Set<string>();

  for (const ride of rides) {
    const parsed = parseRideDateLocal(ride.dateIso);
    if (!parsed || parsed.getFullYear() !== year) continue;
    const month = months[parsed.getMonth()];
    yearRides.push(ride);
    month.ridesCount += 1;
    month.distanceKm = Number((month.distanceKm + ride.summary.distanceKm).toFixed(1));
    month.elevationGainM += Math.round(ride.summary.elevationGainM);
    month.movingTimeSec += Math.round(ride.summary.movingTimeSec);
    month.tss += Math.round(ride.summary.tss ?? 0);
    activeDays.add(formatDayKey(parsed));
  }

  const totalsAgg = months.reduce(
    (acc, m) => ({
      ridesCount: acc.ridesCount + m.ridesCount,
      distanceKm: Number((acc.distanceKm + m.distanceKm).toFixed(1)),
      elevationGainM: acc.elevationGainM + m.elevationGainM,
      movingTimeSec: acc.movingTimeSec + m.movingTimeSec,
      tss: acc.tss + m.tss,
    }),
    { ridesCount: 0, distanceKm: 0, elevationGainM: 0, movingTimeSec: 0, tss: 0 },
  );

  const yearStart = new Date(year, 0, 1);
  const nextYearStart = new Date(year + 1, 0, 1);
  const yearDays = Math.round((nextYearStart.getTime() - yearStart.getTime()) / 86_400_000);
  const elapsedDays = Math.floor((today.getTime() - yearStart.getTime()) / 86_400_000) + 1;
  const elapsedWeeks = Math.max(1, elapsedDays / 7);

  const totals: SeasonTotals = {
    ...totalsAgg,
    avgWeeklyHours: Number((totalsAgg.movingTimeSec / 3600 / elapsedWeeks).toFixed(1)),
    avgRideDistanceKm:
      totalsAgg.ridesCount > 0
        ? Number((totalsAgg.distanceKm / totalsAgg.ridesCount).toFixed(1))
        : 0,
    elevPerKm:
      totalsAgg.distanceKm > 0
        ? Number((totalsAgg.elevationGainM / totalsAgg.distanceKm).toFixed(1))
        : 0,
    activeDaysInRange: activeDays.size,
    everestingPct: Number(((totalsAgg.elevationGainM / 8848) * 100).toFixed(1)),
  };

  return {
    year,
    months,
    totals,
    maxMonthDistanceKm: Math.max(1, ...months.map((m) => m.distanceKm)),
    elapsedPct: Number(((elapsedDays / yearDays) * 100).toFixed(1)),
    activeMonths: months.filter((m) => m.ridesCount > 0).length,
    records: buildSeasonRecords(yearRides, settings),
  };
}

export function getCalibrationLabel(settings: AthleteSettings): string {
  if (settings.hasPowerMeter) {
    return `FTP ${settings.ftpWatts} W · ${getPowerZoneMethodLabel(settings.powerZoneMethod)}`;
  }
  const lthr = settings.lthrBpm ?? Math.round(settings.maxHrBpm * 0.88);
  return `FC máx ${settings.maxHrBpm} · LTHR ${lthr} ppm · ${getHrZoneMethodLabel(settings.hrZoneMethod)}`;
}

export function computeSeasonDataset(
  rides: Ride[],
  settings: AthleteSettings,
  range: SeasonRange,
  preferredZoneMode: 'power' | 'hr',
): SeasonDataset {
  const today = startOfDay(new Date());
  const todayKey = formatDayKey(today);
  const currentMonday = getMondayStart(today);

  // Map rides by local YYYY-MM-DD
  const ridesByDay = new Map<string, Ride[]>();
  let earliestDate: Date | null = null;

  for (const ride of rides) {
    const parsed = parseRideDateLocal(ride.dateIso);
    if (!parsed) continue;
    const day = startOfDay(parsed);
    if (!earliestDate || day < earliestDate) {
      earliestDate = day;
    }
    const key = formatDayKey(day);
    const list = ridesByDay.get(key) ?? [];
    list.push(ride);
    ridesByDay.set(key, list);
  }

  // Detect physiological channels across rides
  const hasPowerData =
    settings.hasPowerMeter &&
    rides.some(
      (r) =>
        typeof r.summary.avgPowerW === 'number' ||
        r.points.some((p) => typeof p.powerW === 'number' && p.powerW > 0),
    );
  const hasHrData = rides.some(
    (r) =>
      typeof r.summary.avgHrBpm === 'number' ||
      r.points.some((p) => typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0),
  );

  const zoneModeUsed: 'power' | 'hr' = !settings.hasPowerMeter
    ? 'hr'
    : preferredZoneMode === 'power' && hasPowerData
      ? 'power'
      : preferredZoneMode === 'hr' && hasHrData
        ? 'hr'
        : hasPowerData
          ? 'power'
          : 'hr';

  const canToggleZones = settings.hasPowerMeter && hasPowerData && hasHrData;
  const zoneModeSubtitle =
    zoneModeUsed === 'power'
      ? `Potencia · ${getPowerZoneMethodLabel(settings.powerZoneMethod)} (FTP ${settings.ftpWatts} W)`
      : `Frecuencia cardíaca · ${getHrZoneMethodLabel(settings.hrZoneMethod)}`;

  // 1. PMC visible window (42–180 days) with 42+ day warmup
  let visibleDaysCount = 42;
  if (range === '8w') visibleDaysCount = 56;
  else if (range === '12w') visibleDaysCount = 84;
  else if (range === 'all') {
    const daysSinceOldest = earliestDate
      ? Math.round((today.getTime() - earliestDate.getTime()) / 86_400_000) + 1
      : 90;
    visibleDaysCount = clamp(Math.max(90, daysSinceOldest + 7), 42, 180);
  }

  const firstVisibleDay = addDays(today, -(visibleDaysCount - 1));
  const defaultWarmupStart = addDays(firstVisibleDay, -42);
  let warmupStart = defaultWarmupStart;
  if (earliestDate && earliestDate < defaultWarmupStart) {
    const minCap = addDays(today, -365);
    warmupStart = earliestDate > minCap ? earliestDate : minCap;
  }

  const totalSimDays =
    Math.round((today.getTime() - warmupStart.getTime()) / 86_400_000) + 1;

  let ctl = 0;
  let atl = 0;
  const pmcDays: PmcDayPoint[] = [];

  for (let i = 0; i < totalSimDays; i++) {
    const day = addDays(warmupStart, i);
    const key = formatDayKey(day);
    const dayRides = ridesByDay.get(key) ?? [];
    const dayTss = dayRides.reduce((sum, r) => sum + Math.round(r.summary.tss ?? 0), 0);

    ctl = ctl + (dayTss - ctl) / 42;
    atl = atl + (dayTss - atl) / 7;
    const tsb = ctl - atl;

    if (day >= firstVisibleDay) {
      const acRatio = ctl >= 0.5 ? Number((atl / ctl).toFixed(2)) : null;
      pmcDays.push({
        dateIso: key,
        label: formatShortDayMonth(day),
        fullDateLabel: day.toLocaleDateString('es-ES', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
        }),
        dayTss,
        ctl: Number(ctl.toFixed(1)),
        atl: Number(atl.toFixed(1)),
        tsb: Number(tsb.toFixed(1)),
        acRatio,
        rides: dayRides,
      });
    }
  }

  const latestPmc: PmcDayPoint = pmcDays[pmcDays.length - 1] ?? {
    dateIso: todayKey,
    label: formatShortDayMonth(today),
    fullDateLabel: 'Hoy',
    dayTss: 0,
    ctl: 0,
    atl: 0,
    tsb: 0,
    acRatio: null,
    rides: [],
  };

  const sevenDaysAgoPmc = pmcDays[Math.max(0, pmcDays.length - 8)] ?? latestPmc;
  const rampRatePerWeek = Number((latestPmc.ctl - sevenDaysAgoPmc.ctl).toFixed(1));
  const acRatio = latestPmc.acRatio;
  const acStatusLabel = getAcStatusLabel(
    latestPmc.ctl,
    latestPmc.atl,
    acRatio,
    rides.length,
  );
  const formZone = getFormZoneInfo(latestPmc.tsb);
  const formSpectrumPct = getTsbSpectrumPct(latestPmc.tsb);
  const naturalDiagnosis = buildNaturalDiagnosis(latestPmc, rampRatePerWeek, rides.length);

  // 2. Weekly buckets (selected range & guaranteed 6w calendar)
  let weekCount = 4;
  if (range === '8w') weekCount = 8;
  else if (range === '12w') weekCount = 12;
  else if (range === 'all') {
    if (earliestDate) {
      const oldestMon = getMondayStart(earliestDate);
      const diffW =
        Math.round((currentMonday.getTime() - oldestMon.getTime()) / (7 * 86_400_000)) + 1;
      weekCount = clamp(diffW, 4, 24);
    } else {
      weekCount = 8;
    }
  }

  const buildWeeksWindow = (count: number): WeeklyBucket[] => {
    const out: WeeklyBucket[] = [];
    for (let w = count - 1; w >= 0; w--) {
      const startDate = addDays(currentMonday, -w * 7);
      const endDate = addDays(startDate, 6);
      const days: TrainingLogDay[] = [];
      const weekRides: Ride[] = [];
      let distanceKm = 0;
      let elevationGainM = 0;
      let movingTimeSec = 0;
      let tss = 0;

      for (let d = 0; d < 7; d++) {
        const dayDate = addDays(startDate, d);
        const key = formatDayKey(dayDate);
        const dayRides = ridesByDay.get(key) ?? [];
        const dayTss = dayRides.reduce((s, r) => s + Math.round(r.summary.tss ?? 0), 0);
        const dayDur = dayRides.reduce((s, r) => s + Math.round(r.summary.movingTimeSec), 0);
        const dayDist = Number(
          dayRides.reduce((s, r) => s + r.summary.distanceKm, 0).toFixed(1),
        );
        const dayEle = dayRides.reduce((s, r) => s + Math.round(r.summary.elevationGainM), 0);

        weekRides.push(...dayRides);
        distanceKm = Number((distanceKm + dayDist).toFixed(1));
        elevationGainM += dayEle;
        movingTimeSec += dayDur;
        tss += dayTss;

        days.push({
          dateIso: key,
          dayOfMonth: dayDate.getDate(),
          dayOfWeek: d,
          isToday: key === todayKey,
          isFuture: dayDate > today,
          rides: dayRides,
          totalTss: dayTss,
          totalDurationSec: dayDur,
          totalDistanceKm: dayDist,
          totalElevationM: dayEle,
          intensityLevel: computeDayIntensityLevel(dayRides, dayTss, settings),
        });
      }

      out.push({
        weekKey: formatDayKey(startDate),
        startDate,
        endDate,
        weekLabel: formatShortDayMonth(startDate),
        weekRangeLabel: formatWeekRangeLabel(startDate, endDate),
        isCurrentWeek: w === 0,
        ridesCount: weekRides.length,
        distanceKm,
        elevationGainM,
        movingTimeSec,
        tss,
        rides: weekRides,
        days,
        zones: aggregateZonesForRides(weekRides, settings, zoneModeUsed),
      });
    }
    return out;
  };

  const weeks = buildWeeksWindow(weekCount);
  const weeksDesc = [...weeks].reverse();
  const calendar6w = weekCount === 6 ? weeks : buildWeeksWindow(6);

  // 3. Totals over the selected range
  const rangeRides = weeks.flatMap((w) => w.rides);
  const activeDaysInRange = weeks.reduce(
    (sum, w) => sum + w.days.filter((d) => d.rides.length > 0).length,
    0,
  );
  const totalsAgg = weeks.reduce(
    (acc, w) => ({
      ridesCount: acc.ridesCount + w.ridesCount,
      distanceKm: Number((acc.distanceKm + w.distanceKm).toFixed(1)),
      elevationGainM: acc.elevationGainM + w.elevationGainM,
      movingTimeSec: acc.movingTimeSec + w.movingTimeSec,
      tss: acc.tss + w.tss,
    }),
    { ridesCount: 0, distanceKm: 0, elevationGainM: 0, movingTimeSec: 0, tss: 0 },
  );

  const totals: SeasonTotals = {
    ...totalsAgg,
    avgWeeklyHours:
      weeks.length > 0 ? Number((totalsAgg.movingTimeSec / 3600 / weeks.length).toFixed(1)) : 0,
    avgRideDistanceKm:
      totalsAgg.ridesCount > 0
        ? Number((totalsAgg.distanceKm / totalsAgg.ridesCount).toFixed(1))
        : 0,
    elevPerKm:
      totalsAgg.distanceKm > 0
        ? Number((totalsAgg.elevationGainM / totalsAgg.distanceKm).toFixed(1))
        : 0,
    activeDaysInRange,
    everestingPct: Number(((totalsAgg.elevationGainM / 8848) * 100).toFixed(1)),
  };

  // 4. Active weekly streak (looking back across up to 52 weeks)
  const hasWeekActivity = (mondayDate: Date): boolean => {
    for (let d = 0; d < 7; d++) {
      const key = formatDayKey(addDays(mondayDate, d));
      if ((ridesByDay.get(key)?.length ?? 0) > 0) return true;
    }
    return false;
  };

  let activeWeekStreak = 0;
  let cursorWeekOffset = hasWeekActivity(currentMonday) ? 0 : 1;
  while (cursorWeekOffset < 52) {
    const mon = addDays(currentMonday, -cursorWeekOffset * 7);
    if (!hasWeekActivity(mon)) break;
    activeWeekStreak += 1;
    cursorWeekOffset += 1;
  }

  // 5. Fallback rides slice when range has 0 rides so records/zones/topStages stay helpful
  const effectiveRides = rangeRides.length > 0 ? rangeRides : rides;

  const seasonZones = aggregateZonesForRides(effectiveRides, settings, zoneModeUsed);
  const records = buildSeasonRecords(effectiveRides, settings);
  const terrain = computeTerrainDistribution(effectiveRides);
  const topStages = buildTopStages(effectiveRides);

  // 6. 12-week daily heatmap (Proposal B)
  const heatmapWeeks = weekCount === 12 ? weeks : buildWeeksWindow(12);
  const heatmapDays: HeatmapDay[] = [];
  const monthMarkers: Array<{ weekIndex: number; label: string }> = [];
  let prevMonth = -1;
  let heatmapActiveDays = 0;
  let heatmapTotalRides = 0;

  heatmapWeeks.forEach((w, weekIndex) => {
    const startMonth = w.startDate.getMonth();
    if (startMonth !== prevMonth) {
      monthMarkers.push({ weekIndex, label: MONTHS_SHORT_ES[startMonth] });
      prevMonth = startMonth;
    }
    w.days.forEach((day) => {
      if (day.rides.length > 0) heatmapActiveDays += 1;
      heatmapTotalRides += day.rides.length;
      const dObj = parseRideDateLocal(day.dateIso);
      heatmapDays.push({
        dateIso: day.dateIso,
        label: dObj ? formatShortDayMonth(dObj) : day.dateIso,
        weekIndex,
        dayOfWeek: day.dayOfWeek,
        isToday: day.isToday,
        isFuture: day.isFuture,
        ridesCount: day.rides.length,
        tss: day.totalTss,
        distanceKm: day.totalDistanceKm,
        movingTimeSec: day.totalDurationSec,
        intensityLevel: day.intensityLevel,
        rideNames: day.rides.map((r) => r.name),
      });
    });
  });

  // 7. Annual progress (year-to-date) for the Strava/Garmin proposal
  const annual = buildAnnualProgress(rides, settings, today);

  // 8. Sparklines for Bento KPI cards (6+ points)
  const sparkSource = weeks.length >= 6 ? weeks.slice(-6) : calendar6w;
  const sparklines = {
    distance: sparkSource.map((w) => w.distanceKm),
    elevation: sparkSource.map((w) => w.elevationGainM),
    hours: sparkSource.map((w) => Number((w.movingTimeSec / 3600).toFixed(2))),
    tss: sparkSource.map((w) => w.tss),
  };

  return {
    range,
    rangeLabel: RANGE_LABELS[range],
    pmcDays,
    latestPmc,
    rampRatePerWeek,
    acRatio,
    acStatusLabel,
    formZone,
    formSpectrumPct,
    naturalDiagnosis,
    weeks,
    weeksDesc,
    calendar6w,
    totals,
    activeWeekStreak,
    hasPowerData,
    hasHrData,
    canToggleZones,
    zoneModeUsed,
    zoneModeSubtitle,
    seasonZones,
    records,
    terrain,
    heatmap12w: {
      days: heatmapDays,
      monthMarkers,
      activeDaysCount: heatmapActiveDays,
      totalRidesCount: heatmapTotalRides,
    },
    topStages,
    annual,
    sparklines,
    calibrationLabel: getCalibrationLabel(settings),
  };
}
