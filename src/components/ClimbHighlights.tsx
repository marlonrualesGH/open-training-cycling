import { Mountain } from 'lucide-react';
import {
  ClimbCategory,
  ClimbProfilePoint,
  DetectedClimb,
  formatDurationClock,
  getGradeColor,
} from '../lib/rideInsights';
import { Ride } from '../types/ride';
import './ClimbHighlights.css';

interface ClimbHighlightsProps {
  ride: Ride;
  climbs: DetectedClimb[];
  hasElevationData: boolean;
  hasPowerMeter: boolean;
  activeClimbId: string | null;
  hoveredIndex: number | null;
  onHoverClimb: (climb: DetectedClimb | null) => void;
  onHoverIndex: (idx: number | null) => void;
}

const SVG_W = 420;
const SVG_H = 152;
const PAD_L = 42;
const PAD_R = 14;
const PAD_T = 20;
const PAD_B = 24;
const PLOT_W = SVG_W - PAD_L - PAD_R;
const PLOT_H = SVG_H - PAD_T - PAD_B;

function getCategoryClass(category: ClimbCategory): string {
  switch (category) {
    case 'HC':
      return 'is-hc';
    case 'Cat 1':
      return 'is-cat1';
    case 'Cat 2':
      return 'is-cat2';
    case 'Cat 3':
      return 'is-cat3';
    case 'Cat 4':
      return 'is-cat4';
    case 'Cota':
      return 'is-cota';
  }
}

function findNearestProfilePoint(
  profile: ClimbProfilePoint[],
  targetPointIndex: number,
): ClimbProfilePoint | null {
  if (profile.length === 0) return null;
  let best = profile[0];
  let bestDiff = Math.abs(best.pointIndex - targetPointIndex);
  for (let i = 1; i < profile.length; i++) {
    const diff = Math.abs(profile[i].pointIndex - targetPointIndex);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = profile[i];
    }
  }
  return best;
}

export function ClimbHighlights({
  ride,
  climbs,
  hasElevationData,
  hasPowerMeter,
  activeClimbId,
  hoveredIndex,
  onHoverClimb,
  onHoverIndex,
}: ClimbHighlightsProps) {
  if (!hasElevationData) {
    return null;
  }

  const countLabel =
    climbs.length === 0
      ? 'Sin ascensos destacados'
      : climbs.length === 1
        ? climbs[0].category === 'Cota'
          ? '1 cota destacada'
          : '1 puerto categorizado'
        : `${climbs.length} ascensos detectados`;

  return (
    <section
      className="climbs-section panel"
      aria-label="Puertos y ascensos detectados"
    >
      <div className="climbs-header">
        <div className="climbs-title-group">
          <Mountain size={15} className="climbs-icon" aria-hidden="true" />
          <h2 className="climbs-title">Puertos y ascensos detectados</h2>
          <span className="climbs-count mono">{countLabel}</span>
        </div>

        <div className="climbs-legend tabular-nums" aria-label="Escala de pendiente">
          <span className="climbs-legend-label">Pendiente</span>
          <span className="climbs-legend-item">
            <span className="climbs-legend-dot" style={{ backgroundColor: '#2D7D5F' }} />
            <span className="mono">&lt;4%</span>
          </span>
          <span className="climbs-legend-item">
            <span className="climbs-legend-dot" style={{ backgroundColor: '#D48A18' }} />
            <span className="mono">4–7%</span>
          </span>
          <span className="climbs-legend-item">
            <span className="climbs-legend-dot" style={{ backgroundColor: '#DC5A22' }} />
            <span className="mono">7–10%</span>
          </span>
          <span className="climbs-legend-item">
            <span className="climbs-legend-dot" style={{ backgroundColor: '#B8292F' }} />
            <span className="mono">&gt;10%</span>
          </span>
        </div>
      </div>

      {climbs.length === 0 ? (
        <div className="climbs-empty">
          Recorrido mayormente llano: no se detectaron ascensos con al menos 15 m de desnivel y 1.2% de pendiente media.
        </div>
      ) : (
        <div className={`climbs-grid ${climbs.length === 1 ? 'is-single' : ''}`}>
          {climbs.map((climb) => {
            const isHoveredFromList = activeClimbId === climb.id;
            const isIndexInside =
              hoveredIndex !== null &&
              hoveredIndex >= climb.startIndex &&
              hoveredIndex <= climb.endIndex;
            const isSynced = isHoveredFromList || isIndexInside;

            const profile = climb.profile;
            const totalClimbDist = Math.max(0.05, climb.distanceKm);
            const rawMinEle = Math.min(...profile.map((p) => p.elevationM));
            const rawMaxEle = Math.max(...profile.map((p) => p.elevationM));
            const eleSpan = Math.max(20, rawMaxEle - rawMinEle);
            const minEle = rawMinEle - eleSpan * 0.14;
            const maxEle = rawMaxEle + eleSpan * 0.12;
            const plotEleSpan = Math.max(10, maxEle - minEle);

            const xOfDist = (dKm: number) => PAD_L + (dKm / totalClimbDist) * PLOT_W;
            const yOfEle = (ele: number) =>
              PAD_T + PLOT_H - ((ele - minEle) / plotEleSpan) * PLOT_H;
            const bottomY = PAD_T + PLOT_H;

            const linePath = profile
              .map(
                (pt, idx) =>
                  `${idx === 0 ? 'M' : 'L'}${xOfDist(pt.distanceKm).toFixed(1)},${yOfEle(pt.elevationM).toFixed(1)}`,
              )
              .join(' ');

            const syncedProfilePt = isIndexInside
              ? findNearestProfilePoint(profile, hoveredIndex!)
              : null;
            const syncedRawPt =
              isIndexInside && hoveredIndex !== null ? ride.points[hoveredIndex] : null;

            const handleSvgMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
              if (profile.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const svgX = ((e.clientX - rect.left) / rect.width) * SVG_W;
              const ratio = Math.max(0, Math.min(1, (svgX - PAD_L) / PLOT_W));
              const targetDist = ratio * totalClimbDist;

              let nearest = profile[0];
              let minDiff = Math.abs(nearest.distanceKm - targetDist);
              for (let i = 1; i < profile.length; i++) {
                const diff = Math.abs(profile[i].distanceKm - targetDist);
                if (diff < minDiff) {
                  minDiff = diff;
                  nearest = profile[i];
                }
              }
              onHoverClimb(climb);
              onHoverIndex(nearest.pointIndex);
            };

            const midGridEle = Math.round((rawMinEle + rawMaxEle) / 2);

            return (
              <article
                key={climb.id}
                className={`climb-card ${isSynced ? 'is-synced' : ''}`}
                onMouseEnter={() => onHoverClimb(climb)}
                onMouseLeave={() => {
                  onHoverClimb(null);
                  onHoverIndex(null);
                }}
              >
                <div className="climb-profile-pane">
                  <div className="climb-profile-topline tabular-nums">
                    <span className="climb-profile-ele-range mono">
                      {climb.startElevationM} m → {climb.summitElevationM} m
                    </span>
                    {syncedProfilePt ? (
                      <span className="climb-profile-live mono">
                        Km {(climb.startKm + syncedProfilePt.distanceKm).toFixed(1)} ·{' '}
                        {syncedRawPt?.elevationM !== undefined
                          ? Math.round(syncedRawPt.elevationM)
                          : syncedProfilePt.elevationM}{' '}
                        m ·{' '}
                        <em style={{ color: getGradeColor(syncedProfilePt.gradePct) }}>
                          {syncedProfilePt.gradePct.toFixed(1)}%
                        </em>
                      </span>
                    ) : (
                      <span className="climb-profile-hint">
                        Desliza para sincronizar perfil
                      </span>
                    )}
                  </div>

                  <svg
                    viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                    className="climb-svg"
                    onMouseMove={handleSvgMouseMove}
                    role="img"
                    aria-label={`Perfil altimétrico de ${climb.label}: ${climb.distanceKm} km al ${climb.avgGradePct}%`}
                  >
                    {/* Subtle horizontal guides */}
                    {[rawMinEle, midGridEle, rawMaxEle].map((eleVal, idx) => {
                      const y = yOfEle(eleVal);
                      return (
                        <g key={idx}>
                          <line
                            x1={PAD_L}
                            y1={y}
                            x2={PAD_L + PLOT_W}
                            y2={y}
                            stroke="#E8ECE4"
                            strokeWidth="1"
                            strokeDasharray={idx === 1 ? '3 3' : undefined}
                          />
                          <text
                            x={PAD_L - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="climb-axis-text"
                          >
                            {Math.round(eleVal)} m
                          </text>
                        </g>
                      );
                    })}

                    {/* Grade-colored vertical strips */}
                    {profile.slice(0, -1).map((pt, idx) => {
                      const next = profile[idx + 1];
                      const x1 = xOfDist(pt.distanceKm);
                      const y1 = yOfEle(pt.elevationM);
                      const x2 = xOfDist(next.distanceKm);
                      const y2 = yOfEle(next.elevationM);
                      const fill = getGradeColor(next.gradePct);
                      const pointsAttr = `${x1.toFixed(1)},${bottomY.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${bottomY.toFixed(1)}`;
                      return (
                        <polygon
                          key={idx}
                          points={pointsAttr}
                          fill={fill}
                          fillOpacity="0.82"
                          stroke={fill}
                          strokeWidth="0.4"
                        />
                      );
                    })}

                    {/* Crisp profile ridge line */}
                    <path
                      d={linePath}
                      fill="none"
                      stroke="#14191F"
                      strokeWidth="1.75"
                      strokeLinejoin="round"
                    />

                    {/* Summit marker */}
                    <circle
                      cx={xOfDist(profile[profile.length - 1].distanceKm)}
                      cy={yOfEle(profile[profile.length - 1].elevationM)}
                      r="3"
                      fill="#14191F"
                      stroke="#FFFFFF"
                      strokeWidth="1.2"
                    />

                    {/* Baseline & distance ticks */}
                    <line
                      x1={PAD_L}
                      y1={bottomY}
                      x2={PAD_L + PLOT_W}
                      y2={bottomY}
                      stroke="#C9D0C2"
                      strokeWidth="1"
                    />
                    {[0, 0.5, 1].map((t, i) => {
                      const x = PAD_L + t * PLOT_W;
                      const label =
                        t === 0
                          ? '0 km'
                          : `${(t * totalClimbDist).toFixed(1)} km`;
                      return (
                        <text
                          key={i}
                          x={x}
                          y={bottomY + 14}
                          textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}
                          className="climb-axis-text"
                        >
                          {label}
                        </text>
                      );
                    })}

                    {/* Synchronized live cursor */}
                    {syncedProfilePt && (
                      <g>
                        <line
                          x1={xOfDist(syncedProfilePt.distanceKm)}
                          y1={PAD_T - 4}
                          x2={xOfDist(syncedProfilePt.distanceKm)}
                          y2={bottomY}
                          stroke="#14191F"
                          strokeWidth="1"
                          strokeDasharray="3 3"
                          opacity="0.7"
                        />
                        <circle
                          cx={xOfDist(syncedProfilePt.distanceKm)}
                          cy={yOfEle(syncedProfilePt.elevationM)}
                          r="4.2"
                          fill="#1B5E9E"
                          stroke="#FFFFFF"
                          strokeWidth="1.6"
                        />
                      </g>
                    )}
                  </svg>
                </div>

                <div className="climb-info-pane">
                  <div className="climb-card-head">
                    <div className="climb-card-title-row">
                      <span className={`climb-cat-badge mono ${getCategoryClass(climb.category)}`}>
                        {climb.category}
                      </span>
                      <h3 className="climb-card-name">{climb.label}</h3>
                    </div>
                    <span className="climb-km-range mono">
                      Km {climb.startKm.toFixed(1)} – {climb.endKm.toFixed(1)}
                    </span>
                  </div>

                  <div className="climb-metrics-grid tabular-nums">
                    <div className="climb-metric-box">
                      <span className="climb-metric-label">Distancia</span>
                      <strong className="climb-metric-val mono">
                        {climb.distanceKm.toFixed(1)} km
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">Desnivel+</span>
                      <strong className="climb-metric-val mono is-ochre">
                        +{climb.elevationGainM} m
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">Pend. media</span>
                      <strong
                        className="climb-metric-val mono"
                        style={{ color: getGradeColor(climb.avgGradePct) }}
                      >
                        {climb.avgGradePct.toFixed(1)}%
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">Pend. máx</span>
                      <strong
                        className="climb-metric-val mono"
                        style={{ color: getGradeColor(climb.maxGradePct) }}
                      >
                        {climb.maxGradePct.toFixed(1)}%
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">Tiempo</span>
                      <strong className="climb-metric-val mono">
                        {formatDurationClock(climb.durationSec)}
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">VAM</span>
                      <strong className="climb-metric-val mono">
                        {climb.vamMh} m/h
                      </strong>
                    </div>

                    <div className="climb-metric-box">
                      <span className="climb-metric-label">FC media</span>
                      <strong className="climb-metric-val mono is-hr">
                        {climb.avgHrBpm !== undefined ? `${climb.avgHrBpm} ppm` : '—'}
                      </strong>
                    </div>

                    {hasPowerMeter && (
                      <div className="climb-metric-box">
                        <span className="climb-metric-label">Potencia media</span>
                        <strong className="climb-metric-val mono is-power">
                          {climb.avgPowerW !== undefined ? `${climb.avgPowerW} W` : '—'}
                          {climb.avgWPerKg !== undefined && (
                            <span className="climb-metric-sub">
                              ({climb.avgWPerKg.toFixed(2)} W/kg)
                            </span>
                          )}
                        </strong>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
