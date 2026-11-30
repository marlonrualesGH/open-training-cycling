import { useMemo, useState } from 'react';
import { Bike, Compass, MapPin } from 'lucide-react';
import { Ride } from '../types/ride';
import './RouteMap.css';

interface RouteMapProps {
  ride: Ride;
  hoveredIndex: number | null;
  onHoverIndex: (idx: number | null) => void;
  ftpWatts: number;
  hasPowerMeter?: boolean;
}

type ColorMode = 'elevation' | 'power';

interface ProjectedPoint {
  x: number;
  y: number;
  pointIndex: number;
  elevationM?: number;
  powerW?: number;
}

const SVG_W = 460;
const SVG_H = 320;
const PAD = 32;

function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getElevationColor(t: number): string {
  const pine: [number, number, number] = [45, 125, 95];
  const ochre: [number, number, number] = [201, 122, 22];
  const crimson: [number, number, number] = [200, 62, 59];
  if (t < 0.5) return lerpColor(pine, ochre, t * 2);
  return lerpColor(ochre, crimson, (t - 0.5) * 2);
}

function getPowerColor(powerW: number | undefined, ftp: number): string {
  if (powerW === undefined || ftp <= 0) return '#5A646E';
  const ratio = powerW / ftp;
  if (ratio < 0.56) return '#86909A';
  if (ratio < 0.76) return '#1B5E9E';
  if (ratio < 0.91) return '#2D7D5F';
  if (ratio < 1.06) return '#C97A16';
  if (ratio < 1.21) return '#E05A2B';
  return '#C83E3B';
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export function RouteMap({
  ride,
  hoveredIndex,
  onHoverIndex,
  ftpWatts,
  hasPowerMeter = true,
}: RouteMapProps) {
  const hasPower = useMemo(
    () => hasPowerMeter && ride.points.some((p) => p.powerW !== undefined && p.powerW > 0),
    [ride.points, hasPowerMeter],
  );
  const [colorMode, setColorMode] = useState<ColorMode>('elevation');
  const activeMode: ColorMode = !hasPowerMeter || (colorMode === 'power' && !hasPower) ? 'elevation' : colorMode;

  const projection = useMemo(() => {
    const gpsIndices: number[] = [];
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;
    let minEle = Infinity;
    let maxEle = -Infinity;

    ride.points.forEach((pt, idx) => {
      if (
        pt.lat !== undefined &&
        pt.lon !== undefined &&
        Number.isFinite(pt.lat) &&
        Number.isFinite(pt.lon)
      ) {
        gpsIndices.push(idx);
        if (pt.lat < minLat) minLat = pt.lat;
        if (pt.lat > maxLat) maxLat = pt.lat;
        if (pt.lon < minLon) minLon = pt.lon;
        if (pt.lon > maxLon) maxLon = pt.lon;
        if (pt.elevationM !== undefined) {
          if (pt.elevationM < minEle) minEle = pt.elevationM;
          if (pt.elevationM > maxEle) maxEle = pt.elevationM;
        }
      }
    });

    if (gpsIndices.length < 2) {
      return null;
    }

    const meanLatRad = (((minLat + maxLat) / 2) * Math.PI) / 180;
    const lonScale = Math.max(0.2, Math.cos(meanLatRad));
    const spanLon = Math.max(0.0005, (maxLon - minLon) * lonScale);
    const spanLat = Math.max(0.0005, maxLat - minLat);

    const drawW = SVG_W - PAD * 2;
    const drawH = SVG_H - PAD * 2;
    const scale = Math.min(drawW / spanLon, drawH / spanLat);

    const offsetX = PAD + (drawW - spanLon * scale) / 2;
    const offsetY = PAD + (drawH - spanLat * scale) / 2;

    const projected: ProjectedPoint[] = gpsIndices.map((pointIndex) => {
      const pt = ride.points[pointIndex];
      const x = offsetX + (pt.lon! - minLon) * lonScale * scale;
      const y = offsetY + (maxLat - pt.lat!) * scale;
      return {
        x,
        y,
        pointIndex,
        elevationM: pt.elevationM,
        powerW: pt.powerW,
      };
    });

    const indexToProjected = new Map<number, ProjectedPoint>();
    projected.forEach((p) => indexToProjected.set(p.pointIndex, p));

    return {
      projected,
      indexToProjected,
      minEle: Number.isFinite(minEle) ? minEle : 0,
      maxEle: Number.isFinite(maxEle) ? maxEle : 0,
    };
  }, [ride.points]);

  const segments = useMemo(() => {
    if (!projection) return [];
    const { projected, minEle, maxEle } = projection;
    const eleSpan = Math.max(1, maxEle - minEle);
    const step = projected.length > 500 ? Math.ceil(projected.length / 450) : 1;
    const list: Array<{ x1: number; y1: number; x2: number; y2: number; color: string }> = [];

    for (let i = 0; i < projected.length - step; i += step) {
      const a = projected[i];
      const b = projected[Math.min(i + step, projected.length - 1)];
      let color = '#1B5E9E';
      if (activeMode === 'power') {
        color = getPowerColor(a.powerW ?? b.powerW, ftpWatts);
      } else if (a.elevationM !== undefined) {
        color = getElevationColor((a.elevationM - minEle) / eleSpan);
      }
      list.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y, color });
    }
    return list;
  }, [projection, activeMode, ftpWatts]);

  const polylinePoints = useMemo(() => {
    if (!projection) return '';
    const step = projection.projected.length > 600 ? Math.ceil(projection.projected.length / 550) : 1;
    const pts: string[] = [];
    for (let i = 0; i < projection.projected.length; i += step) {
      const p = projection.projected[i];
      pts.push(`${p.x.toFixed(1)},${p.y.toFixed(1)}`);
    }
    const last = projection.projected[projection.projected.length - 1];
    pts.push(`${last.x.toFixed(1)},${last.y.toFixed(1)}`);
    return pts.join(' ');
  }, [projection]);

  const activePoint = useMemo(() => {
    if (!projection || hoveredIndex === null) return null;
    const direct = projection.indexToProjected.get(hoveredIndex);
    if (direct) return direct;
    let closest = projection.projected[0];
    let bestDiff = Math.abs(closest.pointIndex - hoveredIndex);
    for (const p of projection.projected) {
      const diff = Math.abs(p.pointIndex - hoveredIndex);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = p;
      }
    }
    return closest;
  }, [projection, hoveredIndex]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!projection) return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const svgX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const svgY = ((e.clientY - rect.top) / rect.height) * SVG_H;

    let nearestIdx = projection.projected[0].pointIndex;
    let minDist = Infinity;
    for (const p of projection.projected) {
      const dx = p.x - svgX;
      const dy = p.y - svgY;
      const d = dx * dx + dy * dy;
      if (d < minDist) {
        minDist = d;
        nearestIdx = p.pointIndex;
      }
    }
    onHoverIndex(nearestIdx);
  };

  if (!projection) {
    return (
      <section className="route-map panel" aria-label="Mapa del recorrido">
        <div className="route-map-header">
          <div className="route-map-title-group">
            <MapPin size={15} className="route-map-icon" aria-hidden="true" />
            <h2 className="route-map-title">Trazado de etapa</h2>
          </div>
        </div>
        <div className="route-map-indoor">
          <div className="route-map-indoor-badge" aria-hidden="true">
            <Bike size={24} />
          </div>
          <h3>Sesión en rodillo / sin señal GPS</h3>
          <p>
            {hasPowerMeter
              ? 'Esta salida no contiene coordenadas geográficas. La telemetría de potencia, frecuencia cardíaca y cadencia se muestra en el perfil sincronizado.'
              : 'Esta salida no contiene coordenadas geográficas. La telemetría de frecuencia cardíaca, velocidad y cadencia se muestra en el perfil sincronizado.'}
          </p>
          <div className="route-map-indoor-stats tabular-nums">
            <span>{formatDuration(ride.summary.movingTimeSec)}</span>
            <span>·</span>
            <span>{ride.summary.distanceKm.toFixed(1)} km</span>
            {hasPowerMeter && ride.summary.avgPowerW !== undefined && (
              <>
                <span>·</span>
                <span>{Math.round(ride.summary.avgPowerW)} W medios</span>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const startPt = projection.projected[0];
  const endPt = projection.projected[projection.projected.length - 1];
  const hoveredTrackPoint = hoveredIndex !== null ? ride.points[hoveredIndex] : null;

  return (
    <section className="route-map panel" aria-label="Mapa del recorrido">
      <div className="route-map-header">
        <div className="route-map-title-group">
          <MapPin size={15} className="route-map-icon" aria-hidden="true" />
          <h2 className="route-map-title">Trazado topográfico</h2>
        </div>

        <div className="route-map-mode-switch" role="group" aria-label="Color del trazado">
          <button
            type="button"
            className={`route-mode-btn ${activeMode === 'elevation' ? 'is-active' : ''}`}
            onClick={() => setColorMode('elevation')}
          >
            Altitud
          </button>
          {hasPowerMeter && (
            <button
              type="button"
              className={`route-mode-btn ${activeMode === 'power' ? 'is-active' : ''}`}
              disabled={!hasPower}
              title={hasPower ? 'Colorear por zonas de potencia' : 'Sin datos de potencia'}
              onClick={() => setColorMode('power')}
            >
              Potencia
            </button>
          )}
        </div>
      </div>

      <div className="route-map-canvas-wrap">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="route-map-svg"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => onHoverIndex(null)}
          role="img"
          aria-label={`Recorrido GPS de ${ride.name}`}
        >
          <defs>
            <pattern id="etapa-topo-grid" width="38" height="38" patternUnits="userSpaceOnUse">
              <path
                d="M 38 0 L 0 0 0 38"
                fill="none"
                stroke="#E8ECE4"
                strokeWidth="0.8"
              />
            </pattern>
          </defs>

          <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="#FAFBF8" />
          <rect x="0" y="0" width={SVG_W} height={SVG_H} fill="url(#etapa-topo-grid)" />

          {/* Subtle topographic contour ellipses */}
          <ellipse
            cx={SVG_W * 0.5}
            cy={SVG_H * 0.5}
            rx={SVG_W * 0.42}
            ry={SVG_H * 0.36}
            fill="none"
            stroke="#EFF2EC"
            strokeWidth="1.2"
            strokeDasharray="4 4"
          />
          <ellipse
            cx={SVG_W * 0.52}
            cy={SVG_H * 0.48}
            rx={SVG_W * 0.28}
            ry={SVG_H * 0.22}
            fill="none"
            stroke="#EFF2EC"
            strokeWidth="1.2"
          />

          {/* Casing stroke for Alpine legibility */}
          <polyline
            points={polylinePoints}
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="6.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.9"
          />

          {/* Colored telemetry segments */}
          {segments.map((seg, i) => (
            <line
              key={i}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke={seg.color}
              strokeWidth="3.4"
              strokeLinecap="round"
            />
          ))}

          {/* Start marker */}
          <g transform={`translate(${startPt.x}, ${startPt.y})`}>
            <circle r="6" fill="#2D7D5F" stroke="#FFFFFF" strokeWidth="2" />
          </g>

          {/* Finish marker */}
          <g transform={`translate(${endPt.x}, ${endPt.y})`}>
            <circle r="6" fill="#14191F" stroke="#FFFFFF" strokeWidth="2" />
          </g>

          {/* Synchronized hover cursor */}
          {activePoint && (
            <g transform={`translate(${activePoint.x}, ${activePoint.y})`}>
              <circle r="11" fill="rgba(27, 94, 158, 0.22)" />
              <circle r="5.5" fill="#1B5E9E" stroke="#FFFFFF" strokeWidth="2" />
            </g>
          )}
        </svg>

        <div className="route-map-compass" aria-hidden="true">
          <Compass size={13} />
          <span>N</span>
        </div>

        {hoveredTrackPoint && (
          <div className="route-map-hover-pill mono">
            <span>{(hoveredTrackPoint.distanceM / 1000).toFixed(1)} km</span>
            {hoveredTrackPoint.elevationM !== undefined && (
              <span>{Math.round(hoveredTrackPoint.elevationM)} m</span>
            )}
            {hasPowerMeter && hoveredTrackPoint.powerW !== undefined && (
              <span>{Math.round(hoveredTrackPoint.powerW)} W</span>
            )}
          </div>
        )}
      </div>

      <div className="route-map-footer">
        <div className="route-map-endpoints">
          <span className="route-legend-item">
            <span className="route-dot is-start" />
            Inicio
          </span>
          <span className="route-legend-item">
            <span className="route-dot is-finish" />
            Meta
          </span>
        </div>

        {activeMode === 'elevation' ? (
          <div className="route-map-scale mono">
            <span>{Math.round(projection.minEle)} m</span>
            <span className="route-gradient-bar" />
            <span>{Math.round(projection.maxEle)} m</span>
          </div>
        ) : (
          <div className="route-map-scale mono">
            <span>Z1</span>
            <span className="route-power-bar" />
            <span>Z6+</span>
          </div>
        )}
      </div>
    </section>
  );
}
