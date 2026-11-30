import { useMemo, useState } from 'react';
import { Activity } from 'lucide-react';
import { getGradeColor } from '../lib/rideInsights';
import { Ride, TrackPoint } from '../types/ride';
import './TelemetryChart.css';

export interface HighlightedTelemetryRange {
  startIndex: number;
  endIndex: number;
  label: string;
  category?: string;
}

interface TelemetryChartProps {
  ride: Ride;
  hoveredIndex: number | null;
  onHoverIndex: (idx: number | null) => void;
  hasPowerMeter?: boolean;
  highlightedRange?: HighlightedTelemetryRange | null;
}

type OverlayKey = 'power' | 'hr' | 'speed' | 'cadence';

interface OverlayConfig {
  key: OverlayKey;
  label: string;
  unit: string;
  color: string;
  accessor: (p: TrackPoint) => number | undefined;
}

const OVERLAYS: OverlayConfig[] = [
  {
    key: 'power',
    label: 'Potencia',
    unit: 'W',
    color: '#1B5E9E',
    accessor: (p) => p.powerW,
  },
  {
    key: 'hr',
    label: 'Frecuencia cardíaca',
    unit: 'ppm',
    color: '#C83E3B',
    accessor: (p) => p.heartRateBpm,
  },
  {
    key: 'speed',
    label: 'Velocidad',
    unit: 'km/h',
    color: '#0F766E',
    accessor: (p) => p.speedKmh,
  },
  {
    key: 'cadence',
    label: 'Cadencia',
    unit: 'rpm',
    color: '#2D7D5F',
    accessor: (p) => p.cadenceRpm,
  },
];

const CHART_W = 720;
const CHART_H = 290;
const PAD_L = 50;
const PAD_R = 64;
const PAD_T = 20;
const PAD_B = 30;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

export function TelemetryChart({
  ride,
  hoveredIndex,
  onHoverIndex,
  hasPowerMeter = true,
  highlightedRange = null,
}: TelemetryChartProps) {
  const visibleOverlays = useMemo(
    () => (hasPowerMeter ? OVERLAYS : OVERLAYS.filter((o) => o.key !== 'power')),
    [hasPowerMeter],
  );

  const availability = useMemo(() => {
    return {
      power: hasPowerMeter && ride.points.some((p) => p.powerW !== undefined),
      hr: ride.points.some((p) => p.heartRateBpm !== undefined),
      speed: ride.points.some((p) => p.speedKmh !== undefined),
      cadence: ride.points.some((p) => p.cadenceRpm !== undefined),
      elevation: ride.points.some((p) => p.elevationM !== undefined),
    };
  }, [ride.points, hasPowerMeter]);

  const [enabled, setEnabled] = useState<Record<OverlayKey, boolean>>({
    power: true,
    hr: true,
    speed: false,
    cadence: false,
  });

  const toggleOverlay = (key: OverlayKey) => {
    setEnabled((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const chartData = useMemo(() => {
    const pts = ride.points;
    if (pts.length < 2) return null;

    const totalDistM = pts[pts.length - 1].distanceM;
    const useTimeX = totalDistM <= 50;
    const maxX = useTimeX ? Math.max(1, pts[pts.length - 1].timeSec) : Math.max(1, totalDistM);

    const xOf = (p: TrackPoint) => {
      const val = useTimeX ? p.timeSec : p.distanceM;
      return PAD_L + (val / maxX) * PLOT_W;
    };

    // Elevation bounds
    let minEle = Infinity;
    let maxEle = -Infinity;
    for (const p of pts) {
      if (p.elevationM !== undefined) {
        if (p.elevationM < minEle) minEle = p.elevationM;
        if (p.elevationM > maxEle) maxEle = p.elevationM;
      }
    }
    const hasEle = Number.isFinite(minEle) && Number.isFinite(maxEle);
    const elePad = hasEle ? Math.max(20, (maxEle - minEle) * 0.12) : 0;
    const eleMin = hasEle ? Math.floor((minEle - elePad) / 10) * 10 : 0;
    const eleMax = hasEle ? Math.ceil((maxEle + elePad) / 10) * 10 : 100;
    const eleSpan = Math.max(10, eleMax - eleMin);

    const yEleOf = (ele: number) => PAD_T + PLOT_H - ((ele - eleMin) / eleSpan) * PLOT_H;

    // Sample points cleanly for crisp SVG paths while preserving index mapping
    const step = pts.length > 480 ? Math.ceil(pts.length / 420) : 1;
    const sampledIndices: number[] = [];
    for (let i = 0; i < pts.length; i += step) sampledIndices.push(i);
    if (sampledIndices[sampledIndices.length - 1] !== pts.length - 1) {
      sampledIndices.push(pts.length - 1);
    }

    // Elevation path + silhouette area
    let eleLine = '';
    let eleArea = '';
    if (hasEle) {
      const coords: Array<{ x: number; y: number }> = [];
      for (const idx of sampledIndices) {
        const p = pts[idx];
        if (p.elevationM !== undefined) {
          coords.push({ x: xOf(p), y: yEleOf(p.elevationM) });
        }
      }
      if (coords.length >= 2) {
        eleLine = coords
          .map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
          .join(' ');
        const bottomY = (PAD_T + PLOT_H).toFixed(1);
        eleArea = `${eleLine} L${coords[coords.length - 1].x.toFixed(1)},${bottomY} L${coords[0].x.toFixed(1)},${bottomY} Z`;
      }
    }

    // Overlay series
    const series = visibleOverlays
      .filter((o) => availability[o.key] && enabled[o.key])
      .map((cfg) => {
        let minV = Infinity;
        let maxV = -Infinity;
        for (const p of pts) {
          const v = cfg.accessor(p);
          if (v !== undefined && Number.isFinite(v)) {
            if (v < minV) minV = v;
            if (v > maxV) maxV = v;
          }
        }
        if (!Number.isFinite(minV)) {
          minV = 0;
          maxV = 100;
        }
        const floorMin =
          cfg.key === 'power' || cfg.key === 'cadence' || cfg.key === 'speed'
            ? 0
            : Math.max(40, Math.floor(minV - 10));
        const ceilMax = Math.max(floorMin + 10, Math.ceil(maxV * 1.08));
        const span = ceilMax - floorMin;
        const yOf = (v: number) => PAD_T + PLOT_H - ((v - floorMin) / span) * PLOT_H;

        const segments: string[] = [];
        let penDown = false;
        for (const idx of sampledIndices) {
          const p = pts[idx];
          const v = cfg.accessor(p);
          if (v !== undefined && Number.isFinite(v)) {
            segments.push(`${penDown ? 'L' : 'M'}${xOf(p).toFixed(1)},${yOf(v).toFixed(1)}`);
            penDown = true;
          } else {
            penDown = false;
          }
        }

        return {
          cfg,
          path: segments.join(' '),
          min: floorMin,
          max: ceilMax,
          yOf,
        };
      });

    const xTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({
      x: PAD_L + t * PLOT_W,
      label: useTimeX
        ? `${Math.round((t * maxX) / 60)} min`
        : `${((t * maxX) / 1000).toFixed(1)} km`,
    }));

    const eleTicks = hasEle
      ? [0, 0.5, 1].map((t) => {
          const val = eleMin + t * eleSpan;
          return { y: yEleOf(val), label: `${Math.round(val)} m` };
        })
      : [];

    return {
      useTimeX,
      maxX,
      xOf,
      hasEle,
      eleLine,
      eleArea,
      yEleOf,
      eleTicks,
      xTicks,
      series,
    };
  }, [ride.points, availability, enabled, visibleOverlays]);

  const handlePointerMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!chartData || ride.points.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_W;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const targetX = ratio * chartData.maxX;

    // Binary search on monotonic distanceM / timeSec
    const pts = ride.points;
    let lo = 0;
    let hi = pts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const v = chartData.useTimeX ? pts[mid].timeSec : pts[mid].distanceM;
      if (v < targetX) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0) {
      const prevV = chartData.useTimeX ? pts[lo - 1].timeSec : pts[lo - 1].distanceM;
      const currV = chartData.useTimeX ? pts[lo].timeSec : pts[lo].distanceM;
      if (Math.abs(targetX - prevV) < Math.abs(currV - targetX)) {
        lo = lo - 1;
      }
    }
    onHoverIndex(lo);
  };

  const hoveredPoint = hoveredIndex !== null ? ride.points[hoveredIndex] : null;
  const primarySeries = chartData?.series[0] ?? null;

  const hoveredSvgX = hoveredPoint && chartData ? chartData.xOf(hoveredPoint) : null;
  const tooltipLeftPct = hoveredSvgX !== null ? (hoveredSvgX / CHART_W) * 100 : 0;
  const flipTooltipLeft = tooltipLeftPct > 65;

  const highlightBand = useMemo(() => {
    if (!chartData || !highlightedRange) return null;
    const { startIndex, endIndex, label, category } = highlightedRange;
    const startPt = ride.points[startIndex];
    const endPt = ride.points[endIndex];
    if (!startPt || !endPt || endIndex <= startIndex) return null;
    const x1 = chartData.xOf(startPt);
    const x2 = chartData.xOf(endPt);
    const width = Math.max(4, x2 - x1);
    const badgeText = category ? `${category} · ${label}` : label;
    return { x1, x2, width, badgeText };
  }, [chartData, highlightedRange, ride.points]);

  return (
    <section className="telemetry-chart panel" aria-label="Perfil de altitud y telemetría">
      <div className="telemetry-chart-header">
        <div className="telemetry-chart-title-group">
          <Activity size={15} className="telemetry-chart-icon" aria-hidden="true" />
          <h2 className="telemetry-chart-title">Perfil y telemetría</h2>
        </div>

        <div className="telemetry-toggles" role="group" aria-label="Capas de telemetría">
          {visibleOverlays.map((cfg) => {
            const available = availability[cfg.key];
            const isOn = available && enabled[cfg.key];
            return (
              <button
                key={cfg.key}
                type="button"
                disabled={!available}
                onClick={() => toggleOverlay(cfg.key)}
                className={`telemetry-toggle-pill ${isOn ? 'is-active' : ''}`}
                aria-pressed={isOn}
                style={
                  isOn
                    ? {
                        borderColor: cfg.color,
                        color: cfg.color,
                        backgroundColor: 'var(--bg-panel)',
                      }
                    : undefined
                }
              >
                <span
                  className="telemetry-toggle-dot"
                  style={{ backgroundColor: available ? cfg.color : 'var(--text-muted)' }}
                />
                <span>{cfg.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live readout bar (fixed height so hovering never shifts layout) */}
      <div className="telemetry-readout-bar tabular-nums" aria-live="polite">
        {hoveredPoint ? (
          <>
            <span className="telemetry-readout-chip">
              <em>Dist.</em>
              <strong>{(hoveredPoint.distanceM / 1000).toFixed(2)} km</strong>
            </span>
            {hoveredPoint.elevationM !== undefined && (
              <span className="telemetry-readout-chip">
                <em>Elev.</em>
                <strong>{Math.round(hoveredPoint.elevationM)} m</strong>
              </span>
            )}
            {hoveredPoint.gradePct !== undefined && (
              <span className="telemetry-readout-chip">
                <em>Pend.</em>
                <strong style={{ color: getGradeColor(hoveredPoint.gradePct) }}>
                  {hoveredPoint.gradePct.toFixed(1)}%
                </strong>
              </span>
            )}
            {hasPowerMeter && hoveredPoint.powerW !== undefined && (
              <span className="telemetry-readout-chip is-power">
                <em>Pot.</em>
                <strong>{Math.round(hoveredPoint.powerW)} W</strong>
              </span>
            )}
            {hoveredPoint.heartRateBpm !== undefined && (
              <span className="telemetry-readout-chip is-hr">
                <em>FC</em>
                <strong>{Math.round(hoveredPoint.heartRateBpm)} ppm</strong>
              </span>
            )}
            {hoveredPoint.speedKmh !== undefined && (
              <span className="telemetry-readout-chip is-speed">
                <em>Vel.</em>
                <strong>{hoveredPoint.speedKmh.toFixed(1)} km/h</strong>
              </span>
            )}
            {hoveredPoint.cadenceRpm !== undefined && (
              <span className="telemetry-readout-chip is-cadence">
                <em>Cad.</em>
                <strong>{Math.round(hoveredPoint.cadenceRpm)} rpm</strong>
              </span>
            )}
          </>
        ) : (
          <span className="telemetry-readout-hint">
            Desliza el cursor sobre el perfil para inspeccionar cada punto de la etapa.
          </span>
        )}
      </div>

      {!chartData ? (
        <div className="telemetry-chart-empty">
          No hay suficientes puntos de telemetría para graficar esta salida.
        </div>
      ) : (
        <div className="telemetry-svg-wrap">
          <svg
            viewBox={`0 0 ${CHART_W} ${CHART_H}`}
            className="telemetry-svg"
            onMouseMove={handlePointerMove}
            onMouseLeave={() => onHoverIndex(null)}
            role="img"
            aria-label={`Gráfico de telemetría de ${ride.name}`}
          >
            <defs>
              <linearGradient id="etapa-ele-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#C97A16" stopOpacity="0.26" />
                <stop offset="100%" stopColor="#C97A16" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* Horizontal gridlines & left elevation axis */}
            {chartData.eleTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={PAD_L}
                  y1={tick.y}
                  x2={PAD_L + PLOT_W}
                  y2={tick.y}
                  stroke="#E8ECE4"
                  strokeWidth="1"
                  strokeDasharray={i === 1 ? '3 3' : undefined}
                />
                <text
                  x={PAD_L - 7}
                  y={tick.y + 3}
                  textAnchor="end"
                  className="telemetry-axis-text"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {/* Right axis for primary enabled overlay */}
            {primarySeries &&
              [0, 0.5, 1].map((t, i) => {
                const val = primarySeries.min + t * (primarySeries.max - primarySeries.min);
                const y = PAD_T + PLOT_H - t * PLOT_H;
                return (
                  <text
                    key={i}
                    x={PAD_L + PLOT_W + 7}
                    y={y + 3}
                    textAnchor="start"
                    className="telemetry-axis-text"
                    fill={primarySeries.cfg.color}
                  >
                    {Math.round(val)} {primarySeries.cfg.unit}
                  </text>
                );
              })}

            {/* Highlighted climb band synchronized from ClimbHighlights */}
            {highlightBand && (
              <g>
                <rect
                  x={highlightBand.x1}
                  y={PAD_T}
                  width={highlightBand.width}
                  height={PLOT_H}
                  fill="#C97A16"
                  fillOpacity="0.11"
                />
                <line
                  x1={highlightBand.x1}
                  y1={PAD_T}
                  x2={highlightBand.x1}
                  y2={PAD_T + PLOT_H}
                  stroke="#C97A16"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  opacity="0.7"
                />
                <line
                  x1={highlightBand.x2}
                  y1={PAD_T}
                  x2={highlightBand.x2}
                  y2={PAD_T + PLOT_H}
                  stroke="#C97A16"
                  strokeWidth="1.2"
                  strokeDasharray="3 2"
                  opacity="0.7"
                />
                <text
                  x={Math.min(PAD_L + PLOT_W - 6, Math.max(PAD_L + 6, highlightBand.x1 + highlightBand.width / 2))}
                  y={PAD_T - 6}
                  textAnchor="middle"
                  className="telemetry-highlight-label"
                >
                  {highlightBand.badgeText}
                </text>
              </g>
            )}

            {/* Elevation profile silhouette */}
            {chartData.hasEle && chartData.eleArea && (
              <>
                <path d={chartData.eleArea} fill="url(#etapa-ele-fill)" />
                <path
                  d={chartData.eleLine}
                  fill="none"
                  stroke="#C97A16"
                  strokeWidth="1.85"
                  opacity="0.92"
                />
              </>
            )}

            {/* Active overlay curves */}
            {chartData.series.map((s) => (
              <path
                key={s.cfg.key}
                d={s.path}
                fill="none"
                stroke={s.cfg.color}
                strokeWidth="1.75"
                strokeLinejoin="round"
                opacity="0.92"
              />
            ))}

            {/* X-axis ticks */}
            {chartData.xTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={tick.x}
                  y1={PAD_T + PLOT_H}
                  x2={tick.x}
                  y2={PAD_T + PLOT_H + 4}
                  stroke="#C9D0C2"
                />
                <text
                  x={tick.x}
                  y={PAD_T + PLOT_H + 17}
                  textAnchor={i === 0 ? 'start' : i === chartData.xTicks.length - 1 ? 'end' : 'middle'}
                  className="telemetry-axis-text"
                >
                  {tick.label}
                </text>
              </g>
            ))}

            {/* Plot baseline */}
            <line
              x1={PAD_L}
              y1={PAD_T + PLOT_H}
              x2={PAD_L + PLOT_W}
              y2={PAD_T + PLOT_H}
              stroke="#C9D0C2"
              strokeWidth="1"
            />

            {/* Synchronized crosshair */}
            {hoveredPoint && hoveredSvgX !== null && (
              <g>
                <line
                  x1={hoveredSvgX}
                  y1={PAD_T}
                  x2={hoveredSvgX}
                  y2={PAD_T + PLOT_H}
                  stroke="#14191F"
                  strokeWidth="1.1"
                  strokeDasharray="3 3"
                  opacity="0.68"
                />
                {chartData.hasEle && hoveredPoint.elevationM !== undefined && (
                  <circle
                    cx={hoveredSvgX}
                    cy={chartData.yEleOf(hoveredPoint.elevationM)}
                    r="4"
                    fill="#C97A16"
                    stroke="#FFFFFF"
                    strokeWidth="1.6"
                  />
                )}
                {chartData.series.map((s) => {
                  const val = s.cfg.accessor(hoveredPoint);
                  if (val === undefined || !Number.isFinite(val)) return null;
                  return (
                    <circle
                      key={s.cfg.key}
                      cx={hoveredSvgX}
                      cy={s.yOf(val)}
                      r="4"
                      fill={s.cfg.color}
                      stroke="#FFFFFF"
                      strokeWidth="1.6"
                    />
                  );
                })}
              </g>
            )}
          </svg>

          {/* Clean floating tooltip aligned to hovered crosshair */}
          {hoveredPoint && hoveredSvgX !== null && (
            <div
              className={`telemetry-floating-tooltip tabular-nums ${flipTooltipLeft ? 'is-flipped' : ''}`}
              style={{ left: `${tooltipLeftPct.toFixed(1)}%` }}
              aria-hidden="true"
            >
              <div className="telemetry-tooltip-head mono">
                <span>{(hoveredPoint.distanceM / 1000).toFixed(2)} km</span>
                {hoveredPoint.gradePct !== undefined && (
                  <span style={{ color: getGradeColor(hoveredPoint.gradePct) }}>
                    {hoveredPoint.gradePct.toFixed(1)}%
                  </span>
                )}
              </div>
              <div className="telemetry-tooltip-rows mono">
                {hoveredPoint.elevationM !== undefined && (
                  <div>
                    <em>Alt.</em>
                    <strong>{Math.round(hoveredPoint.elevationM)} m</strong>
                  </div>
                )}
                {hasPowerMeter && hoveredPoint.powerW !== undefined && (
                  <div>
                    <em>Pot.</em>
                    <strong className="is-power">{Math.round(hoveredPoint.powerW)} W</strong>
                  </div>
                )}
                {hoveredPoint.heartRateBpm !== undefined && (
                  <div>
                    <em>FC</em>
                    <strong className="is-hr">{Math.round(hoveredPoint.heartRateBpm)} ppm</strong>
                  </div>
                )}
                {hoveredPoint.speedKmh !== undefined && (
                  <div>
                    <em>Vel.</em>
                    <strong>{hoveredPoint.speedKmh.toFixed(1)} km/h</strong>
                  </div>
                )}
                {hoveredPoint.cadenceRpm !== undefined && (
                  <div>
                    <em>Cad.</em>
                    <strong>{Math.round(hoveredPoint.cadenceRpm)} rpm</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
