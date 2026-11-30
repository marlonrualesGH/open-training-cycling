import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { formatEs } from '../lib/rideInsights';
import {
  computeSeasonDataset,
  FORM_ZONES,
  formatDurationHm,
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

function getCalToken(level: 0 | 1 | 2 | 3 | 4): string {
  return `var(--cal-${level})`;
}

function getCalTextToken(level: 0 | 1 | 2 | 3 | 4): string {
  return level <= 2 ? 'var(--cal-text-low)' : 'var(--cal-text-high)';
}

function formatBubbleLabel(day: TrainingLogDay, metric: BubbleMetric): string {
  if (metric === 'tss') {
    return `${day.totalTss}`;
  }
  if (metric === 'distance') {
    return `${Math.round(day.totalDistanceKm)}k`;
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

function SeasonFormBand({ dataset }: { dataset: SeasonDataset }) {
  const { formZone, formSpectrumPct, latestPmc } = dataset;

  return (
    <section className="sv-form-band" data-r="" style={{ '--i': 2 } as React.CSSProperties} aria-label="Estado de forma y diagnóstico">
      <div className="sv-form-copy">
        <div className="sv-form-title-row">
          <h2>Estado de forma</h2>
          <span className="sv-form-status tabular-nums">
            <i style={{ background: formZone.color }} aria-hidden="true" />
            <span>
              {formZone.label} ({latestPmc.tsb >= 0 ? '+' : ''}
              {formatEs(latestPmc.tsb, 1)})
            </span>
          </span>
        </div>
        <p className="sv-form-diagnosis">{dataset.naturalDiagnosis}</p>
      </div>

      <div className="sv-spectrum-col">
        <div className="sv-spectrum-track" aria-hidden="true">
          {FORM_ZONES.map((zone) => (
            <div
              key={zone.id}
              className={`sv-spectrum-seg ${zone.id === formZone.id ? 'is-current' : ''}`}
              style={{ background: zone.color }}
            />
          ))}
          <div
            className="sv-spectrum-needle"
            style={{ left: `${formSpectrumPct}%` }}
            title={`TSB ${latestPmc.tsb >= 0 ? '+' : ''}${formatEs(latestPmc.tsb, 1)} (${formZone.label})`}
          />
        </div>
        <div className="sv-spectrum-labels">
          {FORM_ZONES.map((zone) => (
            <div
              key={zone.id}
              className={`sv-spectrum-label ${zone.id === formZone.id ? 'is-current' : ''}`}
            >
              <span>{zone.label}</span>
              <span className="tabular-nums">{zone.rangeText}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SeasonView({ rides, settings, onOpenRide }: SeasonViewProps) {
  const [range, setRange] = useState<SeasonRange>('12w');

  const dataset = useMemo(
    () => computeSeasonDataset(rides, settings, range, 'power'),
    [rides, settings, range],
  );

  return (
    <div className="sv-root">
      <div className="sv-title-block" data-r="" style={{ '--i': 0 } as React.CSSProperties}>
        <div>
          <h1>Temporada</h1>
          <p className="sv-meta tabular-nums">
            {dataset.rangeLabel}, {dataset.totals.ridesCount}{' '}
            {dataset.totals.ridesCount === 1 ? 'salida' : 'salidas'}. {dataset.calibrationLabel}.
          </p>
        </div>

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

      {rides.length === 0 ? (
        <section className="sv-empty rule-top">
          <h2>Sin salidas para analizar la temporada</h2>
          <p>
            Importa archivos .FIT o .GPX o descarga actividades desde Strava para construir tu
            curva CTL/ATL/TSB y el diario semanal de entrenamiento.
          </p>
        </section>
      ) : (
        <SeasonCalendarView dataset={dataset} settings={settings} onOpenRide={onOpenRide} />
      )}
    </div>
  );
}

const PMC_W = 540;
const PMC_H = 190;
const PMC_PAD_L = 34;
const PMC_PAD_R = 12;
const PMC_PAD_T = 14;
const PMC_PAD_B = 22;
const PMC_PLOT_W = PMC_W - PMC_PAD_L - PMC_PAD_R;
const PMC_PLOT_H = PMC_H - PMC_PAD_T - PMC_PAD_B;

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
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);
  const [hoveredDay, setHoveredDay] = useState<{
    day: TrainingLogDay;
    weekIdx: number;
  } | null>(null);
  const [hoveredHeatmapIso, setHoveredHeatmapIso] = useState<string | null>(null);
  const [hoveredPmcIdx, setHoveredPmcIdx] = useState<number | null>(null);

  const {
    totals,
    activeWeekStreak,
    weeksDesc,
    heatmap12w,
    pmcDays,
    latestPmc,
    rampRatePerWeek,
    acRatio,
    acStatusLabel,
    formZone,
  } = dataset;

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

  const pmcGeometry = useMemo(() => {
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
      PMC_PAD_L + (pmcDays.length > 1 ? (idx / (pmcDays.length - 1)) * PMC_PLOT_W : 0);
    const yOf = (val: number) =>
      PMC_PAD_T + PMC_PLOT_H - ((val - minY) / span) * PMC_PLOT_H;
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

  const activePmc =
    hoveredPmcIdx !== null && pmcDays[hoveredPmcIdx] ? pmcDays[hoveredPmcIdx] : latestPmc;

  return (
    <div className="sv-body">
      {/* 8-KPI Strip */}
      <dl
        className="sv-metrics tabular-nums"
        data-r=""
        style={{ '--i': 1 } as React.CSSProperties}
        aria-label="Indicadores de carga y volumen"
      >
        <div className="sv-metric">
          <dt>Aptitud (CTL)</dt>
          <dd>{formatEs(latestPmc.ctl, 1)}</dd>
          <span className="sv-metric-sub">
            {rampRatePerWeek >= 0 ? '+' : ''}
            {formatEs(rampRatePerWeek, 1)} / sem.
          </span>
        </div>

        <div className="sv-metric">
          <dt>Fatiga (ATL)</dt>
          <dd>{formatEs(latestPmc.atl, 1)}</dd>
          <span className="sv-metric-sub">Carga aguda 7 días</span>
        </div>

        <div className="sv-metric">
          <dt>Forma (TSB)</dt>
          <dd>
            {latestPmc.tsb >= 0 ? '+' : ''}
            {formatEs(latestPmc.tsb, 1)}
          </dd>
          <span className="sv-metric-sub">{formZone.label}</span>
        </div>

        <div className="sv-metric">
          <dt>Ratio A:C</dt>
          <dd>{acRatio !== null ? formatEs(acRatio, 2) : '—'}</dd>
          <span className="sv-metric-sub">{acStatusLabel}</span>
        </div>

        <div className="sv-metric">
          <dt>Racha activa</dt>
          <dd>
            {activeWeekStreak}
            <small>sem.</small>
          </dd>
          <span className="sv-metric-sub">{totals.activeDaysInRange} días con bici</span>
        </div>

        <div className="sv-metric">
          <dt>Horas acumuladas</dt>
          <dd>{formatDurationHm(totals.movingTimeSec)}</dd>
          <span className="sv-metric-sub">
            Media {formatEs(totals.avgWeeklyHours, 1)} h / sem.
          </span>
        </div>

        <div className="sv-metric">
          <dt>Distancia</dt>
          <dd>
            {formatEs(totals.distanceKm, 1)}
            <small>km</small>
          </dd>
          <span className="sv-metric-sub">
            {totals.ridesCount} sal. · {formatEs(totals.avgRideDistanceKm, 1)} km/sal.
          </span>
        </div>

        <div className="sv-metric">
          <dt>Desnivel positivo</dt>
          <dd>
            {formatEs(totals.elevationGainM)}
            <small>m</small>
          </dd>
          <span className="sv-metric-sub">Media {formatEs(totals.elevPerKm, 1)} m/km</span>
        </div>
      </dl>

      <SeasonFormBand dataset={dataset} />

      {/* Weekly Training Log Matrix */}
      <section className="sv-section" data-r="" style={{ '--i': 3 } as React.CSSProperties} aria-label="Calendario de carga semanal">
        <div className="sec-head">
          <div>
            <h2>Calendario de carga</h2>
            <p className="sec-note">
              {weeksDesc.length} semanas, burbuja proporcional a{' '}
              {bubbleMetric === 'duration'
                ? 'duración'
                : bubbleMetric === 'tss'
                  ? 'TSS'
                  : 'distancia'}
            </p>
          </div>

          <div className="sv-matrix-controls">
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

            <div className="sv-legend" aria-label="Escala de intensidad">
              <span>
                <i style={{ background: getCalToken(1) }} />
                Suave
              </span>
              <span>
                <i style={{ background: getCalToken(2) }} />
                Moderada
              </span>
              <span>
                <i style={{ background: getCalToken(3) }} />
                Alta
              </span>
              <span>
                <i style={{ background: getCalToken(4) }} />
                Máxima
              </span>
            </div>
          </div>
        </div>

        <div className="sv-matrix-scroll">
          <div className="sv-matrix-grid">
            <div className="sv-matrix-head">
              <div className="sv-col-week">Semana</div>
              {WEEKDAY_SHORT.map((dayName) => (
                <div key={dayName} className="sv-col-day">
                  {dayName}
                </div>
              ))}
            </div>

            {weeksDesc.map((week, weekIdx) => {
              const barPct =
                week.distanceKm > 0
                  ? Math.max(6, Math.round((week.distanceKm / maxWeekDistance) * 100))
                  : 0;
              return (
                <div
                  key={week.weekKey}
                  className={`sv-week-row ${week.isCurrentWeek ? 'is-current' : ''}`}
                >
                  <div className="sv-week-meta">
                    <div className="sv-week-title-line">
                      <strong>{week.weekRangeLabel}</strong>
                      {week.isCurrentWeek && <span className="sv-now-tag">Actual</span>}
                    </div>
                    <div className="sv-week-nums tabular-nums">
                      <span>{formatEs(week.distanceKm)} km</span>
                      <span>{formatDurationHm(week.movingTimeSec)}</span>
                      <span>+{formatEs(week.elevationGainM)} m</span>
                    </div>
                    <div className="sv-week-bar-row tabular-nums">
                      <div className="sv-week-bar-track" aria-hidden="true">
                        <div className="sv-week-bar-fill" style={{ width: `${barPct}%` }} />
                      </div>
                      <span className="sv-week-tss">{formatEs(week.tss)} TSS</span>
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
                        className={`sv-day-cell ${day.isToday ? 'is-today' : ''} ${day.isFuture ? 'is-future' : ''}`}
                      >
                        <span className="sv-day-num tabular-nums">{day.dayOfMonth}</span>

                        {hasRide ? (
                          <div className="sv-bubble-wrap">
                            <button
                              type="button"
                              className={`sv-bubble tabular-nums ${isHovered ? 'is-hovered' : ''} ${selectedDayIso === day.dateIso ? 'is-selected' : ''}`}
                              style={{
                                width: `${bubbleSize}px`,
                                height: `${bubbleSize}px`,
                                background: getCalToken(day.intensityLevel),
                                color: getCalTextToken(day.intensityLevel),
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
                              aria-label={`${day.rides.map((r) => r.name).join(', ')}: ${formatEs(day.totalDistanceKm, 1)} km, ${day.totalTss} TSS`}
                            >
                              <span>{formatBubbleLabel(day, bubbleMetric)}</span>
                              {day.rides.length > 1 && (
                                <em className="sv-multi-badge">+{day.rides.length}</em>
                              )}
                            </button>

                            {isHovered && (
                              <div
                                className={`sv-tooltip ${placePopoverLeft ? 'is-left' : 'is-right'} ${placePopoverBelow ? 'is-below' : 'is-above'}`}
                                role="tooltip"
                              >
                                <div className="sv-tip-date">{formatDateBadgeEs(day.dateIso)}</div>
                                {day.rides.map((ride) => (
                                  <div key={ride.id} className="sv-tip-ride">
                                    <strong>{ride.name}</strong>
                                    <span className="tabular-nums">
                                      {formatEs(ride.summary.distanceKm, 1)} km ·{' '}
                                      {formatDurationHm(ride.summary.movingTimeSec)} · +
                                      {formatEs(ride.summary.elevationGainM)} m
                                    </span>
                                    <span className="sv-tip-sub tabular-nums">
                                      {ride.summary.tss ?? 0} TSS
                                      {settings.hasPowerMeter && ride.summary.normalizedPowerW
                                        ? ` · NP ${formatEs(ride.summary.normalizedPowerW)} W`
                                        : ride.summary.avgHrBpm
                                          ? ` · ${formatEs(ride.summary.avgHrBpm)} ppm`
                                          : ''}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span
                            className={`sv-empty-dot ${day.isFuture ? 'is-future' : ''}`}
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

        {selectedDay && selectedDay.rides.length > 0 && (
          <div className="sv-day-detail" aria-label="Actividades del día seleccionado">
            <div className="sv-day-detail-head">
              <strong>{formatDateBadgeEs(selectedDay.dateIso)}</strong>
              <button
                type="button"
                className="sv-day-detail-close"
                onClick={() => setSelectedDayIso(null)}
                aria-label="Cerrar detalle del día"
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
            <ul className="sv-day-detail-list">
              {selectedDay.rides.map((ride) => (
                <li key={ride.id} className="sv-day-detail-item">
                  <span className="sv-day-detail-name">{ride.name}</span>
                  <span className="sv-day-detail-meta tabular-nums">
                    {formatEs(ride.summary.distanceKm, 1)} km,{' '}
                    {formatDurationHm(ride.summary.movingTimeSec)}, {ride.summary.tss ?? 0} TSS
                  </span>
                  {onOpenRide && (
                    <button
                      type="button"
                      className="btn sv-day-detail-open"
                      onClick={() => onOpenRide(ride.id)}
                    >
                      Abrir salida
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Bottom grid: 12-week Consistency + PMC Curve */}
      <div className="sv-bottom-grid" data-r="" style={{ '--i': 4 } as React.CSSProperties}>
        <section className="sv-sub-col rule-top" aria-label="Constancia de 12 semanas">
          <div className="sec-head">
            <h2>Constancia (12 semanas)</h2>
            <span className="sec-note tabular-nums">{heatmap12w.activeDaysCount} días activos</span>
          </div>

          <div className="sv-heatmap-wrap">
            <div className="sv-heatmap-months">
              <span />
              {Array.from({ length: 12 }).map((_, wIdx) => {
                const marker = heatmap12w.monthMarkers.find((m) => m.weekIndex === wIdx);
                return (
                  <span key={wIdx} className="sv-month-tag">
                    {marker ? marker.label : ''}
                  </span>
                );
              })}
            </div>

            <div className="sv-heatmap-body">
              <div className="sv-heatmap-weekdays">
                {WEEKDAY_LETTER.map((l, idx) => (
                  <span key={l + idx}>{idx % 2 === 0 ? l : ''}</span>
                ))}
              </div>

              <div className="sv-heatmap-cells">
                {Array.from({ length: 12 }).map((_, wIdx) => (
                  <div key={wIdx} className="sv-heatmap-col">
                    {heatmap12w.days
                      .filter((d) => d.weekIndex === wIdx)
                      .map((cell) => (
                        <button
                          key={cell.dateIso}
                          type="button"
                          className={`sv-heat-cell ${cell.isToday ? 'is-today' : ''} ${cell.isFuture ? 'is-future' : ''}`}
                          style={{ background: getCalToken(cell.intensityLevel) }}
                          onMouseEnter={() => setHoveredHeatmapIso(cell.dateIso)}
                          onMouseLeave={() => setHoveredHeatmapIso(null)}
                          aria-label={`${cell.label}: ${cell.ridesCount} salidas, ${cell.tss} TSS`}
                        />
                      ))}
                  </div>
                ))}
              </div>
            </div>

            <div className="sv-heatmap-foot tabular-nums">
              {hoveredHeatCell ? (
                <span>
                  <strong>{hoveredHeatCell.label}</strong> —{' '}
                  {hoveredHeatCell.ridesCount > 0
                    ? `${hoveredHeatCell.rideNames.join(', ')} (${formatEs(hoveredHeatCell.distanceKm, 1)} km, ${hoveredHeatCell.tss} TSS)`
                    : hoveredHeatCell.isFuture
                      ? 'Día próximo'
                      : 'Día de descanso'}
                </span>
              ) : (
                <span>{heatmap12w.totalRidesCount} salidas en los últimos 84 días</span>
              )}
            </div>
          </div>
        </section>

        <section className="sv-sub-col rule-top" aria-label="Curva de aptitud, fatiga y forma">
          <div className="sec-head">
            <h2>Curva CTL / ATL / TSB</h2>
            <div className="sv-pmc-readout tabular-nums">
              <span>
                <i style={{ background: 'var(--ink)' }} />
                CTL {formatEs(activePmc.ctl, 1)}
              </span>
              <span>
                <i style={{ background: 'var(--accent)' }} />
                ATL {formatEs(activePmc.atl, 1)}
              </span>
              <span>
                <i style={{ background: 'var(--c-speed)' }} />
                TSB {activePmc.tsb >= 0 ? '+' : ''}
                {formatEs(activePmc.tsb, 1)}
              </span>
            </div>
          </div>

          <div className="sv-pmc-wrap">
            <svg
              viewBox={`0 0 ${PMC_W} ${PMC_H}`}
              className="sv-pmc-svg"
              onMouseMove={(e) => {
                if (pmcDays.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const svgX = ((e.clientX - rect.left) / rect.width) * PMC_W;
                const ratio = Math.max(0, Math.min(1, (svgX - PMC_PAD_L) / PMC_PLOT_W));
                setHoveredPmcIdx(Math.round(ratio * (pmcDays.length - 1)));
              }}
              onMouseLeave={() => setHoveredPmcIdx(null)}
              role="img"
              aria-label="Curva de aptitud crónica, fatiga aguda y forma"
            >
              {[pmcGeometry.minY, 0, pmcGeometry.maxY]
                .filter((v, idx, arr) => arr.indexOf(v) === idx)
                .map((val) => {
                  const y = pmcGeometry.yOf(val);
                  return (
                    <g key={val}>
                      <line
                        x1={PMC_PAD_L}
                        y1={y}
                        x2={PMC_PAD_L + PMC_PLOT_W}
                        y2={y}
                        className={val === 0 ? 'sv-pmc-zero' : 'sv-pmc-grid'}
                      />
                      <text x={PMC_PAD_L - 6} y={y + 3} textAnchor="end" className="sv-axis-txt">
                        {val}
                      </text>
                    </g>
                  );
                })}

              {pmcGeometry.tsbArea && (
                <path d={pmcGeometry.tsbArea} fill="var(--c-speed)" fillOpacity="0.12" />
              )}
              <path d={pmcGeometry.tsbPath} fill="none" stroke="var(--c-speed)" strokeWidth="1.4" />
              <path d={pmcGeometry.atlPath} fill="none" stroke="var(--accent)" strokeWidth="1.6" />
              <path d={pmcGeometry.ctlPath} fill="none" stroke="var(--ink)" strokeWidth="2" />

              {[0, Math.floor(pmcDays.length / 2), pmcDays.length - 1]
                .filter((idx) => idx >= 0 && idx < pmcDays.length)
                .map((idx) => (
                  <text
                    key={idx}
                    x={pmcGeometry.xOf(idx)}
                    y={PMC_PAD_T + PMC_PLOT_H + 16}
                    textAnchor={
                      idx === 0 ? 'start' : idx === pmcDays.length - 1 ? 'end' : 'middle'
                    }
                    className="sv-axis-txt"
                  >
                    {pmcDays[idx].label}
                  </text>
                ))}

              {hoveredPmcIdx !== null && pmcDays[hoveredPmcIdx] && (
                <g pointerEvents="none">
                  <line
                    x1={pmcGeometry.xOf(hoveredPmcIdx)}
                    y1={PMC_PAD_T}
                    x2={pmcGeometry.xOf(hoveredPmcIdx)}
                    y2={PMC_PAD_T + PMC_PLOT_H}
                    stroke="var(--accent)"
                    strokeWidth="1"
                  />
                  <circle
                    cx={pmcGeometry.xOf(hoveredPmcIdx)}
                    cy={pmcGeometry.yOf(pmcDays[hoveredPmcIdx].ctl)}
                    r="3.2"
                    fill="var(--ink)"
                  />
                  <circle
                    cx={pmcGeometry.xOf(hoveredPmcIdx)}
                    cy={pmcGeometry.yOf(pmcDays[hoveredPmcIdx].atl)}
                    r="3.2"
                    fill="var(--accent)"
                  />
                  <circle
                    cx={pmcGeometry.xOf(hoveredPmcIdx)}
                    cy={pmcGeometry.yOf(pmcDays[hoveredPmcIdx].tsb)}
                    r="3.2"
                    fill="var(--c-speed)"
                  />
                </g>
              )}
            </svg>
          </div>

          <div className="sv-pmc-foot tabular-nums">
            <span>{activePmc.fullDateLabel}</span>
            <span>{dataset.formZone.label}</span>
          </div>
        </section>
      </div>
    </div>
  );
}
