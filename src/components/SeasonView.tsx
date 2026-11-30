import { useMemo, useState } from 'react';
import { Calendar, CalendarDays, Flame, Mountain, Route, X } from 'lucide-react';
import {
  computeSeasonDataset,
  FORM_ZONES,
  formatDurationHm,
  formatNumberEs,
  PmcDayPoint,
  SeasonDataset,
  SeasonRange,
  TrainingLogDay,
} from '../lib/seasonAnalytics';
import { AthleteSettings, Ride } from '../types/ride';
import './SeasonView.css';

interface SeasonViewProps {
  rides: Ride[];
  settings: AthleteSettings;
  onOpenRide?: (rideId: string) => void;
}

const RANGE_OPTIONS: Array<{ id: SeasonRange; label: string }> = [
  { id: '4w', label: '4S' },
  { id: '8w', label: '8S' },
  { id: '12w', label: '12S' },
  { id: 'all', label: 'Todo' },
];

const WEEKDAY_SHORT = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const WEEKDAY_LETTER = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

type BubbleMetric = 'duration' | 'tss' | 'distance';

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

function SeasonFormHero({ dataset }: { dataset: SeasonDataset }) {
  const {
    formZone,
    formSpectrumPct,
    latestPmc,
    rampRatePerWeek,
    acRatio,
    acStatusLabel,
  } = dataset;
  const rampTone = getRampTone(rampRatePerWeek);

  return (
    <section className="sv-b-form-hero panel" aria-label="Estado de forma y carga aguda-crónica">
      <div className="sv-b-spectrum-col">
        <div className="sv-b-spectrum-top">
          <div>
            <h2 className="sv-card-title">Estado de forma (TSB)</h2>
            <p className="sv-card-sub">{formZone.shortNote}</p>
          </div>
          <span
            className="sv-b-form-badge"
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

        <div className="sv-b-spectrum-wrap">
          <div className="sv-b-spectrum-track" aria-hidden="true">
            {FORM_ZONES.map((zone) => (
              <div
                key={zone.id}
                className={`sv-b-spectrum-seg ${zone.id === formZone.id ? 'is-current' : ''}`}
                style={{
                  backgroundColor: zone.color,
                  opacity: zone.id === formZone.id ? 1 : 0.32,
                }}
              />
            ))}
            <div
              className="sv-b-spectrum-pin"
              style={{ left: `${formSpectrumPct}%` }}
              title={`TSB ${latestPmc.tsb >= 0 ? '+' : ''}${latestPmc.tsb.toFixed(1)} (${formZone.label})`}
            >
              <span className="sv-b-spectrum-pin-dot" />
            </div>
          </div>
          <div className="sv-b-spectrum-labels">
            {FORM_ZONES.map((zone) => (
              <div
                key={zone.id}
                className={`sv-b-spectrum-label ${zone.id === formZone.id ? 'is-current' : ''}`}
              >
                <span>{zone.label}</span>
                <span className="mono">{zone.rangeText}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="sv-b-kpi-strip tabular-nums">
        <div className="sv-b-kpi-cell">
          <span className="sv-b-kpi-name">Aptitud (CTL)</span>
          <div className="sv-b-kpi-main">
            <strong className="mono is-cobalt">{latestPmc.ctl.toFixed(1)}</strong>
            <span className={`sv-b-ramp-pill is-${rampTone} mono`}>
              {rampRatePerWeek >= 0 ? '+' : ''}
              {rampRatePerWeek.toFixed(1)}/sem
            </span>
          </div>
          <span className="sv-b-kpi-foot">Carga crónica 42 días</span>
        </div>

        <div className="sv-b-kpi-cell">
          <span className="sv-b-kpi-name">Fatiga (ATL)</span>
          <div className="sv-b-kpi-main">
            <strong className="mono is-crimson">{latestPmc.atl.toFixed(1)}</strong>
          </div>
          <span className="sv-b-kpi-foot">Carga aguda 7 días</span>
        </div>

        <div className="sv-b-kpi-cell">
          <span className="sv-b-kpi-name">Forma (TSB)</span>
          <div className="sv-b-kpi-main">
            <strong className="mono" style={{ color: formZone.color }}>
              {latestPmc.tsb >= 0 ? '+' : ''}
              {latestPmc.tsb.toFixed(1)}
            </strong>
          </div>
          <span className="sv-b-kpi-foot">{formZone.label}</span>
        </div>

        <div className="sv-b-kpi-cell">
          <span className="sv-b-kpi-name">Ratio A:C</span>
          <div className="sv-b-kpi-main">
            <strong className="mono">{acRatio !== null ? acRatio.toFixed(2) : '—'}</strong>
            <span className="sv-b-ac-pill">{acStatusLabel}</span>
          </div>
          <span className="sv-b-kpi-foot">Aguda ÷ Crónica</span>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
   Main View
   ============================================================================ */

export function SeasonView({ rides, settings, onOpenRide }: SeasonViewProps) {
  const [range, setRange] = useState<SeasonRange>('12w');

  const dataset = useMemo(
    () => computeSeasonDataset(rides, settings, range, 'power'),
    [rides, settings, range],
  );

  return (
    <div className="sv-root">
      <div className="sv-toolbar panel">
        <div className="sv-toolbar-left">
          <Calendar size={15} className="sv-icon-cobalt" aria-hidden="true" />
          <div className="sv-toolbar-heading">
            <strong>Resumen de temporada</strong>
            <span>
              {dataset.rangeLabel} · {dataset.totals.ridesCount} salidas
            </span>
          </div>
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
      ) : (
        <SeasonCalendarView dataset={dataset} settings={settings} onOpenRide={onOpenRide} />
      )}
    </div>
  );
}

/* ============================================================================
   Season view — intervals.icu style load calendar
   ============================================================================ */

const PMC_B_W = 400;
const PMC_B_H = 128;
const PMC_B_PAD_L = 30;
const PMC_B_PAD_R = 12;
const PMC_B_PAD_T = 10;
const PMC_B_PAD_B = 20;
const PMC_B_PLOT_W = PMC_B_W - PMC_B_PAD_L - PMC_B_PAD_R;
const PMC_B_PLOT_H = PMC_B_H - PMC_B_PAD_T - PMC_B_PAD_B;

function SeasonCalendarView({
  dataset,
  settings,
  onOpenRide,
}: {
  dataset: SeasonDataset;
  settings: AthleteSettings;
  onOpenRide?: (rideId: string) => void;
}) {
  const [bubbleMetric, setBubbleMetric] = useState<BubbleMetric>('duration');
  // Día seleccionado por clic: muestra el detalle compacto debajo del calendario.
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<{
    day: TrainingLogDay;
    weekIdx: number;
  } | null>(null);
  const [hoveredHeatmapIso, setHoveredHeatmapIso] = useState<string | null>(null);
  const [hoveredCompactPmcIdx, setHoveredCompactPmcIdx] = useState<number | null>(null);

  const { totals, activeWeekStreak, weeksDesc, heatmap12w, pmcDays, latestPmc } = dataset;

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

  const selectedDay = useMemo(() => {
    if (!selectedDayIso) return null;
    for (const w of weeksDesc) {
      const found = w.days.find((d) => d.dateIso === selectedDayIso);
      if (found) return found;
    }
    return null;
  }, [selectedDayIso, weeksDesc]);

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
      {/* Form spectrum + load KPIs */}
      <SeasonFormHero dataset={dataset} />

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
                              onClick={() =>
                                setSelectedDayIso((prev) =>
                                  prev === day.dateIso ? null : day.dateIso,
                                )
                              }
                              aria-pressed={selectedDayIso === day.dateIso}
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

      {/* Detalle compacto del día seleccionado (solo al hacer clic) */}
      {selectedDay && selectedDay.rides.length > 0 && (
        <section className="sv-b-day-detail panel" aria-label="Actividades del día seleccionado">
          <div className="sv-b-day-detail-head">
            <strong>{formatDateBadgeEs(selectedDay.dateIso)}</strong>
            <button
              type="button"
              className="sv-b-day-detail-close"
              onClick={() => setSelectedDayIso(null)}
              aria-label="Cerrar detalle del día"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </div>
          <ul className="sv-b-day-detail-list">
            {selectedDay.rides.map((ride) => (
              <li key={ride.id} className="sv-b-day-detail-item">
                <span className="sv-b-day-detail-name">{ride.name}</span>
                <span className="sv-b-day-detail-meta mono tabular-nums">
                  {ride.summary.distanceKm.toFixed(1)} km · {formatDurationHm(ride.summary.movingTimeSec)} · {ride.summary.tss ?? 0} TSS
                </span>
                {onOpenRide && (
                  <button
                    type="button"
                    className="sv-b-day-detail-open"
                    onClick={() => onOpenRide(ride.id)}
                  >
                    Abrir
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Bottom grid: Heatmap + Compact PMC */}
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

      </div>
    </div>
  );
}
