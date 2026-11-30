import { useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  CalendarDays,
  Flame,
  Gauge,
  Mountain,
  Route,
  TrendingUp,
} from 'lucide-react';
import {
  computeSeasonDataset,
  FORM_ZONES,
  formatCompactHours,
  formatDurationHm,
  formatNumberEs,
  getFormZoneInfo,
  PmcDayPoint,
  SeasonDataset,
  SeasonProposal,
  SeasonRange,
  TrainingLogDay,
  WeeklyBucket,
} from '../lib/seasonAnalytics';
import { AthleteSettings, Ride } from '../types/ride';
import './SeasonView.css';

interface SeasonViewProps {
  rides: Ride[];
  settings: AthleteSettings;
}

const PROPOSAL_OPTIONS: Array<{
  id: SeasonProposal;
  letter: string;
  label: string;
  hint: string;
}> = [
  {
    id: 'intervals',
    letter: 'A',
    label: 'TrainingPeaks',
    hint: 'Curva CTL/ATL/TSB y resumen semanal',
  },
  {
    id: 'training-log',
    letter: 'B',
    label: 'intervals.icu',
    hint: 'Calendario de carga y tablas densas',
  },
  {
    id: 'bento',
    letter: 'C',
    label: 'Strava · Garmin',
    hint: 'Totales, progreso anual y récords',
  },
];

const RANGE_OPTIONS: Array<{ id: SeasonRange; label: string }> = [
  { id: '4w', label: '4S' },
  { id: '8w', label: '8S' },
  { id: '12w', label: '12S' },
  { id: 'all', label: 'Todo' },
];

const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

type BubbleMetric = 'duration' | 'tss' | 'distance';
type BentoChartMetric = 'distance' | 'elevation' | 'time' | 'tss' | 'form';

function getIntensityColor(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 4:
      return '#1B5E9E';
    case 3:
      return '#3E7AA6';
    case 2:
      return '#7FA6C6';
    case 1:
      return '#BFD3E4';
    default:
      return '#EFF2EC';
  }
}

function getIntensityTextColor(level: 0 | 1 | 2 | 3 | 4): string {
  return level <= 2 ? '#123A5C' : '#FFFFFF';
}

function getHeatmapColor(level: 0 | 1 | 2 | 3 | 4): string {
  switch (level) {
    case 4:
      return '#1B5E9E';
    case 3:
      return '#3E7AA6';
    case 2:
      return '#7FA6C6';
    case 1:
      return '#BFD3E4';
    default:
      return '#EFF2EC';
  }
}

function formatLocalDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatBubbleLabel(day: TrainingLogDay, metric: BubbleMetric): string {
  if (metric === 'tss') {
    return `${day.totalTss}`;
  }
  if (metric === 'distance') {
    return day.totalDistanceKm >= 100
      ? `${Math.round(day.totalDistanceKm)}k`
      : `${day.totalDistanceKm.toFixed(0)}k`;
  }
  const mins = Math.round(day.totalDurationSec / 60);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h${m > 0 ? String(m).padStart(2, '0') : ''}`;
  }
  return `${Math.max(1, mins)}m`;
}

function getBubbleValue(day: TrainingLogDay, metric: BubbleMetric): number {
  if (metric === 'tss') return Math.max(1, day.totalTss);
  if (metric === 'distance') return Math.max(1, day.totalDistanceKm);
  return Math.max(60, day.totalDurationSec);
}

function formatDateBadgeEs(dateIso: string): string {
  const parts = dateIso.split('-').map(Number);
  if (parts.length !== 3) return dateIso;
  const d = new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0);
  return d.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

function getRampTone(rampRate: number): 'positive' | 'high' | 'negative' | 'neutral' {
  if (rampRate > 7) return 'high';
  if (rampRate >= 0.5) return 'positive';
  if (rampRate <= -1.5) return 'negative';
  return 'neutral';
}

/* ============================================================================
   Main View
   ============================================================================ */

export function SeasonView({ rides, settings }: SeasonViewProps) {
  const [proposal, setProposal] = useState<SeasonProposal>('intervals');
  const [range, setRange] = useState<SeasonRange>('12w');
  const [preferredZoneMode, setPreferredZoneMode] = useState<'power' | 'hr'>('power');

  const dataset = useMemo(
    () => computeSeasonDataset(rides, settings, range, preferredZoneMode),
    [rides, settings, range, preferredZoneMode],
  );

  const activeProposal = PROPOSAL_OPTIONS.find((opt) => opt.id === proposal) ?? PROPOSAL_OPTIONS[0];

  return (
    <div className="sv-root">
      <div className="sv-toolbar panel">
        <div className="sv-toolbar-left">
          <div className="sv-proposal-tabs" role="tablist" aria-label="Variantes visuales de Temporada">
            {PROPOSAL_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={proposal === opt.id}
                className={`sv-proposal-tab ${proposal === opt.id ? 'is-active' : ''}`}
                onClick={() => setProposal(opt.id)}
                title={`Variante ${opt.letter} · ${opt.label}`}
                aria-label={`Variante ${opt.letter}: ${opt.label}`}
              >
                {opt.letter}
              </button>
            ))}
          </div>
          <span className="sv-proposal-caption">
            <strong>{activeProposal.label}</strong>
            <span>·</span>
            {activeProposal.hint}
          </span>
        </div>

        <div className="sv-toolbar-right">
          <span className="sv-cal-chip mono" title="Calibración fisiológica activa">
            {dataset.calibrationLabel}
          </span>

          <div className="sv-range-switch" role="group" aria-label="Rango temporal">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={range === opt.id}
                className={`sv-range-btn ${range === opt.id ? 'is-active' : ''}`}
                onClick={() => setRange(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {rides.length === 0 ? (
        <section className="sv-empty panel">
          <div className="sv-empty-icon" aria-hidden="true">
            <Mountain size={22} />
          </div>
          <h2>Sin salidas para analizar la temporada</h2>
          <p>
            Sube archivos .FIT o .GPX o importa actividades desde Strava para construir tu curva
            CTL/ATL/TSB, zonas acumuladas y diario de entrenamiento.
          </p>
        </section>
      ) : proposal === 'intervals' ? (
        <ProposalAIntervals
          dataset={dataset}
          settings={settings}
          totalRidesCount={rides.length}
          onChangeZoneMode={setPreferredZoneMode}
        />
      ) : proposal === 'training-log' ? (
        <ProposalBTrainingLog dataset={dataset} settings={settings} />
      ) : (
        <ProposalCBentoEditorial
          dataset={dataset}
          onChangeZoneMode={setPreferredZoneMode}
        />
      )}
    </div>
  );
}

/* ============================================================================
   Propuesta A — Intervals Pro (Laboratorio de Carga)
   ============================================================================ */

const PMC_A_W = 1060;
const PMC_A_H = 194;
const PMC_A_PAD_L = 40;
const PMC_A_PAD_R = 54;
const PMC_A_PAD_T = 14;
const PMC_A_PAD_B = 24;
const PMC_A_PLOT_W = PMC_A_W - PMC_A_PAD_L - PMC_A_PAD_R;
const PMC_A_PLOT_H = PMC_A_H - PMC_A_PAD_T - PMC_A_PAD_B;

const STACK_W = 580;
const STACK_H = 156;
const STACK_PAD_L = 38;
const STACK_PAD_R = 12;
const STACK_PAD_T = 18;
const STACK_PAD_B = 24;
const STACK_PLOT_W = STACK_W - STACK_PAD_L - STACK_PAD_R;
const STACK_PLOT_H = STACK_H - STACK_PAD_T - STACK_PAD_B;

function ProposalAIntervals({
  dataset,
  settings,
  totalRidesCount,
  onChangeZoneMode,
}: {
  dataset: SeasonDataset;
  settings: AthleteSettings;
  totalRidesCount: number;
  onChangeZoneMode: (mode: 'power' | 'hr') => void;
}) {
  const [hoveredPmcIdx, setHoveredPmcIdx] = useState<number | null>(null);
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);

  const { pmcDays, latestPmc, rampRatePerWeek, acRatio, acStatusLabel, formZone, formSpectrumPct } =
    dataset;

  const activeDay: PmcDayPoint =
    hoveredPmcIdx !== null && pmcDays[hoveredPmcIdx] ? pmcDays[hoveredPmcIdx] : latestPmc;

  const rampTone = getRampTone(rampRatePerWeek);

  // Build PMC scales & TSB background zone bands
  const pmcChart = useMemo(() => {
    let minVal = -14;
    let maxVal = 18;
    let maxDayTss = 60;

    for (const d of pmcDays) {
      minVal = Math.min(minVal, d.ctl, d.atl, d.tsb);
      maxVal = Math.max(maxVal, d.ctl, d.atl, d.tsb);
      if (d.dayTss > maxDayTss) maxDayTss = d.dayTss;
    }

    const minY = Math.floor((minVal - 3) / 5) * 5;
    const maxY = Math.ceil((maxVal + 5) / 5) * 5;
    const spanY = Math.max(20, maxY - minY);
    const tssCeiling = Math.max(80, Math.ceil(maxDayTss / 50) * 50);

    const xOf = (idx: number) =>
      PMC_A_PAD_L + (pmcDays.length > 1 ? (idx / (pmcDays.length - 1)) * PMC_A_PLOT_W : 0);
    const yOf = (val: number) =>
      PMC_A_PAD_T + PMC_A_PLOT_H - ((val - minY) / spanY) * PMC_A_PLOT_H;
    const yTssTop = (tss: number) => {
      const h = (tss / tssCeiling) * (PMC_A_PLOT_H * 0.42);
      return PMC_A_PAD_T + PMC_A_PLOT_H - h;
    };

    const buildLine = (pick: (d: PmcDayPoint) => number) =>
      pmcDays
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pick(d)).toFixed(1)}`)
        .join(' ');

    const zeroY = yOf(0);
    const tsbPath = buildLine((d) => d.tsb);
    const tsbArea =
      pmcDays.length > 1
        ? `${tsbPath} L${xOf(pmcDays.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`
        : '';

    // Form bands clipped to [minY, maxY]
    const bandDefs = [
      { label: 'Transición', low: 25, high: 999, fill: 'rgba(201, 122, 22, 0.05)', text: '#9A5B0B' },
      { label: 'Fresco', low: 5, high: 25, fill: 'rgba(27, 94, 158, 0.055)', text: '#1B5E9E' },
      { label: 'Zona gris', low: -10, high: 5, fill: 'rgba(90, 100, 110, 0.035)', text: '#5A646E' },
      { label: 'Óptimo', low: -30, high: -10, fill: 'rgba(45, 125, 95, 0.065)', text: '#2D7D5F' },
      { label: 'Riesgo', low: -999, high: -30, fill: 'rgba(200, 62, 59, 0.06)', text: '#C83E3B' },
    ];

    const bands = bandDefs
      .map((b) => {
        const clampedLow = Math.max(minY, b.low);
        const clampedHigh = Math.min(maxY, b.high);
        if (clampedHigh <= clampedLow) return null;
        const yTop = yOf(clampedHigh);
        const yBottom = yOf(clampedLow);
        return {
          label: b.label,
          y: yTop,
          height: yBottom - yTop,
          fill: b.fill,
          textColor: b.text,
        };
      })
      .filter((b): b is NonNullable<typeof b> => b !== null);

    // Y ticks (rounded clean steps)
    const step = spanY > 65 ? 20 : spanY > 35 ? 10 : 5;
    const yTicks: number[] = [];
    for (let v = Math.ceil(minY / step) * step; v <= maxY; v += step) {
      yTicks.push(v);
    }
    if (!yTicks.includes(0) && minY < 0 && maxY > 0) {
      yTicks.push(0);
      yTicks.sort((a, b) => a - b);
    }

    // X ticks (roughly 6-7 evenly spaced labels)
    const tickCount = Math.min(7, pmcDays.length);
    const xTickIndices: number[] = [];
    for (let i = 0; i < tickCount; i++) {
      const idx = Math.round((i / Math.max(1, tickCount - 1)) * (pmcDays.length - 1));
      if (!xTickIndices.includes(idx)) xTickIndices.push(idx);
    }

    return {
      minY,
      maxY,
      tssCeiling,
      zeroY,
      xOf,
      yOf,
      yTssTop,
      ctlPath: buildLine((d) => d.ctl),
      atlPath: buildLine((d) => d.atl),
      tsbPath,
      tsbArea,
      bands,
      yTicks,
      xTickIndices,
    };
  }, [pmcDays]);

  // Stacked weekly zones scaling
  const stackScale = useMemo(() => {
    const maxSec = Math.max(
      3600,
      ...dataset.weeks.map((w) => w.zones.reduce((sum, z) => sum + z.seconds, 0)),
    );
    const maxHours = Math.max(2, Math.ceil(maxSec / 3600));
    return {
      maxHours,
      maxSec: maxHours * 3600,
    };
  }, [dataset.weeks]);

  const activeWeek: WeeklyBucket | null =
    hoveredWeekIdx !== null && dataset.weeks[hoveredWeekIdx] ? dataset.weeks[hoveredWeekIdx] : null;

  const hoverDay = hoveredPmcIdx !== null ? pmcDays[hoveredPmcIdx] : null;
  const hoverX = hoveredPmcIdx !== null ? pmcChart.xOf(hoveredPmcIdx) : 0;
  const tooltipLeftSide = hoverX > PMC_A_W - 250;

  const weeklySummary = useMemo(() => {
    const pmcByDate = new Map(pmcDays.map((day) => [day.dateIso, day]));
    return dataset.weeksDesc.map((week) => {
      const endKey = formatLocalDayKey(week.endDate);
      const endPmc = pmcByDate.get(endKey) ?? null;
      return { week, endPmc };
    });
  }, [dataset.weeksDesc, pmcDays]);

  return (
    <div className="sv-a-layout">
      {/* Hero Form Spectrum + 4 KPI cells */}
      <section className="sv-a-hero panel" aria-label="Estado de forma y carga aguda-crónica">
        <div className="sv-a-spectrum-col">
          <div className="sv-a-spectrum-top">
            <div>
              <h2 className="sv-card-title">Estado de forma (TSB)</h2>
              <p className="sv-card-sub">{formZone.shortNote}</p>
            </div>
            <span
              className="sv-a-form-badge"
              style={{
                backgroundColor: formZone.tint,
                color: formZone.color,
                borderColor: `${formZone.color}44`,
              }}
            >
              {formZone.label} · {latestPmc.tsb >= 0 ? '+' : ''}
              {latestPmc.tsb.toFixed(1)}
            </span>
          </div>

          <div className="sv-a-spectrum-wrap">
            <div className="sv-a-spectrum-track" aria-hidden="true">
              {FORM_ZONES.map((z) => (
                <div
                  key={z.id}
                  className={`sv-a-spectrum-seg ${z.id === formZone.id ? 'is-current' : ''}`}
                  style={{
                    backgroundColor: z.color,
                    opacity: z.id === formZone.id ? 1 : 0.32,
                  }}
                />
              ))}
              <div
                className="sv-a-spectrum-pin"
                style={{ left: `${formSpectrumPct}%` }}
                title={`TSB ${latestPmc.tsb >= 0 ? '+' : ''}${latestPmc.tsb.toFixed(1)} (${formZone.label})`}
              >
                <span className="sv-a-spectrum-pin-dot" />
              </div>
            </div>
            <div className="sv-a-spectrum-labels">
              {FORM_ZONES.map((z) => (
                <div
                  key={z.id}
                  className={`sv-a-spectrum-label ${z.id === formZone.id ? 'is-current' : ''}`}
                >
                  <span>{z.label}</span>
                  <span className="mono">{z.rangeText}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="sv-a-kpi-strip tabular-nums">
          <div className="sv-a-kpi-cell">
            <span className="sv-a-kpi-name">Aptitud (CTL)</span>
            <div className="sv-a-kpi-main">
              <strong className="mono is-cobalt">{latestPmc.ctl.toFixed(1)}</strong>
              <span className={`sv-a-ramp-pill is-${rampTone} mono`}>
                {rampRatePerWeek >= 0 ? '+' : ''}
                {rampRatePerWeek.toFixed(1)}/sem
              </span>
            </div>
            <span className="sv-a-kpi-foot">Carga crónica 42 días</span>
          </div>

          <div className="sv-a-kpi-cell">
            <span className="sv-a-kpi-name">Fatiga (ATL)</span>
            <div className="sv-a-kpi-main">
              <strong className="mono is-crimson">{latestPmc.atl.toFixed(1)}</strong>
            </div>
            <span className="sv-a-kpi-foot">Carga aguda 7 días</span>
          </div>

          <div className="sv-a-kpi-cell">
            <span className="sv-a-kpi-name">Forma (TSB)</span>
            <div className="sv-a-kpi-main">
              <strong className="mono" style={{ color: formZone.color }}>
                {latestPmc.tsb >= 0 ? '+' : ''}
                {latestPmc.tsb.toFixed(1)}
              </strong>
            </div>
            <span className="sv-a-kpi-foot">{formZone.label}</span>
          </div>

          <div className="sv-a-kpi-cell">
            <span className="sv-a-kpi-name">Ratio A:C</span>
            <div className="sv-a-kpi-main">
              <strong className="mono">{acRatio !== null ? acRatio.toFixed(2) : '—'}</strong>
              <span className="sv-a-ac-pill">{acStatusLabel}</span>
            </div>
            <span className="sv-a-kpi-foot">Aguda ÷ Crónica</span>
          </div>
        </div>
      </section>

      {/* Full-width PMC Chart */}
      <section className="sv-a-pmc-card panel" aria-label="Gráfico de rendimiento PMC">
        <div className="sv-card-header">
          <div className="sv-card-header-left">
            <TrendingUp size={15} className="sv-icon-cobalt" aria-hidden="true" />
            <h2 className="sv-card-title">Curva de carga PMC · {pmcDays.length} días</h2>
          </div>

          <div className="sv-pmc-readout tabular-nums">
            <span className="sv-pmc-date">{activeDay.fullDateLabel}</span>
            {activeDay.dayTss > 0 && (
              <span className="sv-pmc-pill">
                TSS <strong>{activeDay.dayTss}</strong>
              </span>
            )}
            <span className="is-cobalt">
              CTL <strong className="mono">{activeDay.ctl.toFixed(1)}</strong>
            </span>
            <span className="is-crimson">
              ATL <strong className="mono">{activeDay.atl.toFixed(1)}</strong>
            </span>
            <span className="is-pine">
              TSB{' '}
              <strong className="mono">
                {activeDay.tsb >= 0 ? '+' : ''}
                {activeDay.tsb.toFixed(1)}
              </strong>
            </span>
            {activeDay.rides.length > 0 && (
              <span className="sv-pmc-ride-name" title={activeDay.rides.map((r) => r.name).join(' · ')}>
                {activeDay.rides.map((r) => r.name).join(' · ')}
              </span>
            )}
          </div>

          <div className="sv-legend">
            <span className="sv-legend-item">
              <span className="sv-swatch is-cobalt" />
              CTL
            </span>
            <span className="sv-legend-item">
              <span className="sv-swatch is-crimson" />
              ATL
            </span>
            <span className="sv-legend-item">
              <span className="sv-swatch is-pine" />
              TSB
            </span>
            <span className="sv-legend-item">
              <span className="sv-swatch is-tss-bar" />
              TSS diario
            </span>
          </div>
        </div>

        <div className="sv-svg-pad">
          <svg
            viewBox={`0 0 ${PMC_A_W} ${PMC_A_H}`}
            className="sv-svg"
            onMouseMove={(e) => {
              if (pmcDays.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const svgX = ((e.clientX - rect.left) / rect.width) * PMC_A_W;
              const ratio = Math.max(0, Math.min(1, (svgX - PMC_A_PAD_L) / PMC_A_PLOT_W));
              setHoveredPmcIdx(Math.round(ratio * (pmcDays.length - 1)));
            }}
            onMouseLeave={() => setHoveredPmcIdx(null)}
          >
            {/* Background TSB form zone bands */}
            {pmcChart.bands.map((band) => (
              <g key={band.label}>
                <rect
                  x={PMC_A_PAD_L}
                  y={band.y}
                  width={PMC_A_PLOT_W}
                  height={band.height}
                  fill={band.fill}
                />
                {band.height >= 16 && (
                  <text
                    x={PMC_A_PAD_L + 8}
                    y={band.y + Math.min(13, band.height / 2 + 3)}
                    className="sv-band-label"
                    fill={band.textColor}
                  >
                    {band.label}
                  </text>
                )}
              </g>
            ))}

            {/* Horizontal grid lines */}
            {pmcChart.yTicks.map((val) => {
              const y = pmcChart.yOf(val);
              return (
                <g key={val}>
                  <line
                    x1={PMC_A_PAD_L}
                    y1={y}
                    x2={PMC_A_PAD_L + PMC_A_PLOT_W}
                    y2={y}
                    stroke={val === 0 ? '#BCC4B6' : '#E6EAE2'}
                    strokeWidth={val === 0 ? 1.2 : 1}
                    strokeDasharray={val === 0 ? '4 3' : undefined}
                  />
                  <text x={PMC_A_PAD_L - 6} y={y + 3} textAnchor="end" className="sv-axis-mono">
                    {val}
                  </text>
                </g>
              );
            })}

            {/* Right TSS axis labels */}
            {[0, Math.round(pmcChart.tssCeiling / 2), pmcChart.tssCeiling].map((tssVal) => {
              const y = pmcChart.yTssTop(tssVal);
              return (
                <text
                  key={tssVal}
                  x={PMC_A_PAD_L + PMC_A_PLOT_W + 6}
                  y={y + 3}
                  textAnchor="start"
                  className="sv-axis-mono"
                >
                  {tssVal > 0 ? `${tssVal} tss` : '0'}
                </text>
              );
            })}

            {/* Daily TSS bars */}
            {pmcDays.map((d, idx) => {
              if (d.dayTss <= 0) return null;
              const x = pmcChart.xOf(idx);
              const barW = Math.max(4, Math.min(11, (PMC_A_PLOT_W / pmcDays.length) * 0.65));
              const topY = pmcChart.yTssTop(d.dayTss);
              const baseY = PMC_A_PAD_T + PMC_A_PLOT_H;
              const isHover = hoveredPmcIdx === idx;
              return (
                <rect
                  key={d.dateIso}
                  x={x - barW / 2}
                  y={topY}
                  width={barW}
                  height={Math.max(2, baseY - topY)}
                  rx="1.5"
                  fill={isHover ? '#1B5E9E' : '#9AA6B2'}
                  opacity={isHover ? 0.55 : 0.34}
                />
              );
            })}

            {/* TSB area + curves */}
            {pmcChart.tsbArea && <path d={pmcChart.tsbArea} fill="rgba(45, 125, 95, 0.12)" />}
            <path d={pmcChart.tsbPath} fill="none" stroke="#2D7D5F" strokeWidth="1.65" />
            <path d={pmcChart.atlPath} fill="none" stroke="#C83E3B" strokeWidth="1.85" />
            <path d={pmcChart.ctlPath} fill="none" stroke="#1B5E9E" strokeWidth="2.4" />

            {/* End markers on today's point */}
            {pmcDays.length > 0 && (
              <g>
                <circle
                  cx={pmcChart.xOf(pmcDays.length - 1)}
                  cy={pmcChart.yOf(latestPmc.ctl)}
                  r="3.2"
                  fill="#1B5E9E"
                />
                <circle
                  cx={pmcChart.xOf(pmcDays.length - 1)}
                  cy={pmcChart.yOf(latestPmc.atl)}
                  r="3"
                  fill="#C83E3B"
                />
                <circle
                  cx={pmcChart.xOf(pmcDays.length - 1)}
                  cy={pmcChart.yOf(latestPmc.tsb)}
                  r="3"
                  fill="#2D7D5F"
                />
              </g>
            )}

            {/* X-axis ticks */}
            {pmcChart.xTickIndices.map((idx) => (
              <text
                key={idx}
                x={pmcChart.xOf(idx)}
                y={PMC_A_PAD_T + PMC_A_PLOT_H + 17}
                textAnchor={
                  idx === 0 ? 'start' : idx === pmcDays.length - 1 ? 'end' : 'middle'
                }
                className="sv-axis-mono"
              >
                {pmcDays[idx].label}
              </text>
            ))}

            {/* Plot baseline */}
            <line
              x1={PMC_A_PAD_L}
              y1={PMC_A_PAD_T + PMC_A_PLOT_H}
              x2={PMC_A_PAD_L + PMC_A_PLOT_W}
              y2={PMC_A_PAD_T + PMC_A_PLOT_H}
              stroke="#CDD3C7"
            />

            {/* Interactive crosshair & tooltip */}
            {hoverDay && hoveredPmcIdx !== null && (
              <g>
                <line
                  x1={hoverX}
                  y1={PMC_A_PAD_T}
                  x2={hoverX}
                  y2={PMC_A_PAD_T + PMC_A_PLOT_H}
                  stroke="#14191F"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.55"
                />
                <circle
                  cx={hoverX}
                  cy={pmcChart.yOf(hoverDay.ctl)}
                  r="4"
                  fill="#1B5E9E"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <circle
                  cx={hoverX}
                  cy={pmcChart.yOf(hoverDay.atl)}
                  r="4"
                  fill="#C83E3B"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />
                <circle
                  cx={hoverX}
                  cy={pmcChart.yOf(hoverDay.tsb)}
                  r="4"
                  fill="#2D7D5F"
                  stroke="#FFFFFF"
                  strokeWidth="1.5"
                />

                <g
                  transform={`translate(${tooltipLeftSide ? hoverX - 184 : hoverX + 10}, ${PMC_A_PAD_T + 4})`}
                >
                  <rect
                    width="174"
                    height={hoverDay.dayTss > 0 ? 64 : 48}
                    rx="6"
                    fill="#14191F"
                    opacity="0.93"
                  />
                  <text x="10" y="16" className="sv-svg-tip-title">
                    {hoverDay.fullDateLabel}
                  </text>
                  <text x="10" y="32" className="sv-svg-tip-line">
                    CTL {hoverDay.ctl.toFixed(1)} · ATL {hoverDay.atl.toFixed(1)}
                  </text>
                  <text x="10" y="45" className="sv-svg-tip-line">
                    TSB {hoverDay.tsb >= 0 ? '+' : ''}
                    {hoverDay.tsb.toFixed(1)} ({getFormZoneInfo(hoverDay.tsb).label})
                  </text>
                  {hoverDay.dayTss > 0 && (
                    <text x="10" y="58" className="sv-svg-tip-tss">
                      Carga del día: {hoverDay.dayTss} TSS
                    </text>
                  )}
                </g>
              </g>
            )}
          </svg>
        </div>
      </section>

      {/* TrainingPeaks-style weekly summary table */}
      <section className="sv-a-weekly-card panel" aria-label="Resumen semanal de carga">
        <div className="sv-card-header">
          <div className="sv-card-header-left">
            <CalendarDays size={15} className="sv-icon-cobalt" aria-hidden="true" />
            <div>
              <h2 className="sv-card-title">Resumen semanal</h2>
              <p className="sv-card-sub">
                Volumen, desnivel y carga semana a semana · {dataset.rangeLabel.toLowerCase()}
              </p>
            </div>
          </div>
          <span className="sv-count-badge mono">{dataset.totals.ridesCount} salidas</span>
        </div>

        <div className="sv-a-weekly-table-wrap">
          <table className="sv-a-weekly-table tabular-nums">
            <thead>
              <tr>
                <th>Semana</th>
                <th>Salidas</th>
                <th>Distancia</th>
                <th>Tiempo</th>
                <th>Desnivel+</th>
                <th>TSS</th>
                <th>CTL fin</th>
              </tr>
            </thead>
            <tbody>
              {weeklySummary.map(({ week, endPmc }) => (
                <tr key={week.weekKey} className={week.isCurrentWeek ? 'is-current' : ''}>
                  <td>
                    <span className="sv-a-week-label">{week.weekRangeLabel}</span>
                    {week.isCurrentWeek && <span className="sv-a-week-now">Actual</span>}
                  </td>
                  <td>{week.ridesCount}</td>
                  <td>{formatNumberEs(week.distanceKm, 1)} km</td>
                  <td>{formatDurationHm(week.movingTimeSec)}</td>
                  <td>+{formatNumberEs(week.elevationGainM)} m</td>
                  <td>{week.tss}</td>
                  <td className="mono">{endPmc ? endPmc.ctl.toFixed(1) : '—'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total {dataset.rangeLabel.toLowerCase()}</td>
                <td>{dataset.totals.ridesCount}</td>
                <td>{formatNumberEs(dataset.totals.distanceKm, 1)} km</td>
                <td>{formatDurationHm(dataset.totals.movingTimeSec)}</td>
                <td>+{formatNumberEs(dataset.totals.elevationGainM)} m</td>
                <td>{dataset.totals.tss}</td>
                <td className="mono">{latestPmc.ctl.toFixed(1)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Bottom 2 columns: Weekly Stacked Zones + Best Season Records */}
      <div className="sv-a-bottom-grid">
        <section className="sv-a-zones-card panel" aria-label="Tiempo semanal en zonas">
          <div className="sv-card-header">
            <div className="sv-card-header-left">
              <BarChart3 size={15} className="sv-icon-cobalt" aria-hidden="true" />
              <div>
                <h2 className="sv-card-title">Tiempo en zonas por semana</h2>
                <p className="sv-card-sub">{dataset.zoneModeSubtitle}</p>
              </div>
            </div>

            {dataset.canToggleZones && (
              <div className="sv-mini-switch" role="group" aria-label="Canal de zonas">
                <button
                  type="button"
                  className={dataset.zoneModeUsed === 'power' ? 'is-active' : ''}
                  onClick={() => onChangeZoneMode('power')}
                >
                  Potencia
                </button>
                <button
                  type="button"
                  className={dataset.zoneModeUsed === 'hr' ? 'is-active' : ''}
                  onClick={() => onChangeZoneMode('hr')}
                >
                  FC
                </button>
              </div>
            )}
          </div>

          <div className="sv-readout-strip tabular-nums">
            {activeWeek ? (
              <>
                <strong>Sem. {activeWeek.weekRangeLabel}</strong>
                <span>·</span>
                <span>{formatDurationHm(activeWeek.movingTimeSec)}</span>
                <span>·</span>
                <span>{activeWeek.tss} TSS</span>
                {activeWeek.zones
                  .filter((z) => z.pct > 0)
                  .slice(0, 4)
                  .map((z) => (
                    <span key={z.zone} className="sv-zone-inline-chip">
                      <i style={{ backgroundColor: z.color }} />
                      {z.zone} {z.pct.toFixed(0)}%
                    </span>
                  ))}
              </>
            ) : (
              <span className="sv-muted">
                Pasa el cursor sobre una semana para ver la distribución exacta por zona.
              </span>
            )}
          </div>

          <div className="sv-svg-pad">
            <svg viewBox={`0 0 ${STACK_W} ${STACK_H}`} className="sv-svg">
              {[0, 0.5, 1].map((t, i) => {
                const y = STACK_PAD_T + STACK_PLOT_H - t * STACK_PLOT_H;
                return (
                  <g key={i}>
                    <line
                      x1={STACK_PAD_L}
                      y1={y}
                      x2={STACK_PAD_L + STACK_PLOT_W}
                      y2={y}
                      stroke="#E8ECE4"
                    />
                    <text x={STACK_PAD_L - 6} y={y + 3} textAnchor="end" className="sv-axis-mono">
                      {(t * stackScale.maxHours).toFixed(0)}h
                    </text>
                  </g>
                );
              })}

              {dataset.weeks.map((w, idx) => {
                const slotW = STACK_PLOT_W / Math.max(1, dataset.weeks.length);
                const centerX = STACK_PAD_L + idx * slotW + slotW / 2;
                const barW = Math.min(34, Math.max(10, slotW * 0.46));
                const isHover = hoveredWeekIdx === idx;
                const totalZoneSec = w.zones.reduce((s, z) => s + z.seconds, 0);
                const baseY = STACK_PAD_T + STACK_PLOT_H;

                let cursorY = baseY;
                const segments = w.zones
                  .filter((z) => z.seconds > 0)
                  .map((z) => {
                    const h = (z.seconds / stackScale.maxSec) * STACK_PLOT_H;
                    cursorY -= h;
                    return {
                      zone: z.zone,
                      color: z.color,
                      y: cursorY,
                      h,
                    };
                  });

                return (
                  <g
                    key={w.weekKey}
                    className="sv-hover-col"
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                  >
                    <rect
                      x={STACK_PAD_L + idx * slotW}
                      y={STACK_PAD_T}
                      width={slotW}
                      height={STACK_PLOT_H}
                      fill={isHover ? 'rgba(27, 94, 158, 0.05)' : 'transparent'}
                    />

                    {totalZoneSec > 0 ? (
                      <>
                        {segments.map((seg) => (
                          <rect
                            key={seg.zone}
                            x={centerX - barW / 2}
                            y={seg.y}
                            width={barW}
                            height={Math.max(1.5, seg.h)}
                            fill={seg.color}
                            opacity={isHover ? 1 : 0.9}
                          />
                        ))}
                        <text
                          x={centerX}
                          y={Math.max(11, cursorY - 5)}
                          textAnchor="middle"
                          className="sv-bar-top-label"
                        >
                          {formatCompactHours(w.movingTimeSec)}
                        </text>
                      </>
                    ) : (
                      <>
                        <rect
                          x={centerX - barW / 2}
                          y={baseY - 6}
                          width={barW}
                          height={6}
                          rx="2"
                          fill="#E8ECE4"
                        />
                        {dataset.weeks.length <= 10 && (
                          <text
                            x={centerX}
                            y={baseY - 12}
                            textAnchor="middle"
                            className="sv-bar-empty-label"
                          >
                            {w.isCurrentWeek ? 'En curso' : '—'}
                          </text>
                        )}
                      </>
                    )}

                    {(dataset.weeks.length <= 12 || idx % 2 === 0 || idx === dataset.weeks.length - 1) && (
                      <text
                        x={centerX}
                        y={baseY + 16}
                        textAnchor="middle"
                        className="sv-axis-mono"
                      >
                        {w.weekLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              <line
                x1={STACK_PAD_L}
                y1={STACK_PAD_T + STACK_PLOT_H}
                x2={STACK_PAD_L + STACK_PLOT_W}
                y2={STACK_PAD_T + STACK_PLOT_H}
                stroke="#CDD3C7"
              />
            </svg>
          </div>

          <div className="sv-a-zone-pills tabular-nums">
            {dataset.seasonZones.map((z) => (
              <span
                key={z.zone}
                className="sv-a-zone-pill"
                title={`${z.zone} ${z.name} (${z.rangeLabel})`}
              >
                <span className="sv-swatch" style={{ backgroundColor: z.color }} />
                <strong>{z.zone}</strong>
                <span>{z.pct.toFixed(0)}%</span>
              </span>
            ))}
          </div>
        </section>

        <section className="sv-a-records-card panel" aria-label="Mejores marcas de la temporada">
          <div className="sv-card-header">
            <div className="sv-card-header-left">
              <Award size={15} className="sv-icon-ochre" aria-hidden="true" />
              <div>
                <h2 className="sv-card-title">Mejores marcas del periodo</h2>
                <p className="sv-card-sub">
                  {settings.hasPowerMeter
                    ? 'Referencias calculadas con potenciómetro activo'
                    : 'Referencias basadas en frecuencia cardíaca y velocidad'}
                </p>
              </div>
            </div>
            <span className="sv-count-badge mono">{dataset.totals.ridesCount || totalRidesCount} sal.</span>
          </div>

          <ul className="sv-a-records-list">
            {dataset.records.map((rec) => (
              <li key={rec.id} className="sv-a-record-row">
                <span className={`sv-a-record-bar is-${rec.tone}`} aria-hidden="true" />
                <div className="sv-a-record-info">
                  <span className="sv-a-record-label">{rec.label}</span>
                  <span className="sv-a-record-meta">
                    {rec.rideName} · {rec.dateLabel}
                  </span>
                </div>
                <div className="sv-a-record-val tabular-nums">
                  <strong className="mono">{rec.valueText}</strong>
                  {rec.subValue && <span className="mono">{rec.subValue}</span>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/* ============================================================================
   Propuesta B — Training Log (Calendario estilo Strava)
   ============================================================================ */

const PMC_B_W = 400;
const PMC_B_H = 128;
const PMC_B_PAD_L = 30;
const PMC_B_PAD_R = 12;
const PMC_B_PAD_T = 10;
const PMC_B_PAD_B = 20;
const PMC_B_PLOT_W = PMC_B_W - PMC_B_PAD_L - PMC_B_PAD_R;
const PMC_B_PLOT_H = PMC_B_H - PMC_B_PAD_T - PMC_B_PAD_B;

function ProposalBTrainingLog({
  dataset,
  settings,
}: {
  dataset: SeasonDataset;
  settings: AthleteSettings;
}) {
  const [bubbleMetric, setBubbleMetric] = useState<BubbleMetric>('duration');
  const [hoveredDay, setHoveredDay] = useState<{
    day: TrainingLogDay;
    weekIdx: number;
  } | null>(null);
  const [hoveredHeatmapIso, setHoveredHeatmapIso] = useState<string | null>(null);
  const [hoveredCompactPmcIdx, setHoveredCompactPmcIdx] = useState<number | null>(null);

  const { totals, activeWeekStreak, weeksDesc, heatmap12w, pmcDays, latestPmc, terrain } =
    dataset;

  const maxWeekDistance = useMemo(
    () => Math.max(10, ...weeksDesc.map((w) => w.distanceKm)),
    [weeksDesc],
  );

  const maxDailyMetric = useMemo(() => {
    let maxVal = bubbleMetric === 'duration' ? 3600 : bubbleMetric === 'tss' ? 80 : 40;
    for (const w of weeksDesc) {
      for (const d of w.days) {
        if (d.rides.length > 0) {
          maxVal = Math.max(maxVal, getBubbleValue(d, bubbleMetric));
        }
      }
    }
    return maxVal;
  }, [weeksDesc, bubbleMetric]);

  const hoveredHeatCell = useMemo(() => {
    if (!hoveredHeatmapIso) return null;
    return heatmap12w.days.find((d) => d.dateIso === hoveredHeatmapIso) ?? null;
  }, [hoveredHeatmapIso, heatmap12w.days]);

  const compactPmc = useMemo(() => {
    let minVal = -12;
    let maxVal = 16;
    for (const d of pmcDays) {
      minVal = Math.min(minVal, d.ctl, d.atl, d.tsb);
      maxVal = Math.max(maxVal, d.ctl, d.atl, d.tsb);
    }
    const minY = Math.floor((minVal - 4) / 10) * 10;
    const maxY = Math.ceil((maxVal + 4) / 10) * 10;
    const span = Math.max(20, maxY - minY);
    const xOf = (idx: number) =>
      PMC_B_PAD_L + (pmcDays.length > 1 ? (idx / (pmcDays.length - 1)) * PMC_B_PLOT_W : 0);
    const yOf = (val: number) =>
      PMC_B_PAD_T + PMC_B_PLOT_H - ((val - minY) / span) * PMC_B_PLOT_H;
    const build = (pick: (d: PmcDayPoint) => number) =>
      pmcDays
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pick(d)).toFixed(1)}`)
        .join(' ');
    const zeroY = yOf(0);
    const tsbPath = build((d) => d.tsb);
    const tsbArea =
      pmcDays.length > 1
        ? `${tsbPath} L${xOf(pmcDays.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`
        : '';

    return {
      minY,
      maxY,
      zeroY,
      xOf,
      yOf,
      ctlPath: build((d) => d.ctl),
      atlPath: build((d) => d.atl),
      tsbPath,
      tsbArea,
    };
  }, [pmcDays]);

  const activeCompactPmc =
    hoveredCompactPmcIdx !== null && pmcDays[hoveredCompactPmcIdx]
      ? pmcDays[hoveredCompactPmcIdx]
      : latestPmc;

  return (
    <div className="sv-b-layout">
      {/* Consistency & Volume Strip */}
      <section className="sv-b-summary panel" aria-label="Consistencia y volumen">
        <div className="sv-b-stat">
          <div className="sv-b-stat-label">
            <Flame size={14} className="sv-icon-strava" aria-hidden="true" />
            <span>Racha activa</span>
          </div>
          <strong className="sv-b-stat-val mono">
            {activeWeekStreak} {activeWeekStreak === 1 ? 'semana' : 'semanas'}
          </strong>
          <span className="sv-b-stat-sub">
            {totals.activeDaysInRange} días con bici en {dataset.rangeLabel.toLowerCase()}
          </span>
        </div>

        <div className="sv-b-stat">
          <div className="sv-b-stat-label">
            <CalendarDays size={14} className="sv-icon-cobalt" aria-hidden="true" />
            <span>Horas acumuladas</span>
          </div>
          <strong className="sv-b-stat-val mono">{formatDurationHm(totals.movingTimeSec)}</strong>
          <span className="sv-b-stat-sub">Media {totals.avgWeeklyHours.toFixed(1)} h / semana</span>
        </div>

        <div className="sv-b-stat">
          <div className="sv-b-stat-label">
            <Route size={14} className="sv-icon-pine" aria-hidden="true" />
            <span>Distancia</span>
          </div>
          <strong className="sv-b-stat-val mono">{formatNumberEs(totals.distanceKm, 1)} km</strong>
          <span className="sv-b-stat-sub">
            {totals.ridesCount} salidas · {totals.avgRideDistanceKm.toFixed(1)} km/sal.
          </span>
        </div>

        <div className="sv-b-stat">
          <div className="sv-b-stat-label">
            <Mountain size={14} className="sv-icon-ochre" aria-hidden="true" />
            <span>Desnivel+</span>
          </div>
          <strong className="sv-b-stat-val mono is-ochre">
            +{formatNumberEs(totals.elevationGainM)} m
          </strong>
          <span className="sv-b-stat-sub">Media {totals.elevPerKm.toFixed(1)} m/km</span>
        </div>
      </section>

      {/* Strava-style Weekly Training Log Matrix */}
      <section className="sv-b-matrix-card panel" aria-label="Diario semanal de entrenamientos">
        <div className="sv-card-header">
          <div className="sv-card-header-left">
            <Calendar size={15} className="sv-icon-strava" aria-hidden="true" />
            <div>
              <h2 className="sv-card-title">Calendario de carga</h2>
              <p className="sv-card-sub">
                {weeksDesc.length} semanas · burbuja proporcional a{' '}
                {bubbleMetric === 'duration'
                  ? 'duración'
                  : bubbleMetric === 'tss'
                    ? 'TSS'
                    : 'distancia'}
              </p>
            </div>
          </div>

          <div className="sv-b-matrix-controls">
            <div className="sv-mini-switch" role="group" aria-label="Métrica de burbuja">
              <button
                type="button"
                className={bubbleMetric === 'duration' ? 'is-active' : ''}
                onClick={() => setBubbleMetric('duration')}
              >
                Duración
              </button>
              <button
                type="button"
                className={bubbleMetric === 'tss' ? 'is-active' : ''}
                onClick={() => setBubbleMetric('tss')}
              >
                TSS
              </button>
              <button
                type="button"
                className={bubbleMetric === 'distance' ? 'is-active' : ''}
                onClick={() => setBubbleMetric('distance')}
              >
                Distancia
              </button>
            </div>

            <div className="sv-legend">
              <span className="sv-legend-item">
                <span className="sv-dot" style={{ backgroundColor: getIntensityColor(1) }} />
                Suave
              </span>
              <span className="sv-legend-item">
                <span className="sv-dot" style={{ backgroundColor: getIntensityColor(2) }} />
                Moderada
              </span>
              <span className="sv-legend-item">
                <span className="sv-dot" style={{ backgroundColor: getIntensityColor(3) }} />
                Alta
              </span>
              <span className="sv-legend-item">
                <span className="sv-dot" style={{ backgroundColor: getIntensityColor(4) }} />
                Máxima
              </span>
            </div>
          </div>
        </div>

        <div className="sv-b-matrix-scroll">
          <div className="sv-b-matrix-grid">
            <div className="sv-b-matrix-head">
              <div className="sv-b-col-week">Semana y resumen</div>
              {WEEKDAY_SHORT.map((dayName) => (
                <div key={dayName} className="sv-b-col-day">
                  {dayName}
                </div>
              ))}
            </div>

            {weeksDesc.map((week, weekIdx) => {
              const barPct =
                week.distanceKm > 0
                  ? Math.max(8, Math.round((week.distanceKm / maxWeekDistance) * 100))
                  : 0;
              return (
                <div
                  key={week.weekKey}
                  className={`sv-b-week-row ${week.isCurrentWeek ? 'is-current' : ''}`}
                >
                  <div className="sv-b-week-meta">
                    <div className="sv-b-week-title-line">
                      <strong>{week.weekRangeLabel}</strong>
                      {week.isCurrentWeek && <span className="sv-b-now-badge">Actual</span>}
                    </div>
                    <div className="sv-b-week-nums tabular-nums mono">
                      <span>{week.distanceKm.toFixed(0)} km</span>
                      <span>·</span>
                      <span>{formatDurationHm(week.movingTimeSec)}</span>
                      <span>·</span>
                      <span>+{formatNumberEs(week.elevationGainM)} m</span>
                    </div>
                    <div className="sv-b-week-bar-row">
                      <div className="sv-b-week-bar-track" aria-hidden="true">
                        <div className="sv-b-week-bar-fill" style={{ width: `${barPct}%` }} />
                      </div>
                      <span className="sv-b-week-tss mono">{week.tss} TSS</span>
                    </div>
                  </div>

                  {week.days.map((day) => {
                    const hasRide = day.rides.length > 0;
                    const ratio = hasRide
                      ? Math.sqrt(getBubbleValue(day, bubbleMetric) / maxDailyMetric)
                      : 0;
                    const bubbleSize = hasRide ? Math.round(32 + ratio * 22) : 0;
                    const isHovered = hoveredDay?.day.dateIso === day.dateIso;
                    const placePopoverLeft = day.dayOfWeek >= 4;
                    const placePopoverBelow = weekIdx === 0;

                    return (
                      <div
                        key={day.dateIso}
                        className={`sv-b-day-cell ${day.isToday ? 'is-today' : ''} ${day.isFuture ? 'is-future' : ''}`}
                      >
                        <span className="sv-b-day-num mono">{day.dayOfMonth}</span>

                        {hasRide ? (
                          <div className="sv-b-bubble-wrap">
                            <button
                              type="button"
                              className={`sv-b-bubble mono ${isHovered ? 'is-hovered' : ''}`}
                              style={{
                                width: `${bubbleSize}px`,
                                height: `${bubbleSize}px`,
                                backgroundColor: getIntensityColor(day.intensityLevel),
                                color: getIntensityTextColor(day.intensityLevel),
                              }}
                              onMouseEnter={() => setHoveredDay({ day, weekIdx })}
                              onMouseLeave={() => setHoveredDay(null)}
                              onFocus={() => setHoveredDay({ day, weekIdx })}
                              onBlur={() => setHoveredDay(null)}
                              aria-label={`${day.rides.map((r) => r.name).join(', ')}: ${day.totalDistanceKm} km, ${day.totalTss} TSS`}
                            >
                              <span>{formatBubbleLabel(day, bubbleMetric)}</span>
                              {day.rides.length > 1 && (
                                <em className="sv-b-multi-badge">+{day.rides.length}</em>
                              )}
                            </button>

                            {isHovered && (
                              <div
                                className={`sv-b-tooltip ${placePopoverLeft ? 'is-left' : 'is-right'} ${placePopoverBelow ? 'is-below' : 'is-above'}`}
                                role="tooltip"
                              >
                                <div className="sv-b-tip-date">{formatDateBadgeEs(day.dateIso)}</div>
                                {day.rides.map((ride) => (
                                  <div key={ride.id} className="sv-b-tip-ride">
                                    <strong>{ride.name}</strong>
                                    <span className="mono">
                                      {ride.summary.distanceKm.toFixed(1)} km ·{' '}
                                      {formatDurationHm(ride.summary.movingTimeSec)} · +
                                      {Math.round(ride.summary.elevationGainM)} m
                                    </span>
                                    <span className="mono sv-b-tip-sub">
                                      {ride.summary.tss ?? 0} TSS
                                      {settings.hasPowerMeter && ride.summary.normalizedPowerW
                                        ? ` · NP ${Math.round(ride.summary.normalizedPowerW)} W`
                                        : ride.summary.avgHrBpm
                                          ? ` · ${Math.round(ride.summary.avgHrBpm)} ppm`
                                          : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`sv-b-empty-dot ${day.isFuture ? 'is-future' : ''}`}
                            aria-hidden="true"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Bottom 3-column grid: Heatmap + Compact PMC + Terrain */}
      <div className="sv-b-bottom-grid">
        {/* 12-week daily heatmap */}
        <section className="sv-b-subcard panel" aria-label="Mapa de calor de 12 semanas">
          <div className="sv-card-header">
            <div className="sv-card-header-left">
              <h2 className="sv-card-title">Constancia (12 semanas)</h2>
            </div>
            <span className="sv-count-badge mono">{heatmap12w.activeDaysCount} días</span>
          </div>

          <div className="sv-b-heatmap-wrap">
            <div className="sv-b-heatmap-months">
              <span />
              {Array.from({ length: 12 }).map((_, wIdx) => {
                const marker = heatmap12w.monthMarkers.find((m) => m.weekIndex === wIdx);
                return (
                  <span key={wIdx} className="sv-b-month-tag">
                    {marker ? marker.label : ''}
                  </span>
                );
              })}
            </div>

            <div className="sv-b-heatmap-body">
              <div className="sv-b-heatmap-weekdays">
                {WEEKDAY_LETTER.map((l, idx) => (
                  <span key={l + idx}>{idx % 2 === 0 ? l : ''}</span>
                ))}
              </div>

              <div className="sv-b-heatmap-cells">
                {Array.from({ length: 12 }).map((_, wIdx) => (
                  <div key={wIdx} className="sv-b-heatmap-col">
                    {heatmap12w.days
                      .filter((d) => d.weekIndex === wIdx)
                      .map((cell) => (
                        <button
                          key={cell.dateIso}
                          type="button"
                          className={`sv-b-heat-cell ${cell.isToday ? 'is-today' : ''} ${cell.isFuture ? 'is-future' : ''}`}
                          style={{ backgroundColor: getHeatmapColor(cell.intensityLevel) }}
                          onMouseEnter={() => setHoveredHeatmapIso(cell.dateIso)}
                          onMouseLeave={() => setHoveredHeatmapIso(null)}
                          aria-label={`${cell.label}: ${cell.ridesCount} salidas, ${cell.tss} TSS`}
                        />
                      ))}
                  </div>
                ))}
              </div>
            </div>

            <div className="sv-b-heatmap-foot tabular-nums">
              {hoveredHeatCell ? (
                <span>
                  <strong>{hoveredHeatCell.label}</strong>
                  {' · '}
                  {hoveredHeatCell.ridesCount > 0
                    ? `${hoveredHeatCell.rideNames.join(', ')} (${hoveredHeatCell.distanceKm.toFixed(1)} km · ${hoveredHeatCell.tss} TSS)`
                    : hoveredHeatCell.isFuture
                      ? 'Día próximo'
                      : 'Día de descanso'}
                </span>
              ) : (
                <span className="sv-muted">
                  {heatmap12w.totalRidesCount} salidas en los últimos 84 días
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Compact CTL/ATL/TSB Curve */}
        <section className="sv-b-subcard panel" aria-label="Curva de aptitud, fatiga y forma">
          <div className="sv-card-header">
            <h2 className="sv-card-title">Curva CTL / ATL / TSB</h2>
            <div className="sv-b-pmc-pills mono tabular-nums">
              <span className="is-cobalt">CTL {activeCompactPmc.ctl.toFixed(1)}</span>
              <span className="is-crimson">ATL {activeCompactPmc.atl.toFixed(1)}</span>
              <span className="is-pine">
                TSB {activeCompactPmc.tsb >= 0 ? '+' : ''}
                {activeCompactPmc.tsb.toFixed(1)}
              </span>
            </div>
          </div>

          <div className="sv-svg-pad">
            <svg
              viewBox={`0 0 ${PMC_B_W} ${PMC_B_H}`}
              className="sv-svg"
              onMouseMove={(e) => {
                if (pmcDays.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const svgX = ((e.clientX - rect.left) / rect.width) * PMC_B_W;
                const ratio = Math.max(0, Math.min(1, (svgX - PMC_B_PAD_L) / PMC_B_PLOT_W));
                setHoveredCompactPmcIdx(Math.round(ratio * (pmcDays.length - 1)));
              }}
              onMouseLeave={() => setHoveredCompactPmcIdx(null)}
            >
              {[compactPmc.minY, 0, compactPmc.maxY]
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .map((val) => {
                  const y = compactPmc.yOf(val);
                  return (
                    <g key={val}>
                      <line
                        x1={PMC_B_PAD_L}
                        y1={y}
                        x2={PMC_B_PAD_L + PMC_B_PLOT_W}
                        y2={y}
                        stroke={val === 0 ? '#BCC4B6' : '#E8ECE4'}
                        strokeDasharray={val === 0 ? '3 3' : undefined}
                      />
                      <text x={PMC_B_PAD_L - 5} y={y + 3} textAnchor="end" className="sv-axis-mono">
                        {val}
                      </text>
                    </g>
                  );
                })}

              {compactPmc.tsbArea && (
                <path d={compactPmc.tsbArea} fill="rgba(45, 125, 95, 0.12)" />
              )}
              <path d={compactPmc.tsbPath} fill="none" stroke="#2D7D5F" strokeWidth="1.5" />
              <path d={compactPmc.atlPath} fill="none" stroke="#C83E3B" strokeWidth="1.7" />
              <path d={compactPmc.ctlPath} fill="none" stroke="#1B5E9E" strokeWidth="2.1" />

              {[0, Math.floor(pmcDays.length / 2), pmcDays.length - 1]
                .filter((idx) => idx >= 0 && idx < pmcDays.length)
                .map((idx) => (
                  <text
                    key={idx}
                    x={compactPmc.xOf(idx)}
                    y={PMC_B_PAD_T + PMC_B_PLOT_H + 15}
                    textAnchor={
                      idx === 0 ? 'start' : idx === pmcDays.length - 1 ? 'end' : 'middle'
                    }
                    className="sv-axis-mono"
                  >
                    {pmcDays[idx].label}
                  </text>
                ))}

              {hoveredCompactPmcIdx !== null && pmcDays[hoveredCompactPmcIdx] && (
                <g>
                  <line
                    x1={compactPmc.xOf(hoveredCompactPmcIdx)}
                    y1={PMC_B_PAD_T}
                    x2={compactPmc.xOf(hoveredCompactPmcIdx)}
                    y2={PMC_B_PAD_T + PMC_B_PLOT_H}
                    stroke="#14191F"
                    strokeDasharray="3 3"
                    opacity="0.55"
                  />
                  <circle
                    cx={compactPmc.xOf(hoveredCompactPmcIdx)}
                    cy={compactPmc.yOf(pmcDays[hoveredCompactPmcIdx].ctl)}
                    r="3.2"
                    fill="#1B5E9E"
                  />
                  <circle
                    cx={compactPmc.xOf(hoveredCompactPmcIdx)}
                    cy={compactPmc.yOf(pmcDays[hoveredCompactPmcIdx].atl)}
                    r="3.2"
                    fill="#C83E3B"
                  />
                  <circle
                    cx={compactPmc.xOf(hoveredCompactPmcIdx)}
                    cy={compactPmc.yOf(pmcDays[hoveredCompactPmcIdx].tsb)}
                    r="3.2"
                    fill="#2D7D5F"
                  />
                </g>
              )}
            </svg>
          </div>

          <div className="sv-b-pmc-foot mono">
            <span>{activeCompactPmc.label}</span>
            <span>·</span>
            <span>{dataset.formZone.label}</span>
          </div>
        </section>

        {/* Terrain Distribution */}
        <section className="sv-b-subcard panel" aria-label="Distribución por tipo de terreno">
          <div className="sv-card-header">
            <h2 className="sv-card-title">Tipo de terreno</h2>
            <span className="sv-count-badge mono">{dataset.totals.elevPerKm.toFixed(1)} m/km</span>
          </div>

          <div className="sv-b-terrain-body">
            <div className="sv-b-terrain-bar" aria-hidden="true">
              {terrain.map((t) =>
                t.pct > 0 ? (
                  <div
                    key={t.id}
                    style={{ width: `${t.pct}%`, backgroundColor: t.color }}
                    title={`${t.label}: ${t.pct}%`}
                  />
                ) : null,
              )}
            </div>

            <div className="sv-b-terrain-list">
              {terrain.map((t) => (
                <div key={t.id} className="sv-b-terrain-row">
                  <div className="sv-b-terrain-name">
                    <span className="sv-swatch" style={{ backgroundColor: t.color }} />
                    <div>
                      <strong>{t.label}</strong>
                      <span className="mono">{t.criteria}</span>
                    </div>
                  </div>
                  <div className="sv-b-terrain-vals tabular-nums mono">
                    <strong>{t.ridesCount} sal.</strong>
                    <span>
                      {t.distanceKm.toFixed(0)} km · {t.pct}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ============================================================================
   Propuesta C — Bento Editorial (Alpine Cockpit)
   ============================================================================ */

function MiniSparkline({
  values,
  color,
  fill,
}: {
  values: number[];
  color: string;
  fill: string;
}) {
  const W = 112;
  const H = 34;
  const PAD_X = 3;
  const PAD_Y = 4;
  const plotW = W - PAD_X * 2;
  const plotH = H - PAD_Y * 2;

  const safeVals = values.length > 1 ? values : [0, ...values];
  const maxVal = Math.max(1, ...safeVals);

  const pts = safeVals.map((v, i) => {
    const x = PAD_X + (i / (safeVals.length - 1)) * plotW;
    const y = PAD_Y + plotH - (Math.max(0, v) / maxVal) * plotH;
    return { x, y };
  });

  const line = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `${line} L${pts[pts.length - 1].x.toFixed(1)},${H - PAD_Y} L${pts[0].x.toFixed(1)},${H - PAD_Y} Z`;
  const last = pts[pts.length - 1];

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="sv-c-sparkline" aria-hidden="true">
      <path d={area} fill={fill} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" />
      <circle cx={last.x} cy={last.y} r="3" fill={color} />
    </svg>
  );
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startDeg: number,
  endDeg: number,
): string {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + r * Math.cos(toRad(startDeg));
  const y1 = cy + r * Math.sin(toRad(startDeg));
  const x2 = cx + r * Math.cos(toRad(endDeg));
  const y2 = cy + r * Math.sin(toRad(endDeg));
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${largeArc} 1 ${x2.toFixed(2)},${y2.toFixed(2)}`;
}

const BENTO_CHART_W = 1040;
const BENTO_CHART_H = 148;
const BENTO_PAD_L = 44;
const BENTO_PAD_R = 96;
const BENTO_PAD_T = 18;
const BENTO_PAD_B = 22;
const BENTO_PLOT_W = BENTO_CHART_W - BENTO_PAD_L - BENTO_PAD_R;
const BENTO_PLOT_H = BENTO_CHART_H - BENTO_PAD_T - BENTO_PAD_B;

function ProposalCBentoEditorial({
  dataset,
  onChangeZoneMode,
}: {
  dataset: SeasonDataset;
  onChangeZoneMode: (mode: 'power' | 'hr') => void;
}) {
  const [chartMetric, setChartMetric] = useState<BentoChartMetric>('distance');
  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);
  const [hoveredFormIdx, setHoveredFormIdx] = useState<number | null>(null);
  const [hoveredCalDay, setHoveredCalDay] = useState<TrainingLogDay | null>(null);

  const {
    latestPmc,
    rampRatePerWeek,
    acRatio,
    acStatusLabel,
    formZone,
    formSpectrumPct,
    naturalDiagnosis,
    totals,
    sparklines,
    weeks,
    pmcDays,
    seasonZones,
    topStages,
    calendar6w,
    annual,
  } = dataset;

  // Arc gauge coordinates (180 deg top semicircle: 180 -> 360)
  const gaugeCx = 136;
  const gaugeCy = 106;
  const gaugeR = 84;
  const needleAngleDeg = 180 + (formSpectrumPct / 100) * 180;
  const needleRad = (needleAngleDeg * Math.PI) / 180;
  const needleX = gaugeCx + gaugeR * Math.cos(needleRad);
  const needleY = gaugeCy + gaugeR * Math.sin(needleRad);

  // Central bar metric geometry
  const barChart = useMemo(() => {
    const pickValue = (w: WeeklyBucket): number => {
      switch (chartMetric) {
        case 'elevation':
          return w.elevationGainM;
        case 'time':
          return Number((w.movingTimeSec / 3600).toFixed(2));
        case 'tss':
          return w.tss;
        case 'distance':
        default:
          return w.distanceKm;
      }
    };

    const vals = weeks.map(pickValue);
    const totalSum = vals.reduce((s, v) => s + v, 0);
    const avgVal = weeks.length > 0 ? totalSum / weeks.length : 0;
    const rawMax = Math.max(
      chartMetric === 'elevation'
        ? 400
        : chartMetric === 'tss'
          ? 80
          : chartMetric === 'time'
            ? 2
            : 25,
      ...vals,
    );

    const niceStep =
      chartMetric === 'elevation'
        ? 500
        : chartMetric === 'tss'
          ? 50
          : chartMetric === 'time'
            ? 2
            : 25;
    const maxVal = Math.ceil((rawMax * 1.12) / niceStep) * niceStep;

    const color =
      chartMetric === 'elevation'
        ? '#C97A16'
        : chartMetric === 'time'
          ? '#2D7D5F'
          : chartMetric === 'tss'
            ? '#14191F'
            : '#1B5E9E';

    const formatVal = (v: number): string => {
      if (chartMetric === 'elevation') return `+${Math.round(v)} m`;
      if (chartMetric === 'time') return `${v.toFixed(1)} h`;
      if (chartMetric === 'tss') return `${Math.round(v)} TSS`;
      return `${v.toFixed(1)} km`;
    };

    const formatAxis = (v: number): string => {
      if (chartMetric === 'elevation') return `${Math.round(v)}m`;
      if (chartMetric === 'time') return `${v.toFixed(0)}h`;
      if (chartMetric === 'tss') return `${Math.round(v)}`;
      return `${Math.round(v)}k`;
    };

    return {
      vals,
      avgVal,
      maxVal,
      color,
      formatVal,
      formatAxis,
    };
  }, [weeks, chartMetric]);

  const formCurve = useMemo(() => {
    let minVal = -14;
    let maxVal = 18;
    for (const d of pmcDays) {
      minVal = Math.min(minVal, d.ctl, d.atl, d.tsb);
      maxVal = Math.max(maxVal, d.ctl, d.atl, d.tsb);
    }
    const minY = Math.floor((minVal - 4) / 10) * 10;
    const maxY = Math.ceil((maxVal + 4) / 10) * 10;
    const span = Math.max(20, maxY - minY);
    const xOf = (idx: number) =>
      BENTO_PAD_L + (pmcDays.length > 1 ? (idx / (pmcDays.length - 1)) * BENTO_PLOT_W : 0);
    const yOf = (val: number) =>
      BENTO_PAD_T + BENTO_PLOT_H - ((val - minY) / span) * BENTO_PLOT_H;
    const build = (pick: (d: PmcDayPoint) => number) =>
      pmcDays
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pick(d)).toFixed(1)}`)
        .join(' ');
    const zeroY = yOf(0);
    const tsbPath = build((d) => d.tsb);
    const tsbArea =
      pmcDays.length > 1
        ? `${tsbPath} L${xOf(pmcDays.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`
        : '';

    return {
      minY,
      maxY,
      zeroY,
      xOf,
      yOf,
      ctlPath: build((d) => d.ctl),
      atlPath: build((d) => d.atl),
      tsbPath,
      tsbArea,
    };
  }, [pmcDays]);

  const activeBentoWeek =
    hoveredWeekIdx !== null && weeks[hoveredWeekIdx] ? weeks[hoveredWeekIdx] : null;
  const activeBentoFormDay =
    hoveredFormIdx !== null && pmcDays[hoveredFormIdx] ? pmcDays[hoveredFormIdx] : latestPmc;

  return (
    <div className="sv-c-layout">
      {/* Asymmetric Hero: Dark Alpine Form Cockpit + 4 Sparkline KPI Cards */}
      <div className="sv-c-hero">
        <section className="sv-c-form-cockpit" aria-label="Diagnóstico de estado de forma">
          <div className="sv-c-cockpit-head">
            <div className="sv-c-cockpit-title">
              <Gauge size={15} aria-hidden="true" />
              <h2>Estado de forma</h2>
            </div>
            <span
              className="sv-c-zone-pill"
              style={{
                backgroundColor: `${formZone.color}28`,
                color: '#FFFFFF',
                borderColor: `${formZone.color}88`,
              }}
            >
              <i style={{ backgroundColor: formZone.color }} />
              {formZone.label}
            </span>
          </div>

          <div className="sv-c-gauge-wrap">
            <svg viewBox="0 0 272 126" className="sv-c-gauge-svg" aria-hidden="true">
              {FORM_ZONES.map((z, idx) => {
                const startDeg = 180 + idx * 36 + 1.5;
                const endDeg = 180 + (idx + 1) * 36 - 1.5;
                const isActive = z.id === formZone.id;
                return (
                  <path
                    key={z.id}
                    d={describeArc(gaugeCx, gaugeCy, gaugeR, startDeg, endDeg)}
                    fill="none"
                    stroke={isActive ? z.color : '#5A646E'}
                    strokeWidth={isActive ? 12 : 8.5}
                    strokeLinecap="round"
                    opacity={isActive ? 1 : 0.18}
                  />
                );
              })}

              {/* Glowing thumb along arc */}
              <circle
                cx={needleX}
                cy={needleY}
                r="7"
                fill="#FFFFFF"
                stroke={formZone.color}
                strokeWidth="3.5"
              />

              <text x={gaugeCx} y={gaugeCy - 22} textAnchor="middle" className="sv-c-gauge-kicker">
                Balance TSB
              </text>
              <text x={gaugeCx} y={gaugeCy + 6} textAnchor="middle" className="sv-c-gauge-val">
                {latestPmc.tsb >= 0 ? '+' : ''}
                {latestPmc.tsb.toFixed(1)}
              </text>
              <text x="48" y="122" textAnchor="middle" className="sv-c-gauge-limit">
                -45
              </text>
              <text x="224" y="122" textAnchor="middle" className="sv-c-gauge-limit">
                +40
              </text>
            </svg>
          </div>

          <p className="sv-c-diagnosis">{naturalDiagnosis}</p>

          <div className="sv-c-cockpit-foot tabular-nums mono">
            <div>
              <span>CTL</span>
              <strong>{latestPmc.ctl.toFixed(1)}</strong>
            </div>
            <div>
              <span>ATL</span>
              <strong>{latestPmc.atl.toFixed(1)}</strong>
            </div>
            <div>
              <span>Ramp</span>
              <strong>
                {rampRatePerWeek >= 0 ? '+' : ''}
                {rampRatePerWeek.toFixed(1)}/sem
              </strong>
            </div>
          </div>
        </section>

        {/* 2x2 KPI Grid with Sparklines */}
        <div className="sv-c-kpi-grid">
          <article className="sv-c-kpi-card panel">
            <div className="sv-c-kpi-top">
              <span className="sv-c-kpi-label">Distancia ({dataset.rangeLabel.toLowerCase()})</span>
              <Route size={14} className="sv-icon-cobalt" aria-hidden="true" />
            </div>
            <div className="sv-c-kpi-body">
              <div className="sv-c-kpi-nums">
                <strong className="mono">
                  {formatNumberEs(totals.distanceKm, 1)} <span>km</span>
                </strong>
                <p>
                  {totals.ridesCount} salidas · {totals.avgRideDistanceKm.toFixed(1)} km/sal.
                </p>
              </div>
              <MiniSparkline
                values={sparklines.distance}
                color="#1B5E9E"
                fill="rgba(27, 94, 158, 0.14)"
              />
            </div>
          </article>

          <article className="sv-c-kpi-card panel">
            <div className="sv-c-kpi-top">
              <span className="sv-c-kpi-label">Desnivel+ acumulado</span>
              <Mountain size={14} className="sv-icon-ochre" aria-hidden="true" />
            </div>
            <div className="sv-c-kpi-body">
              <div className="sv-c-kpi-nums">
                <strong className="mono is-ochre">
                  +{formatNumberEs(totals.elevationGainM)} <span>m</span>
                </strong>
                <p>{totals.everestingPct.toFixed(1)}% de Everesting (8 848 m)</p>
              </div>
              <MiniSparkline
                values={sparklines.elevation}
                color="#C97A16"
                fill="rgba(201, 122, 22, 0.14)"
              />
            </div>
            <div className="sv-c-everest-track" aria-hidden="true">
              <div
                className="sv-c-everest-fill"
                style={{ width: `${Math.min(100, Math.max(3, totals.everestingPct))}%` }}
              />
            </div>
          </article>

          <article className="sv-c-kpi-card panel">
            <div className="sv-c-kpi-top">
              <span className="sv-c-kpi-label">Horas totales</span>
              <CalendarDays size={14} className="sv-icon-pine" aria-hidden="true" />
            </div>
            <div className="sv-c-kpi-body">
              <div className="sv-c-kpi-nums">
                <strong className="mono">{formatDurationHm(totals.movingTimeSec)}</strong>
                <p>Media {totals.avgWeeklyHours.toFixed(1)} h / semana</p>
              </div>
              <MiniSparkline
                values={sparklines.hours}
                color="#2D7D5F"
                fill="rgba(45, 125, 95, 0.14)"
              />
            </div>
          </article>

          <article className="sv-c-kpi-card panel">
            <div className="sv-c-kpi-top">
              <span className="sv-c-kpi-label">Carga TSS</span>
              <Activity size={14} className="sv-icon-crimson" aria-hidden="true" />
            </div>
            <div className="sv-c-kpi-body">
              <div className="sv-c-kpi-nums">
                <strong className="mono">
                  {formatNumberEs(totals.tss)} <span>TSS</span>
                </strong>
                <p>
                  Ratio A:C {acRatio !== null ? acRatio.toFixed(2) : '—'} · {acStatusLabel}
                </p>
              </div>
              <MiniSparkline
                values={sparklines.tss}
                color="#14191F"
                fill="rgba(20, 25, 31, 0.10)"
              />
            </div>
          </article>
        </div>
      </div>

      {/* Central Interactive Block */}
      <section className="sv-c-chart-card panel" aria-label="Evolución semanal y curva de forma">
        <div className="sv-card-header">
          <div className="sv-card-header-left">
            <BarChart3 size={15} className="sv-icon-cobalt" aria-hidden="true" />
            <div>
              <h2 className="sv-card-title">
                {chartMetric === 'form'
                  ? `Curva de forma (${pmcDays.length} días)`
                  : `Evolución semanal · ${
                      chartMetric === 'distance'
                        ? 'Distancia'
                        : chartMetric === 'elevation'
                          ? 'Desnivel+'
                          : chartMetric === 'time'
                            ? 'Tiempo'
                            : 'Carga TSS'
                    }`}
              </h2>
              <p className="sv-card-sub tabular-nums">
                {chartMetric === 'form'
                  ? `${activeBentoFormDay.fullDateLabel} · CTL ${activeBentoFormDay.ctl.toFixed(1)} · ATL ${activeBentoFormDay.atl.toFixed(1)} · TSB ${activeBentoFormDay.tsb >= 0 ? '+' : ''}${activeBentoFormDay.tsb.toFixed(1)}`
                  : activeBentoWeek
                    ? `Semana ${activeBentoWeek.weekRangeLabel}: ${activeBentoWeek.distanceKm.toFixed(1)} km · +${activeBentoWeek.elevationGainM} m · ${formatDurationHm(activeBentoWeek.movingTimeSec)} · ${activeBentoWeek.tss} TSS`
                    : `Media semanal del periodo: ${barChart.formatVal(barChart.avgVal)}`}
              </p>
            </div>
          </div>

          <div className="sv-mini-switch" role="group" aria-label="Métrica del gráfico central">
            <button
              type="button"
              className={chartMetric === 'distance' ? 'is-active' : ''}
              onClick={() => setChartMetric('distance')}
            >
              Distancia
            </button>
            <button
              type="button"
              className={chartMetric === 'elevation' ? 'is-active' : ''}
              onClick={() => setChartMetric('elevation')}
            >
              Desnivel+
            </button>
            <button
              type="button"
              className={chartMetric === 'time' ? 'is-active' : ''}
              onClick={() => setChartMetric('time')}
            >
              Tiempo
            </button>
            <button
              type="button"
              className={chartMetric === 'tss' ? 'is-active' : ''}
              onClick={() => setChartMetric('tss')}
            >
              TSS
            </button>
            <button
              type="button"
              className={chartMetric === 'form' ? 'is-active' : ''}
              onClick={() => setChartMetric('form')}
            >
              Forma
            </button>
          </div>
        </div>

        <div className="sv-svg-pad">
          {chartMetric !== 'form' ? (
            <svg viewBox={`0 0 ${BENTO_CHART_W} ${BENTO_CHART_H}`} className="sv-svg">
              {[0, 0.5, 1].map((t, i) => {
                const y = BENTO_PAD_T + BENTO_PLOT_H - t * BENTO_PLOT_H;
                return (
                  <g key={i}>
                    <line
                      x1={BENTO_PAD_L}
                      y1={y}
                      x2={BENTO_PAD_L + BENTO_PLOT_W}
                      y2={y}
                      stroke="#E8ECE4"
                    />
                    <text x={BENTO_PAD_L - 6} y={y + 3} textAnchor="end" className="sv-axis-mono">
                      {barChart.formatAxis(t * barChart.maxVal)}
                    </text>
                  </g>
                );
              })}

              {/* Weekly bars */}
              {weeks.map((w, idx) => {
                const val = barChart.vals[idx];
                const slotW = BENTO_PLOT_W / Math.max(1, weeks.length);
                const centerX = BENTO_PAD_L + idx * slotW + slotW / 2;
                const barW = Math.min(54, Math.max(14, slotW * 0.44));
                const barH = (val / barChart.maxVal) * BENTO_PLOT_H;
                const yTop = BENTO_PAD_T + BENTO_PLOT_H - barH;
                const isHover = hoveredWeekIdx === idx;

                return (
                  <g
                    key={w.weekKey}
                    className="sv-hover-col"
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                  >
                    <rect
                      x={BENTO_PAD_L + idx * slotW}
                      y={BENTO_PAD_T}
                      width={slotW}
                      height={BENTO_PLOT_H}
                      fill={isHover ? 'rgba(27, 94, 158, 0.045)' : 'transparent'}
                    />

                    {val > 0 ? (
                      <rect
                        x={centerX - barW / 2}
                        y={yTop}
                        width={barW}
                        height={Math.max(3, barH)}
                        rx="4"
                        fill={barChart.color}
                        opacity={isHover ? 1 : 0.88}
                      />
                    ) : (
                      <rect
                        x={centerX - barW / 2}
                        y={BENTO_PAD_T + BENTO_PLOT_H - 5}
                        width={barW}
                        height={5}
                        rx="2.5"
                        fill="#E8ECE4"
                      />
                    )}

                    {(weeks.length <= 12 || idx % 2 === 0 || idx === weeks.length - 1) && (
                      <text
                        x={centerX}
                        y={BENTO_PAD_T + BENTO_PLOT_H + 17}
                        textAnchor="middle"
                        className="sv-axis-mono"
                      >
                        {w.weekLabel}
                      </text>
                    )}
                  </g>
                );
              })}

              {/* Weekly average dashed line + right pill */}
              {barChart.avgVal > 0 && (
                <g>
                  {(() => {
                    const avgY =
                      BENTO_PAD_T +
                      BENTO_PLOT_H -
                      (barChart.avgVal / barChart.maxVal) * BENTO_PLOT_H;
                    return (
                      <>
                        <line
                          x1={BENTO_PAD_L}
                          y1={avgY}
                          x2={BENTO_PAD_L + BENTO_PLOT_W}
                          y2={avgY}
                          stroke="#5A646E"
                          strokeWidth="1.4"
                          strokeDasharray="5 4"
                        />
                        <rect
                          x={BENTO_PAD_L + BENTO_PLOT_W + 6}
                          y={avgY - 10}
                          width="84"
                          height="20"
                          rx="4"
                          fill="#14191F"
                        />
                        <text
                          x={BENTO_PAD_L + BENTO_PLOT_W + 48}
                          y={avgY + 3.5}
                          textAnchor="middle"
                          className="sv-avg-pill-text"
                        >
                          {barChart.formatVal(barChart.avgVal)}
                        </text>
                      </>
                    );
                  })()}
                </g>
              )}

              {/* Bar value labels rendered above dashed average line */}
              {weeks.map((w, idx) => {
                const val = barChart.vals[idx];
                const isHover = hoveredWeekIdx === idx;
                if (val <= 0 || !(weeks.length <= 12 || isHover)) return null;
                const slotW = BENTO_PLOT_W / Math.max(1, weeks.length);
                const centerX = BENTO_PAD_L + idx * slotW + slotW / 2;
                const barH = (val / barChart.maxVal) * BENTO_PLOT_H;
                const yTop = BENTO_PAD_T + BENTO_PLOT_H - barH;
                return (
                  <text
                    key={`lbl-${w.weekKey}`}
                    x={centerX}
                    y={Math.max(12, yTop - 6)}
                    textAnchor="middle"
                    className="sv-bar-top-label"
                    pointerEvents="none"
                  >
                    {barChart.formatVal(val)}
                  </text>
                );
              })}

              <line
                x1={BENTO_PAD_L}
                y1={BENTO_PAD_T + BENTO_PLOT_H}
                x2={BENTO_PAD_L + BENTO_PLOT_W}
                y2={BENTO_PAD_T + BENTO_PLOT_H}
                stroke="#CDD3C7"
              />
            </svg>
          ) : (
            <svg
              viewBox={`0 0 ${BENTO_CHART_W} ${BENTO_CHART_H}`}
              className="sv-svg"
              onMouseMove={(e) => {
                if (pmcDays.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const svgX = ((e.clientX - rect.left) / rect.width) * BENTO_CHART_W;
                const ratio = Math.max(0, Math.min(1, (svgX - BENTO_PAD_L) / BENTO_PLOT_W));
                setHoveredFormIdx(Math.round(ratio * (pmcDays.length - 1)));
              }}
              onMouseLeave={() => setHoveredFormIdx(null)}
            >
              {[formCurve.minY, 0, formCurve.maxY]
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .map((val) => {
                  const y = formCurve.yOf(val);
                  return (
                    <g key={val}>
                      <line
                        x1={BENTO_PAD_L}
                        y1={y}
                        x2={BENTO_PAD_L + BENTO_PLOT_W}
                        y2={y}
                        stroke={val === 0 ? '#BCC4B6' : '#E8ECE4'}
                        strokeDasharray={val === 0 ? '4 3' : undefined}
                      />
                      <text x={BENTO_PAD_L - 6} y={y + 3} textAnchor="end" className="sv-axis-mono">
                        {val}
                      </text>
                    </g>
                  );
                })}

              {formCurve.tsbArea && (
                <path d={formCurve.tsbArea} fill="rgba(45, 125, 95, 0.13)" />
              )}
              <path d={formCurve.tsbPath} fill="none" stroke="#2D7D5F" strokeWidth="1.65" />
              <path d={formCurve.atlPath} fill="none" stroke="#C83E3B" strokeWidth="1.85" />
              <path d={formCurve.ctlPath} fill="none" stroke="#1B5E9E" strokeWidth="2.3" />

              {[0, Math.floor(pmcDays.length / 3), Math.floor((pmcDays.length * 2) / 3), pmcDays.length - 1]
                .filter((idx, i, arr) => idx >= 0 && idx < pmcDays.length && arr.indexOf(idx) === i)
                .map((idx) => (
                  <text
                    key={idx}
                    x={formCurve.xOf(idx)}
                    y={BENTO_PAD_T + BENTO_PLOT_H + 17}
                    textAnchor={
                      idx === 0 ? 'start' : idx === pmcDays.length - 1 ? 'end' : 'middle'
                    }
                    className="sv-axis-mono"
                  >
                    {pmcDays[idx].label}
                  </text>
                ))}

              {hoveredFormIdx !== null && pmcDays[hoveredFormIdx] && (
                <g>
                  <line
                    x1={formCurve.xOf(hoveredFormIdx)}
                    y1={BENTO_PAD_T}
                    x2={formCurve.xOf(hoveredFormIdx)}
                    y2={BENTO_PAD_T + BENTO_PLOT_H}
                    stroke="#14191F"
                    strokeDasharray="3 3"
                    opacity="0.55"
                  />
                  <circle
                    cx={formCurve.xOf(hoveredFormIdx)}
                    cy={formCurve.yOf(pmcDays[hoveredFormIdx].ctl)}
                    r="3.8"
                    fill="#1B5E9E"
                  />
                  <circle
                    cx={formCurve.xOf(hoveredFormIdx)}
                    cy={formCurve.yOf(pmcDays[hoveredFormIdx].atl)}
                    r="3.8"
                    fill="#C83E3B"
                  />
                  <circle
                    cx={formCurve.xOf(hoveredFormIdx)}
                    cy={formCurve.yOf(pmcDays[hoveredFormIdx].tsb)}
                    r="3.8"
                    fill="#2D7D5F"
                  />
                </g>
              )}
            </svg>
          )}
        </div>
      </section>

      {/* Annual progress + season records (Strava / Garmin flavour) */}
      <div className="sv-c-progress-grid">
        <section className="sv-c-annual-card panel" aria-label="Progreso anual">
          <div className="sv-card-header">
            <div className="sv-card-header-left">
              <TrendingUp size={15} className="sv-icon-cobalt" aria-hidden="true" />
              <div>
                <h2 className="sv-card-title">Progreso anual · {annual.year}</h2>
                <p className="sv-card-sub">
                  {annual.elapsedPct.toFixed(0)}% del año transcurrido ·{' '}
                  {annual.activeMonths} {annual.activeMonths === 1 ? 'mes activo' : 'meses activos'}
                </p>
              </div>
            </div>
            <span className="sv-count-badge mono">
              {formatNumberEs(annual.totals.distanceKm)} km
            </span>
          </div>

          <div className="sv-c-annual-body">
            <div
              className="sv-c-annual-chart"
              role="img"
              aria-label={`Distancia mensual acumulada en ${annual.year}`}
            >
              {annual.months.map((month) => {
                const heightPct =
                  month.distanceKm > 0
                    ? Math.max(4, (month.distanceKm / annual.maxMonthDistanceKm) * 100)
                    : 0;
                return (
                  <div
                    key={month.monthIndex}
                    className={`sv-c-annual-col ${month.isCurrentMonth ? 'is-current' : ''} ${month.isFuture ? 'is-future' : ''}`}
                    title={`${month.label}: ${formatNumberEs(month.distanceKm, 1)} km · ${month.ridesCount} salidas · ${month.tss} TSS`}
                  >
                    <span className="sv-c-annual-value mono">
                      {month.distanceKm > 0 ? Math.round(month.distanceKm) : ''}
                    </span>
                    <div className="sv-c-annual-bar-track" aria-hidden="true">
                      <div className="sv-c-annual-bar" style={{ height: `${heightPct}%` }} />
                    </div>
                    <span className="sv-c-annual-month mono">{month.label}</span>
                  </div>
                );
              })}
            </div>

            <div className="sv-c-annual-stats tabular-nums">
              <div>
                <span>Distancia</span>
                <strong className="mono">
                  {formatNumberEs(annual.totals.distanceKm, 1)} km
                </strong>
              </div>
              <div>
                <span>Desnivel+</span>
                <strong className="mono is-ochre">
                  +{formatNumberEs(annual.totals.elevationGainM)} m
                </strong>
              </div>
              <div>
                <span>Tiempo</span>
                <strong className="mono">{formatDurationHm(annual.totals.movingTimeSec)}</strong>
              </div>
              <div>
                <span>Salidas</span>
                <strong className="mono">{annual.totals.ridesCount}</strong>
              </div>
            </div>
          </div>
        </section>

        <section className="sv-c-records-card panel" aria-label="Récords del año">
          <div className="sv-card-header">
            <div className="sv-card-header-left">
              <Award size={15} className="sv-icon-ochre" aria-hidden="true" />
              <div>
                <h2 className="sv-card-title">Récords del año</h2>
                <p className="sv-card-sub">Mejores marcas registradas en {annual.year}</p>
              </div>
            </div>
            <span className="sv-count-badge mono">{annual.records.length} marcas</span>
          </div>

          {annual.records.length > 0 ? (
            <ul className="sv-a-records-list">
              {annual.records.map((rec) => (
                <li key={rec.id} className="sv-a-record-row">
                  <span className={`sv-a-record-bar is-${rec.tone}`} aria-hidden="true" />
                  <div className="sv-a-record-info">
                    <span className="sv-a-record-label">{rec.label}</span>
                    <span className="sv-a-record-meta">
                      {rec.rideName} · {rec.dateLabel}
                    </span>
                  </div>
                  <div className="sv-a-record-val tabular-nums">
                    <strong className="mono">{rec.valueText}</strong>
                    {rec.subValue && <span className="mono">{rec.subValue}</span>}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sv-c-records-empty">Todavía no hay salidas registradas este año.</p>
          )}
        </section>
      </div>

      {/* Bottom 3-Card Bento Row */}
      <div className="sv-c-bottom-grid">
        {/* Card 1: Season Zones */}
        <section className="sv-c-subcard panel" aria-label="Zonas de la temporada">
          <div className="sv-card-header">
            <div>
              <h2 className="sv-card-title">Zonas de la temporada</h2>
              <p className="sv-card-sub">{dataset.zoneModeSubtitle}</p>
            </div>
            {dataset.canToggleZones && (
              <div className="sv-mini-switch" role="group" aria-label="Canal de zonas">
                <button
                  type="button"
                  className={dataset.zoneModeUsed === 'power' ? 'is-active' : ''}
                  onClick={() => onChangeZoneMode('power')}
                >
                  Pot.
                </button>
                <button
                  type="button"
                  className={dataset.zoneModeUsed === 'hr' ? 'is-active' : ''}
                  onClick={() => onChangeZoneMode('hr')}
                >
                  FC
                </button>
              </div>
            )}
          </div>

          <div className="sv-c-zones-body">
            <div className="sv-c-zones-stacked" aria-hidden="true">
              {seasonZones.map((z) =>
                z.pct > 0 ? (
                  <div
                    key={z.zone}
                    style={{ width: `${z.pct}%`, backgroundColor: z.color }}
                    title={`${z.zone} ${z.name}: ${z.pct}%`}
                  />
                ) : null,
              )}
            </div>

            <ul className="sv-c-zones-list">
              {seasonZones.map((z) => (
                <li key={z.zone} className="sv-c-zone-row tabular-nums">
                  <span className="sv-c-zone-code mono" style={{ borderColor: z.color, color: z.color }}>
                    {z.zone}
                  </span>
                  <span className="sv-c-zone-name">{z.name}</span>
                  <span className="sv-c-zone-time mono">{formatDurationHm(z.seconds)}</span>
                  <strong className="sv-c-zone-pct mono">{z.pct.toFixed(0)}%</strong>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Card 2: Top 3 Stages with mini elevation profiles */}
        <section className="sv-c-subcard panel" aria-label="Top 3 etapas destacadas">
          <div className="sv-card-header">
            <h2 className="sv-card-title">Top 3 etapas destacadas</h2>
            <span className="sv-count-badge mono">Por carga y desnivel</span>
          </div>

          <div className="sv-c-stages-list">
            {topStages.map((item) => (
              <article key={item.ride.id} className="sv-c-stage-row">
                <div className="sv-c-stage-info">
                  <div className="sv-c-stage-title-line">
                    <span className="sv-c-stage-rank mono">#{item.rank}</span>
                    <strong title={item.ride.name}>{item.ride.name}</strong>
                  </div>
                  <div className="sv-c-stage-meta mono tabular-nums">
                    <span>{item.dateLabel}</span>
                    <span>·</span>
                    <span>{item.terrainLabel}</span>
                    <span>·</span>
                    <span>{item.ride.summary.distanceKm.toFixed(1)} km</span>
                    <span>·</span>
                    <span className="is-ochre">+{Math.round(item.ride.summary.elevationGainM)} m</span>
                    {item.ride.summary.tss !== undefined && (
                      <>
                        <span>·</span>
                        <span>{Math.round(item.ride.summary.tss)} TSS</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="sv-c-stage-profile" title={`Altitud ${item.minEleM}–${item.maxEleM} m`}>
                  <svg viewBox="0 0 144 38" className="sv-c-profile-svg" aria-hidden="true">
                    <path d={item.profileAreaPath} fill="rgba(201, 122, 22, 0.16)" />
                    <path d={item.profileLinePath} fill="none" stroke="#C97A16" strokeWidth="1.6" />
                  </svg>
                  <span className="sv-c-profile-ele mono">
                    {item.minEleM}–{item.maxEleM} m
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Card 3: Compact 6-week Calendar */}
        <section className="sv-c-subcard panel" aria-label="Calendario últimas 6 semanas">
          <div className="sv-card-header">
            <h2 className="sv-card-title">Últimas 6 semanas</h2>
            <span className="sv-count-badge mono">
              {calendar6w.reduce((s, w) => s + w.ridesCount, 0)} sal.
            </span>
          </div>

          <div className="sv-c-cal-wrap">
            <div className="sv-c-cal-head">
              <span />
              {WEEKDAY_LETTER.map((l, i) => (
                <span key={l + i} className="mono">
                  {l}
                </span>
              ))}
            </div>

            <div className="sv-c-cal-rows">
              {calendar6w.map((w) => (
                <div key={w.weekKey} className="sv-c-cal-row">
                  <span className="sv-c-cal-week mono">{w.weekLabel}</span>
                  {w.days.map((d) => (
                    <button
                      key={d.dateIso}
                      type="button"
                      className={`sv-c-cal-cell mono ${d.isToday ? 'is-today' : ''} ${d.rides.length > 0 ? 'has-ride' : ''} ${d.isFuture ? 'is-future' : ''}`}
                      style={{
                        backgroundColor:
                          d.rides.length > 0 ? getIntensityColor(d.intensityLevel) : undefined,
                        color:
                          d.rides.length > 0
                            ? getIntensityTextColor(d.intensityLevel)
                            : undefined,
                      }}
                      onMouseEnter={() => setHoveredCalDay(d)}
                      onMouseLeave={() => setHoveredCalDay(null)}
                      aria-label={`${formatDateBadgeEs(d.dateIso)}: ${d.rides.length} salidas`}
                    >
                      {d.dayOfMonth}
                    </button>
                  ))}
                </div>
              ))}
            </div>

            <div className="sv-c-cal-foot tabular-nums">
              {hoveredCalDay ? (
                hoveredCalDay.rides.length > 0 ? (
                  <span>
                    <strong>{formatDateBadgeEs(hoveredCalDay.dateIso)}</strong> ·{' '}
                    {hoveredCalDay.rides.map((r) => r.name).join(', ')} ({hoveredCalDay.totalTss} TSS)
                  </span>
                ) : (
                  <span>
                    <strong>{formatDateBadgeEs(hoveredCalDay.dateIso)}</strong> ·{' '}
                    {hoveredCalDay.isFuture ? 'Próximo' : 'Descanso'}
                  </span>
                )
              ) : (
                <span className="sv-muted">Pasa el cursor por cualquier día del bloque.</span>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
