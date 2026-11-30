import { useMemo, useState } from 'react';
import { CalendarRange, TrendingUp } from 'lucide-react';
import { computeFitnessTrend, computeWeeklyVolume } from '../lib/analytics';
import { AthleteSettings, Ride } from '../types/ride';
import './SeasonView.css';

interface SeasonViewProps {
  rides: Ride[];
  settings: AthleteSettings;
}

const VOL_W = 580;
const VOL_H = 240;
const VOL_PAD_L = 44;
const VOL_PAD_R = 48;
const VOL_PAD_T = 20;
const VOL_PAD_B = 34;
const VOL_PLOT_W = VOL_W - VOL_PAD_L - VOL_PAD_R;
const VOL_PLOT_H = VOL_H - VOL_PAD_T - VOL_PAD_B;

const PMC_W = 580;
const PMC_H = 240;
const PMC_PAD_L = 42;
const PMC_PAD_R = 18;
const PMC_PAD_T = 20;
const PMC_PAD_B = 34;
const PMC_PLOT_W = PMC_W - PMC_PAD_L - PMC_PAD_R;
const PMC_PLOT_H = PMC_H - PMC_PAD_T - PMC_PAD_B;

function getFormLabel(tsb: number): { text: string; tone: 'fresh' | 'optimal' | 'load' } {
  if (tsb >= 8) return { text: 'Fresco', tone: 'fresh' };
  if (tsb >= -12) return { text: 'Óptimo', tone: 'optimal' };
  return { text: 'Carga alta', tone: 'load' };
}

export function SeasonView({ rides, settings }: SeasonViewProps) {
  const weekly = useMemo(() => computeWeeklyVolume(rides), [rides]);
  const fitness = useMemo(() => computeFitnessTrend(rides), [rides]);

  const [hoveredWeekIdx, setHoveredWeekIdx] = useState<number | null>(null);
  const [hoveredDayIdx, setHoveredDayIdx] = useState<number | null>(null);

  const periodTotals = useMemo(() => {
    return weekly.reduce(
      (acc, w) => ({
        rides: acc.rides + w.ridesCount,
        distanceKm: acc.distanceKm + w.distanceKm,
        elevationGainM: acc.elevationGainM + w.elevationGainM,
        tss: acc.tss + w.tss,
      }),
      { rides: 0, distanceKm: 0, elevationGainM: 0, tss: 0 },
    );
  }, [weekly]);

  const latestFitness = fitness[fitness.length - 1] ?? {
    dateIso: '',
    label: 'Hoy',
    ctl: 0,
    atl: 0,
    tsb: 0,
  };
  const formBadge = getFormLabel(latestFitness.tsb);

  // Weekly volume scaling
  const maxDistKm = useMemo(
    () => Math.max(20, Math.ceil(Math.max(...weekly.map((w) => w.distanceKm)) / 20) * 20),
    [weekly],
  );
  const maxElevM = useMemo(
    () => Math.max(500, Math.ceil(Math.max(...weekly.map((w) => w.elevationGainM)) / 500) * 500),
    [weekly],
  );

  // Fitness trend scaling
  const pmcScale = useMemo(() => {
    let minVal = 0;
    let maxVal = 20;
    for (const d of fitness) {
      minVal = Math.min(minVal, d.ctl, d.atl, d.tsb);
      maxVal = Math.max(maxVal, d.ctl, d.atl, d.tsb);
    }
    const minY = Math.floor((minVal - 5) / 10) * 10;
    const maxY = Math.ceil((maxVal + 5) / 10) * 10;
    const span = Math.max(20, maxY - minY);
    const yOf = (v: number) => PMC_PAD_T + PMC_PLOT_H - ((v - minY) / span) * PMC_PLOT_H;
    const xOf = (idx: number) =>
      PMC_PAD_L + (fitness.length > 1 ? (idx / (fitness.length - 1)) * PMC_PLOT_W : 0);

    const buildLine = (pick: (d: (typeof fitness)[number]) => number) =>
      fitness
        .map((d, i) => `${i === 0 ? 'M' : 'L'}${xOf(i).toFixed(1)},${yOf(pick(d)).toFixed(1)}`)
        .join(' ');

    const zeroY = yOf(0);
    const tsbLine = buildLine((d) => d.tsb);
    const tsbArea =
      fitness.length > 1
        ? `${tsbLine} L${xOf(fitness.length - 1).toFixed(1)},${zeroY.toFixed(1)} L${xOf(0).toFixed(1)},${zeroY.toFixed(1)} Z`
        : '';

    return {
      minY,
      maxY,
      zeroY,
      yOf,
      xOf,
      ctlPath: buildLine((d) => d.ctl),
      atlPath: buildLine((d) => d.atl),
      tsbPath: tsbLine,
      tsbArea,
      yTicks: [minY, 0, Math.round(maxY / 2), maxY].filter(
        (val, idx, arr) => arr.indexOf(val) === idx,
      ),
    };
  }, [fitness]);

  const activeWeek = hoveredWeekIdx !== null ? weekly[hoveredWeekIdx] : null;
  const activeDay = hoveredDayIdx !== null ? fitness[hoveredDayIdx] : latestFitness;

  return (
    <div className="season-view">
      <div className="season-header-card panel">
        <div className="season-title-row">
          <div>
            <h1 className="season-title">Resumen de temporada</h1>
            <p className="season-sub">
              Volumen semanal (últimas 8 semanas) y carga de entrenamiento CTL / ATL / TSB (42 días) ·{' '}
              {settings.hasPowerMeter
                ? `FTP ${settings.ftpWatts} W`
                : `FC máx ${settings.maxHrBpm} ppm`}
            </p>
          </div>
          <span className={`season-form-pill is-${formBadge.tone}`}>
            Forma: <strong>{formBadge.text}</strong>
          </span>
        </div>

        <div className="season-kpi-grid tabular-nums">
          <div className="season-kpi">
            <span className="season-kpi-label">Salidas (8 sem.)</span>
            <strong className="season-kpi-val mono">{periodTotals.rides}</strong>
          </div>
          <div className="season-kpi">
            <span className="season-kpi-label">Distancia acumulada</span>
            <strong className="season-kpi-val mono">{periodTotals.distanceKm.toFixed(1)} km</strong>
          </div>
          <div className="season-kpi">
            <span className="season-kpi-label">Desnivel+ acumulado</span>
            <strong className="season-kpi-val mono is-ele">+{periodTotals.elevationGainM} m</strong>
          </div>
          <div className="season-kpi">
            <span className="season-kpi-label">TSS total</span>
            <strong className="season-kpi-val mono is-tss">{periodTotals.tss}</strong>
          </div>
          <div className="season-kpi">
            <span className="season-kpi-label">Aptitud (CTL)</span>
            <strong className="season-kpi-val mono is-ctl">{latestFitness.ctl.toFixed(1)}</strong>
          </div>
          <div className="season-kpi">
            <span className="season-kpi-label">Fatiga / Forma</span>
            <strong className="season-kpi-val mono">
              <span className="is-atl">{latestFitness.atl.toFixed(1)}</span>
              {' / '}
              <span className="is-tsb">
                {latestFitness.tsb >= 0 ? '+' : ''}
                {latestFitness.tsb.toFixed(1)}
              </span>
            </strong>
          </div>
        </div>
      </div>

      <div className="season-charts-grid">
        {/* Weekly Volume Bar Chart */}
        <section className="season-chart-card panel" aria-label="Volumen semanal">
          <div className="season-chart-header">
            <div className="season-chart-title-group">
              <CalendarRange size={15} className="season-icon-vol" aria-hidden="true" />
              <h2>Distancia y desnivel+ semanal</h2>
            </div>
            <div className="season-legend">
              <span className="season-legend-item">
                <span className="season-swatch is-dist" />
                Distancia (km)
              </span>
              <span className="season-legend-item">
                <span className="season-swatch is-ele" />
                Desnivel+ (m)
              </span>
            </div>
          </div>

          <div className="season-readout-bar tabular-nums">
            {activeWeek ? (
              <>
                <span>
                  Semana <strong>{activeWeek.weekLabel}</strong>
                </span>
                <span>·</span>
                <span className="is-ctl">
                  <strong>{activeWeek.distanceKm.toFixed(1)}</strong> km
                </span>
                <span>·</span>
                <span className="is-ele">
                  <strong>+{activeWeek.elevationGainM}</strong> m
                </span>
                <span>·</span>
                <span>
                  TSS <strong>{activeWeek.tss}</strong> ({activeWeek.ridesCount} salidas)
                </span>
              </>
            ) : (
              <span className="season-readout-hint">
                Pasa el cursor sobre una semana para ver su distancia, desnivel y TSS.
              </span>
            )}
          </div>

          <div className="season-svg-wrap">
            <svg viewBox={`0 0 ${VOL_W} ${VOL_H}`} className="season-svg">
              {[0, 0.5, 1].map((t, i) => {
                const y = VOL_PAD_T + VOL_PLOT_H - t * VOL_PLOT_H;
                return (
                  <g key={i}>
                    <line
                      x1={VOL_PAD_L}
                      y1={y}
                      x2={VOL_PAD_L + VOL_PLOT_W}
                      y2={y}
                      stroke="#E8ECE4"
                      strokeWidth="1"
                    />
                    <text x={VOL_PAD_L - 6} y={y + 3} textAnchor="end" className="season-axis-text">
                      {Math.round(t * maxDistKm)} km
                    </text>
                    <text
                      x={VOL_PAD_L + VOL_PLOT_W + 6}
                      y={y + 3}
                      textAnchor="start"
                      className="season-axis-text"
                      fill="#C97A16"
                    >
                      {Math.round(t * maxElevM)} m
                    </text>
                  </g>
                );
              })}

              {weekly.map((w, idx) => {
                const slotW = VOL_PLOT_W / weekly.length;
                const centerX = VOL_PAD_L + idx * slotW + slotW / 2;
                const barW = Math.min(18, slotW * 0.28);
                const distH = (w.distanceKm / maxDistKm) * VOL_PLOT_H;
                const eleH = (w.elevationGainM / maxElevM) * VOL_PLOT_H;
                const isHovered = hoveredWeekIdx === idx;

                return (
                  <g
                    key={w.weekLabel + idx}
                    onMouseEnter={() => setHoveredWeekIdx(idx)}
                    onMouseLeave={() => setHoveredWeekIdx(null)}
                    className="season-bar-group"
                  >
                    <rect
                      x={VOL_PAD_L + idx * slotW}
                      y={VOL_PAD_T}
                      width={slotW}
                      height={VOL_PLOT_H}
                      fill={isHovered ? 'rgba(27, 94, 158, 0.05)' : 'transparent'}
                    />
                    <rect
                      x={centerX - barW - 2}
                      y={VOL_PAD_T + VOL_PLOT_H - distH}
                      width={barW}
                      height={Math.max(0, distH)}
                      rx="2"
                      fill="#1B5E9E"
                      opacity={isHovered ? 1 : 0.88}
                    />
                    <rect
                      x={centerX + 2}
                      y={VOL_PAD_T + VOL_PLOT_H - eleH}
                      width={barW}
                      height={Math.max(0, eleH)}
                      rx="2"
                      fill="#C97A16"
                      opacity={isHovered ? 1 : 0.88}
                    />
                    <text
                      x={centerX}
                      y={VOL_PAD_T + VOL_PLOT_H + 17}
                      textAnchor="middle"
                      className="season-axis-text"
                    >
                      {w.weekLabel}
                    </text>
                  </g>
                );
              })}

              <line
                x1={VOL_PAD_L}
                y1={VOL_PAD_T + VOL_PLOT_H}
                x2={VOL_PAD_L + VOL_PLOT_W}
                y2={VOL_PAD_T + VOL_PLOT_H}
                stroke="#CDD3C7"
              />
            </svg>
          </div>
        </section>

        {/* Fitness / Fatigue / Form (CTL/ATL/TSB) SVG Chart */}
        <section className="season-chart-card panel" aria-label="Aptitud, fatiga y forma">
          <div className="season-chart-header">
            <div className="season-chart-title-group">
              <TrendingUp size={15} className="season-icon-pmc" aria-hidden="true" />
              <h2>Aptitud, fatiga y forma (42 días)</h2>
            </div>
            <div className="season-legend">
              <span className="season-legend-item">
                <span className="season-swatch is-dist" />
                CTL
              </span>
              <span className="season-legend-item">
                <span className="season-swatch is-atl" />
                ATL
              </span>
              <span className="season-legend-item">
                <span className="season-swatch is-tsb" />
                TSB
              </span>
            </div>
          </div>

          <div className="season-readout-bar tabular-nums">
            <span>
              <strong>{activeDay.label}</strong>
            </span>
            <span>·</span>
            <span className="is-ctl">
              CTL <strong>{activeDay.ctl.toFixed(1)}</strong>
            </span>
            <span>·</span>
            <span className="is-atl">
              ATL <strong>{activeDay.atl.toFixed(1)}</strong>
            </span>
            <span>·</span>
            <span className="is-tsb">
              TSB <strong>{activeDay.tsb >= 0 ? `+${activeDay.tsb.toFixed(1)}` : activeDay.tsb.toFixed(1)}</strong>
            </span>
          </div>

          <div className="season-svg-wrap">
            <svg
              viewBox={`0 0 ${PMC_W} ${PMC_H}`}
              className="season-svg"
              onMouseMove={(e) => {
                if (fitness.length === 0) return;
                const rect = e.currentTarget.getBoundingClientRect();
                if (rect.width <= 0) return;
                const svgX = ((e.clientX - rect.left) / rect.width) * PMC_W;
                const ratio = Math.max(0, Math.min(1, (svgX - PMC_PAD_L) / PMC_PLOT_W));
                const idx = Math.round(ratio * (fitness.length - 1));
                setHoveredDayIdx(idx);
              }}
              onMouseLeave={() => setHoveredDayIdx(null)}
            >
              {pmcScale.yTicks.map((val) => {
                const y = pmcScale.yOf(val);
                return (
                  <g key={val}>
                    <line
                      x1={PMC_PAD_L}
                      y1={y}
                      x2={PMC_PAD_L + PMC_PLOT_W}
                      y2={y}
                      stroke={val === 0 ? '#CDD3C7' : '#E8ECE4'}
                      strokeWidth={val === 0 ? '1.2' : '1'}
                      strokeDasharray={val === 0 ? '4 3' : undefined}
                    />
                    <text x={PMC_PAD_L - 6} y={y + 3} textAnchor="end" className="season-axis-text">
                      {val}
                    </text>
                  </g>
                );
              })}

              {pmcScale.tsbArea && (
                <path d={pmcScale.tsbArea} fill="rgba(45, 125, 95, 0.1)" />
              )}

              <path d={pmcScale.tsbPath} fill="none" stroke="#2D7D5F" strokeWidth="1.6" />
              <path d={pmcScale.atlPath} fill="none" stroke="#C83E3B" strokeWidth="1.75" />
              <path d={pmcScale.ctlPath} fill="none" stroke="#1B5E9E" strokeWidth="2.1" />

              {/* X-axis sample labels */}
              {[0, 14, 28, fitness.length - 1]
                .filter((idx) => idx >= 0 && idx < fitness.length)
                .map((idx) => (
                  <text
                    key={idx}
                    x={pmcScale.xOf(idx)}
                    y={PMC_PAD_T + PMC_PLOT_H + 17}
                    textAnchor={idx === 0 ? 'start' : idx === fitness.length - 1 ? 'end' : 'middle'}
                    className="season-axis-text"
                  >
                    {fitness[idx].label}
                  </text>
                ))}

              {hoveredDayIdx !== null && fitness[hoveredDayIdx] && (
                <g>
                  <line
                    x1={pmcScale.xOf(hoveredDayIdx)}
                    y1={PMC_PAD_T}
                    x2={pmcScale.xOf(hoveredDayIdx)}
                    y2={PMC_PAD_T + PMC_PLOT_H}
                    stroke="#14191F"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.6"
                  />
                  <circle
                    cx={pmcScale.xOf(hoveredDayIdx)}
                    cy={pmcScale.yOf(fitness[hoveredDayIdx].ctl)}
                    r="3.5"
                    fill="#1B5E9E"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={pmcScale.xOf(hoveredDayIdx)}
                    cy={pmcScale.yOf(fitness[hoveredDayIdx].atl)}
                    r="3.5"
                    fill="#C83E3B"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={pmcScale.xOf(hoveredDayIdx)}
                    cy={pmcScale.yOf(fitness[hoveredDayIdx].tsb)}
                    r="3.5"
                    fill="#2D7D5F"
                    stroke="#FFFFFF"
                    strokeWidth="1.5"
                  />
                </g>
              )}
            </svg>
          </div>
        </section>
      </div>
    </div>
  );
}
