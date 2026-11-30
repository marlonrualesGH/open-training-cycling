import { useMemo, useRef, useState } from 'react';
import { formatDurationClock, formatEs } from '../lib/rideInsights';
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
  ftpWatts?: number;
  highlightedRange?: HighlightedTelemetryRange | null;
}

type LaneKey = 'power' | 'hr' | 'alt' | 'speed' | 'cad';

interface LaneDef {
  key: LaneKey;
  label: string;
  shortLabel: string;
  unit: string;
  colorVar: string;
  height: number;
  accessor: (p: TrackPoint) => number | undefined;
  decimals: number;
}

const LANES: LaneDef[] = [
  {
    key: 'power',
    label: 'Potencia',
    shortLabel: 'Potencia',
    unit: 'W',
    colorVar: 'var(--c-power)',
    height: 98,
    accessor: (p) => p.powerW,
    decimals: 0,
  },
  {
    key: 'hr',
    label: 'Frecuencia cardíaca',
    shortLabel: 'FC',
    unit: 'ppm',
    colorVar: 'var(--c-hr)',
    height: 58,
    accessor: (p) => p.heartRateBpm,
    decimals: 0,
  },
  {
    key: 'alt',
    label: 'Altitud',
    shortLabel: 'Altitud',
    unit: 'm',
    colorVar: 'var(--c-alt)',
    height: 58,
    accessor: (p) => p.elevationM,
    decimals: 0,
  },
  {
    key: 'speed',
    label: 'Velocidad',
    shortLabel: 'Velocidad',
    unit: 'km/h',
    colorVar: 'var(--c-speed)',
    height: 44,
    accessor: (p) => p.speedKmh,
    decimals: 1,
  },
  {
    key: 'cad',
    label: 'Cadencia',
    shortLabel: 'Cadencia',
    unit: 'rpm',
    colorVar: 'var(--c-cad)',
    height: 40,
    accessor: (p) => p.cadenceRpm,
    decimals: 0,
  },
];

const SVG_W = 740;
const PAD_L = 2;
const PAD_R = 2;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const LANE_HEADER_H = 18;
const LANE_GAP = 10;
const AXIS_H = 22;

function smoothDisplayValues(values: Array<number | undefined>, radius: number): Array<number | undefined> {
  if (radius <= 0) return values;
  return values.map((v, i) => {
    if (v === undefined || !Number.isFinite(v)) return undefined;
    let sum = 0;
    let count = 0;
    for (let j = Math.max(0, i - radius); j <= Math.min(values.length - 1, i + radius); j++) {
      const n = values[j];
      if (n !== undefined && Number.isFinite(n)) {
        sum += n;
        count++;
      }
    }
    return count > 0 ? sum / count : v;
  });
}

export function TelemetryChart({
  ride,
  hoveredIndex,
  onHoverIndex,
  hasPowerMeter = true,
  ftpWatts = 250,
  highlightedRange = null,
}: TelemetryChartProps) {
  const [enabled, setEnabled] = useState<Record<LaneKey, boolean>>({
    power: true,
    hr: true,
    alt: true,
    speed: true,
    cad: true,
  });

  const [zoomRange, setZoomRange] = useState<[number, number] | null>(null);
  const [selectionRange, setSelectionRange] = useState<[number, number] | null>(null);
  const [dragState, setDragState] = useState<{
    startIdx: number;
    currIdx: number;
    startClientX: number;
    isDragging: boolean;
  } | null>(null);

  const svgRef = useRef<SVGSVGElement | null>(null);

  // Reset zoom/selection cleanly when ride changes
  const lastRideIdRef = useRef(ride.id);
  if (lastRideIdRef.current !== ride.id) {
    lastRideIdRef.current = ride.id;
    if (zoomRange !== null) setZoomRange(null);
    if (selectionRange !== null) setSelectionRange(null);
  }

  const availability = useMemo(
    () => ({
      power: hasPowerMeter && ride.points.some((p) => p.powerW !== undefined),
      hr: ride.points.some((p) => p.heartRateBpm !== undefined),
      alt: ride.points.some((p) => p.elevationM !== undefined),
      speed: ride.points.some((p) => p.speedKmh !== undefined),
      cad: ride.points.some((p) => p.cadenceRpm !== undefined),
    }),
    [ride.points, hasPowerMeter],
  );

  const visibleLanes = useMemo(
    () => LANES.filter((l) => (l.key !== 'power' || hasPowerMeter) && availability[l.key]),
    [hasPowerMeter, availability],
  );

  const activeLanes = useMemo(() => {
    const picked = visibleLanes.filter((l) => enabled[l.key]);
    return picked.length > 0 ? picked : visibleLanes.slice(0, 1);
  }, [visibleLanes, enabled]);

  const toggleLane = (key: LaneKey) => {
    setEnabled((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      const stillAny = visibleLanes.some((l) => next[l.key]);
      return stillAny ? next : prev;
    });
  };

  const viewBounds = useMemo<[number, number]>(() => {
    const maxIdx = Math.max(0, ride.points.length - 1);
    if (!zoomRange) return [0, maxIdx];
    const lo = Math.max(0, Math.min(maxIdx - 1, zoomRange[0]));
    const hi = Math.max(lo + 1, Math.min(maxIdx, zoomRange[1]));
    return [lo, hi];
  }, [ride.points.length, zoomRange]);

  const geometry = useMemo(() => {
    const pts = ride.points;
    if (pts.length < 2 || activeLanes.length === 0) return null;

    const [vStart, vEnd] = viewBounds;
    const startPt = pts[vStart];
    const endPt = pts[vEnd];
    const totalDistSpan = endPt.distanceM - startPt.distanceM;
    const useTimeX = pts[pts.length - 1].distanceM <= 50 || totalDistSpan <= 20;

    const minX = useTimeX ? startPt.timeSec : startPt.distanceM;
    const maxX = useTimeX ? endPt.timeSec : endPt.distanceM;
    const xSpan = Math.max(1, maxX - minX);

    const xOfPoint = (p: TrackPoint) => {
      const val = useTimeX ? p.timeSec : p.distanceM;
      return PAD_L + ((val - minX) / xSpan) * PLOT_W;
    };

    const count = vEnd - vStart + 1;
    const step = count > 480 ? Math.ceil(count / 420) : 1;
    const sampledIndices: number[] = [];
    for (let i = vStart; i <= vEnd; i += step) sampledIndices.push(i);
    if (sampledIndices[sampledIndices.length - 1] !== vEnd) {
      sampledIndices.push(vEnd);
    }

    let cursorY = 0;
    const lanes = activeLanes.map((lane) => {
      const laneTop = cursorY;
      const plotTop = laneTop + LANE_HEADER_H;
      const plotBottom = plotTop + lane.height;
      cursorY = plotBottom + LANE_GAP;

      const rawVals = sampledIndices.map((idx) => lane.accessor(pts[idx]));
      const dispVals =
        lane.key === 'speed'
          ? rawVals.map((v) => (v !== undefined && v > 115 ? undefined : v))
          : (lane.key === 'power' || lane.key === 'cad') && sampledIndices.length > 90
            ? smoothDisplayValues(rawVals, 1)
            : rawVals;

      let minV = Infinity;
      let maxV = -Infinity;
      for (const v of dispVals) {
        if (v !== undefined && Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
      if (!Number.isFinite(minV)) {
        minV = 0;
        maxV = 100;
      }

      let floorMin: number;
      let ceilMax: number;
      if (lane.key === 'alt') {
        const span = Math.max(30, maxV - minV);
        floorMin = Math.floor(minV - span * 0.14);
        ceilMax = Math.ceil(maxV + span * 0.1);
      } else if (lane.key === 'hr') {
        floorMin = Math.max(40, Math.floor(minV - 10));
        ceilMax = Math.max(floorMin + 20, Math.ceil(maxV + 8));
      } else if (lane.key === 'power') {
        floorMin = 0;
        ceilMax = Math.max(120, Math.ceil(Math.max(maxV, ftpWatts * 1.08) * 1.06));
      } else {
        floorMin = 0;
        ceilMax = Math.max(10, Math.ceil(maxV * 1.08));
      }

      const vSpan = Math.max(1, ceilMax - floorMin);
      const yOfVal = (v: number) =>
        plotBottom - ((Math.max(floorMin, Math.min(ceilMax, v)) - floorMin) / vSpan) * lane.height;

      const lineSegs: string[] = [];
      let areaPath = '';
      let areaCoords: Array<{ x: number; y: number }> = [];
      let penDown = false;

      for (let k = 0; k < sampledIndices.length; k++) {
        const p = pts[sampledIndices[k]];
        const v = dispVals[k];
        if (v !== undefined && Number.isFinite(v)) {
          const x = xOfPoint(p);
          const y = yOfVal(v);
          lineSegs.push(`${penDown ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`);
          areaCoords.push({ x, y });
          penDown = true;
        } else {
          penDown = false;
        }
      }

      if (lane.key === 'alt' && areaCoords.length >= 2) {
        const firstX = areaCoords[0].x.toFixed(1);
        const lastX = areaCoords[areaCoords.length - 1].x.toFixed(1);
        areaPath = `${lineSegs.join(' ')} L${lastX},${plotBottom.toFixed(1)} L${firstX},${plotBottom.toFixed(1)} Z`;
      }

      const showFtpRef =
        lane.key === 'power' &&
        hasPowerMeter &&
        ftpWatts >= floorMin &&
        ftpWatts <= ceilMax;
      const ftpY = showFtpRef ? yOfVal(ftpWatts) : null;

      return {
        def: lane,
        laneTop,
        plotTop,
        plotBottom,
        floorMin,
        ceilMax,
        yOfVal,
        linePath: lineSegs.join(' '),
        areaPath,
        ftpY,
      };
    });

    const totalPlotBottom = lanes[lanes.length - 1].plotBottom;
    const totalHeight = totalPlotBottom + AXIS_H;

    const xTicks = [0, 0.2, 0.4, 0.6, 0.8, 1].map((t) => {
      const val = minX + t * xSpan;
      const x = PAD_L + t * PLOT_W;
      const label = useTimeX
        ? `${Math.round(val / 60)} min`
        : t === 1
          ? `${formatEs(val / 1000, 1)} km`
          : formatEs(val / 1000, xSpan < 15000 ? 1 : 0);
      return { x, label };
    });

    return {
      vStart,
      vEnd,
      useTimeX,
      minX,
      maxX,
      xSpan,
      xOfPoint,
      lanes,
      totalPlotBottom,
      totalHeight,
      xTicks,
    };
  }, [ride.points, activeLanes, viewBounds, ftpWatts, hasPowerMeter]);

  const indexFromClientX = (clientX: number): number | null => {
    if (!geometry || !svgRef.current) return null;
    const rect = svgRef.current.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const svgX = ((clientX - rect.left) / rect.width) * SVG_W;
    const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
    const targetVal = geometry.minX + ratio * geometry.xSpan;

    const pts = ride.points;
    let lo = geometry.vStart;
    let hi = geometry.vEnd;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      const v = geometry.useTimeX ? pts[mid].timeSec : pts[mid].distanceM;
      if (v < targetVal) lo = mid + 1;
      else hi = mid;
    }
    if (lo > geometry.vStart) {
      const prevV = geometry.useTimeX ? pts[lo - 1].timeSec : pts[lo - 1].distanceM;
      const currV = geometry.useTimeX ? pts[lo].timeSec : pts[lo].distanceM;
      if (Math.abs(targetVal - prevV) < Math.abs(currV - targetVal)) {
        lo = lo - 1;
      }
    }
    return lo;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    const idx = indexFromClientX(e.clientX);
    if (idx === null) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragState({
      startIdx: idx,
      currIdx: idx,
      startClientX: e.clientX,
      isDragging: false,
    });
    onHoverIndex(idx);
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const idx = indexFromClientX(e.clientX);
    if (idx === null) return;
    onHoverIndex(idx);
    if (dragState) {
      const movedPx = Math.abs(e.clientX - dragState.startClientX);
      setDragState({
        ...dragState,
        currIdx: idx,
        isDragging: dragState.isDragging || movedPx > 6,
      });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragState) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (dragState.isDragging) {
      const lo = Math.min(dragState.startIdx, dragState.currIdx);
      const hi = Math.max(dragState.startIdx, dragState.currIdx);
      if (hi - lo >= 3) {
        setSelectionRange([lo, hi]);
      }
    } else if (selectionRange) {
      setSelectionRange(null);
    }
    setDragState(null);
  };

  // Range summary when brushing
  const activeBrush = useMemo<[number, number] | null>(() => {
    if (dragState?.isDragging) {
      const lo = Math.min(dragState.startIdx, dragState.currIdx);
      const hi = Math.max(dragState.startIdx, dragState.currIdx);
      return hi > lo ? [lo, hi] : null;
    }
    return selectionRange;
  }, [dragState, selectionRange]);

  const brushStats = useMemo(() => {
    if (!activeBrush) return null;
    const [a, b] = activeBrush;
    const slice = ride.points.slice(a, b + 1);
    if (slice.length < 2) return null;

    const distKm = Math.max(0, (slice[slice.length - 1].distanceM - slice[0].distanceM) / 1000);
    const durSec = Math.max(1, slice[slice.length - 1].timeSec - slice[0].timeSec);
    let pSum = 0;
    let pT = 0;
    let hrSum = 0;
    let hrT = 0;
    let cadSum = 0;
    let cadT = 0;
    let gain = 0;

    for (let i = 1; i < slice.length; i++) {
      const dt = Math.max(0, Math.min(30, slice[i].timeSec - slice[i - 1].timeSec));
      if (slice[i].elevationM !== undefined && slice[i - 1].elevationM !== undefined) {
        const de = slice[i].elevationM! - slice[i - 1].elevationM!;
        if (de > 0) gain += de;
      }
      if (dt > 0) {
        if (slice[i].powerW !== undefined) {
          pSum += slice[i].powerW! * dt;
          pT += dt;
        }
        if (slice[i].heartRateBpm !== undefined) {
          hrSum += slice[i].heartRateBpm! * dt;
          hrT += dt;
        }
        if (slice[i].cadenceRpm !== undefined) {
          cadSum += slice[i].cadenceRpm! * dt;
          cadT += dt;
        }
      }
    }

    return {
      a,
      b,
      startKm: slice[0].distanceM / 1000,
      endKm: slice[slice.length - 1].distanceM / 1000,
      distKm,
      durSec,
      gain: Math.round(gain),
      avgSpeed: distKm / (durSec / 3600),
      avgPower: pT > 0 ? Math.round(pSum / pT) : undefined,
      avgHr: hrT > 0 ? Math.round(hrSum / hrT) : undefined,
      avgCad: cadT > 0 ? Math.round(cadSum / cadT) : undefined,
    };
  }, [activeBrush, ride.points]);

  const hoveredPoint =
    hoveredIndex !== null &&
    hoveredIndex >= viewBounds[0] &&
    hoveredIndex <= viewBounds[1]
      ? ride.points[hoveredIndex]
      : null;

  const hoveredSvgX = hoveredPoint && geometry ? geometry.xOfPoint(hoveredPoint) : null;

  const highlightBand = useMemo(() => {
    if (!geometry || !highlightedRange) return null;
    const { startIndex, endIndex, label, category } = highlightedRange;
    const clampedStart = Math.max(geometry.vStart, startIndex);
    const clampedEnd = Math.min(geometry.vEnd, endIndex);
    if (clampedEnd <= clampedStart) return null;
    const x1 = geometry.xOfPoint(ride.points[clampedStart]);
    const x2 = geometry.xOfPoint(ride.points[clampedEnd]);
    return {
      x1,
      x2,
      width: Math.max(3, x2 - x1),
      text: category ? `${label} (${category})` : label,
    };
  }, [geometry, highlightedRange, ride.points]);

  const brushRect = useMemo(() => {
    if (!geometry || !activeBrush) return null;
    const x1 = geometry.xOfPoint(ride.points[Math.max(geometry.vStart, activeBrush[0])]);
    const x2 = geometry.xOfPoint(ride.points[Math.min(geometry.vEnd, activeBrush[1])]);
    return { x: Math.min(x1, x2), width: Math.max(2, Math.abs(x2 - x1)) };
  }, [geometry, activeBrush, ride.points]);

  const { summary } = ride;

  return (
    <section className="tl-section" aria-label="Telemetría de la salida">
      <div className="sec-head">
        <div className="tl-title-wrap">
          <h2>Telemetría</h2>
          {zoomRange && (
            <button
              type="button"
              className="tl-zoom-reset"
              onClick={() => {
                setZoomRange(null);
                setSelectionRange(null);
              }}
            >
              Ver etapa completa
            </button>
          )}
        </div>

        <div className="tl-channels" role="group" aria-label="Canales visibles">
          {visibleLanes.map((lane) => {
            const isOn = enabled[lane.key];
            return (
              <button
                key={lane.key}
                type="button"
                className={`tl-ch-btn ${isOn ? 'is-on' : ''}`}
                aria-pressed={isOn}
                onClick={() => toggleLane(lane.key)}
              >
                <i style={{ background: lane.colorVar }} aria-hidden="true" />
                <span>{lane.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live readout bar (hover > brushed interval > ride averages) */}
      <div className="tl-readout tabular-nums" aria-live="polite">
        {brushStats && !dragState?.isDragging ? (
          <>
            <div>
              <span>Tramo ({formatEs(brushStats.startKm, 1)}–{formatEs(brushStats.endKm, 1)})</span>
              <b>{formatEs(brushStats.distKm, 1)} km</b>
            </div>
            <div>
              <span>Tiempo</span>
              <b>{formatDurationClock(brushStats.durSec)}</b>
            </div>
            <div>
              <span>Desn.+</span>
              <b>+{formatEs(brushStats.gain)} m</b>
            </div>
            {hasPowerMeter && brushStats.avgPower !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-power)' }} />
                  Potencia
                </span>
                <b>{formatEs(brushStats.avgPower)} W</b>
              </div>
            )}
            {brushStats.avgHr !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-hr)' }} />
                  FC
                </span>
                <b>{formatEs(brushStats.avgHr)} ppm</b>
              </div>
            )}
            <div>
              <span>
                <i style={{ background: 'var(--c-speed)' }} />
                Velocidad
              </span>
              <b>{formatEs(brushStats.avgSpeed, 1)} km/h</b>
            </div>
            <div className="tl-brush-actions">
              <button
                type="button"
                className="btn tl-brush-btn"
                onClick={() => {
                  setZoomRange([brushStats.a, brushStats.b]);
                  setSelectionRange(null);
                }}
              >
                Ampliar
              </button>
              <button
                type="button"
                className="btn btn-ghost tl-brush-btn"
                onClick={() => setSelectionRange(null)}
              >
                Limpiar
              </button>
            </div>
          </>
        ) : hoveredPoint ? (
          <>
            <div>
              <span>Km</span>
              <b>{formatEs(hoveredPoint.distanceM / 1000, 1)}</b>
            </div>
            <div>
              <span>Tiempo</span>
              <b>{formatDurationClock(hoveredPoint.timeSec)}</b>
            </div>
            {hoveredPoint.elevationM !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-alt)' }} />
                  Altitud
                </span>
                <b>
                  {formatEs(hoveredPoint.elevationM)} m
                  {hoveredPoint.gradePct !== undefined ? ` (${formatEs(hoveredPoint.gradePct, 1)} %)` : ''}
                </b>
              </div>
            )}
            {hasPowerMeter && hoveredPoint.powerW !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-power)' }} />
                  Potencia
                </span>
                <b>{formatEs(hoveredPoint.powerW)} W</b>
              </div>
            )}
            {hoveredPoint.heartRateBpm !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-hr)' }} />
                  FC
                </span>
                <b>{formatEs(hoveredPoint.heartRateBpm)} ppm</b>
              </div>
            )}
            {hoveredPoint.speedKmh !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-speed)' }} />
                  Velocidad
                </span>
                <b>{formatEs(hoveredPoint.speedKmh, 1)} km/h</b>
              </div>
            )}
            {hoveredPoint.cadenceRpm !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-cad)' }} />
                  Cadencia
                </span>
                <b>{formatEs(hoveredPoint.cadenceRpm)} rpm</b>
              </div>
            )}
          </>
        ) : (
          <>
            <div>
              <span>Distancia</span>
              <b>{formatEs(summary.distanceKm, 1)} km</b>
            </div>
            <div>
              <span>Tiempo</span>
              <b>{formatDurationClock(summary.movingTimeSec)}</b>
            </div>
            {hasPowerMeter && summary.avgPowerW !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-power)' }} />
                  Pot. media
                </span>
                <b>{formatEs(summary.avgPowerW)} W</b>
              </div>
            )}
            {summary.avgHrBpm !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-hr)' }} />
                  FC media
                </span>
                <b>{formatEs(summary.avgHrBpm)} ppm</b>
              </div>
            )}
            <div>
              <span>
                <i style={{ background: 'var(--c-speed)' }} />
                Vel. media
              </span>
              <b>{formatEs(summary.avgSpeedKmh, 1)} km/h</b>
            </div>
            {summary.avgCadenceRpm !== undefined && (
              <div>
                <span>
                  <i style={{ background: 'var(--c-cad)' }} />
                  Cad. media
                </span>
                <b>{formatEs(summary.avgCadenceRpm)} rpm</b>
              </div>
            )}
          </>
        )}
      </div>

      {!geometry ? (
        <div className="tl-empty">
          No hay suficientes puntos de telemetría para graficar esta salida.
        </div>
      ) : (
        <div className="tl-svg-wrap">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SVG_W} ${geometry.totalHeight}`}
            className="tl-svg"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerLeave={() => {
              if (!dragState) onHoverIndex(null);
            }}
            onDoubleClick={() => {
              setZoomRange(null);
              setSelectionRange(null);
            }}
            role="img"
            aria-label={`Telemetría de ${ride.name}`}
          >
            {/* Synchronized climb highlight band */}
            {highlightBand && (
              <g>
                <rect
                  x={highlightBand.x1}
                  y={LANE_HEADER_H}
                  width={highlightBand.width}
                  height={geometry.totalPlotBottom - LANE_HEADER_H}
                  fill="var(--accent)"
                  fillOpacity="0.09"
                />
                <line
                  x1={highlightBand.x1}
                  y1={LANE_HEADER_H}
                  x2={highlightBand.x1}
                  y2={geometry.totalPlotBottom}
                  stroke="var(--accent)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.65"
                />
                <line
                  x1={highlightBand.x2}
                  y1={LANE_HEADER_H}
                  x2={highlightBand.x2}
                  y2={geometry.totalPlotBottom}
                  stroke="var(--accent)"
                  strokeWidth="1"
                  strokeDasharray="3 3"
                  opacity="0.65"
                />
                <text
                  x={Math.min(
                    SVG_W - 6,
                    Math.max(6, highlightBand.x1 + highlightBand.width / 2),
                  )}
                  y={12}
                  textAnchor="middle"
                  className="tl-climb-badge"
                >
                  {highlightBand.text}
                </text>
              </g>
            )}

            {/* Brushed selection band */}
            {brushRect && (
              <rect
                x={brushRect.x}
                y={LANE_HEADER_H}
                width={brushRect.width}
                height={geometry.totalPlotBottom - LANE_HEADER_H}
                fill="var(--ink)"
                fillOpacity="0.07"
                stroke="var(--ink-3)"
                strokeWidth="1"
              />
            )}

            {/* Stacked telemetry lanes */}
            {geometry.lanes.map((lane) => (
              <g key={lane.def.key} className={`tl-lane tl-${lane.def.key}`}>
                {/* Dedicated top gutter text (never collides with curve) */}
                <text x={PAD_L + 1} y={lane.laneTop + 12} className="tl-label">
                  {lane.def.label} ({lane.def.unit})
                </text>
                <text
                  x={SVG_W - PAD_R - 1}
                  y={lane.laneTop + 12}
                  textAnchor="end"
                  className="tl-scale-txt"
                >
                  {formatEs(lane.ceilMax)} {lane.def.unit}
                </text>

                {/* Guides */}
                <line
                  x1={PAD_L}
                  x2={SVG_W - PAD_R}
                  y1={lane.plotTop + 0.5}
                  y2={lane.plotTop + 0.5}
                  className="tl-grid"
                />
                <line
                  x1={PAD_L}
                  x2={SVG_W - PAD_R}
                  y1={lane.plotBottom + 0.5}
                  y2={lane.plotBottom + 0.5}
                  className="tl-base"
                />

                {/* FTP reference line */}
                {lane.ftpY !== null && (
                  <g>
                    <line
                      x1={PAD_L}
                      x2={SVG_W - PAD_R}
                      y1={lane.ftpY}
                      y2={lane.ftpY}
                      className="tl-ref"
                    />
                    <text
                      x={SVG_W - PAD_R - 2}
                      y={lane.ftpY - 4}
                      textAnchor="end"
                      className="tl-reflabel"
                    >
                      FTP {ftpWatts} W
                    </text>
                  </g>
                )}

                {/* Area (alt) */}
                {lane.areaPath && (
                  <path d={lane.areaPath} className="tl-area" fill={lane.def.colorVar} />
                )}

                {/* Curve */}
                <path
                  d={lane.linePath}
                  className="tl-line"
                  stroke={lane.def.colorVar}
                />
              </g>
            ))}

            {/* X axis distance/time ticks */}
            {geometry.xTicks.map((tick, i) => (
              <text
                key={i}
                x={tick.x}
                y={geometry.totalPlotBottom + 16}
                textAnchor={
                  i === 0 ? 'start' : i === geometry.xTicks.length - 1 ? 'end' : 'middle'
                }
                className="tl-tick"
              >
                {tick.label}
              </text>
            ))}

            {/* Synchronized crosshair & channel dots */}
            {hoveredPoint && hoveredSvgX !== null && (
              <g pointerEvents="none">
                <line
                  x1={hoveredSvgX}
                  x2={hoveredSvgX}
                  y1={LANE_HEADER_H}
                  y2={geometry.totalPlotBottom}
                  className="tl-cross"
                />
                {geometry.lanes.map((lane) => {
                  const val = lane.def.accessor(hoveredPoint);
                  if (val === undefined || !Number.isFinite(val)) return null;
                  return (
                    <circle
                      key={lane.def.key}
                      cx={hoveredSvgX}
                      cy={lane.yOfVal(val)}
                      r="3.4"
                      fill={lane.def.colorVar}
                      className="tl-dot"
                    />
                  );
                })}
              </g>
            )}
          </svg>
        </div>
      )}
    </section>
  );
}
