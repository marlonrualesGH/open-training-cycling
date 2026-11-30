import {
  ClimbProfilePoint,
  DetectedClimb,
  formatDurationClock,
  formatEs,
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
const SVG_H = 54;
const PAD_T = 6;
const PAD_B = 2;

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

  return (
    <section className="climbs-section rule-top" aria-label="Subidas detectadas">
      <div className="sec-head">
        <h2>Subidas detectadas</h2>
        <div className="grade-legend" aria-label="Escala de pendiente">
          <span>
            <i style={{ background: 'var(--g1)' }} />
            &lt;3 %
          </span>
          <span>
            <i style={{ background: 'var(--g2)' }} />
            3–6
          </span>
          <span>
            <i style={{ background: 'var(--g3)' }} />
            6–9
          </span>
          <span>
            <i style={{ background: 'var(--g4)' }} />
            9–12
          </span>
          <span>
            <i style={{ background: 'var(--g5)' }} />
            &gt;12
          </span>
        </div>
      </div>

      {climbs.length === 0 ? (
        <p className="climbs-empty">
          Recorrido mayormente llano: no se detectaron ascensos con al menos 15 m de desnivel y
          1,2 % de pendiente media.
        </p>
      ) : (
        <div>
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
            const eleSpan = Math.max(24, rawMaxEle - rawMinEle);
            const minEle = rawMinEle - eleSpan * 0.24;
            const maxEle = rawMaxEle + eleSpan * 0.08;
            const plotSpan = Math.max(10, maxEle - minEle);

            const xOfDist = (dKm: number) => (dKm / totalClimbDist) * SVG_W;
            const yOfEle = (ele: number) =>
              PAD_T + (1 - (ele - minEle) / plotSpan) * (SVG_H - PAD_T - PAD_B);

            const linePath = profile
              .map(
                (pt, idx) =>
                  `${idx === 0 ? 'M' : 'L'}${xOfDist(pt.distanceKm).toFixed(1)} ${yOfEle(pt.elevationM).toFixed(1)}`,
              )
              .join(' ');

            const syncedPt = isIndexInside
              ? findNearestProfilePoint(profile, hoveredIndex!)
              : null;
            const syncedRawPt =
              isIndexInside && hoveredIndex !== null ? ride.points[hoveredIndex] : null;

            const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
              if (profile.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              if (rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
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

            return (
              <article
                key={climb.id}
                className={`climb-row ${isSynced ? 'is-synced' : ''}`}
                onMouseEnter={() => onHoverClimb(climb)}
                onMouseLeave={() => {
                  onHoverClimb(null);
                  onHoverIndex(null);
                }}
              >
                <div className="climb-head">
                  <span className="climb-name">{climb.label}</span>
                  <span className="climb-cat">
                    {climb.category} · {formatEs(climb.startElevationM)}→
                    {formatEs(climb.summitElevationM)} m
                  </span>
                  <span className="climb-at tabular-nums">
                    {syncedPt ? (
                      <>
                        km {formatEs(climb.startKm + syncedPt.distanceKm, 1)} ·{' '}
                        {formatEs(syncedRawPt?.elevationM ?? syncedPt.elevationM)} m ·{' '}
                        {formatEs(syncedPt.gradePct, 1)} %
                      </>
                    ) : (
                      <>km {formatEs(climb.startKm, 1)}</>
                    )}
                  </span>
                </div>

                <div className="climb-profile">
                  <svg
                    viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                    preserveAspectRatio="none"
                    className="climb-svg"
                    onPointerMove={handleSvgPointerMove}
                    role="img"
                    aria-label={`Perfil de ${climb.label}: ${formatEs(climb.distanceKm, 1)} km al ${formatEs(climb.avgGradePct, 1)} %`}
                  >
                    {profile.slice(0, -1).map((pt, idx) => {
                      const next = profile[idx + 1];
                      const x1 = xOfDist(pt.distanceKm);
                      const y1 = yOfEle(pt.elevationM);
                      const x2 = xOfDist(next.distanceKm) + 0.5;
                      const y2 = yOfEle(next.elevationM);
                      const fill = getGradeColor(next.gradePct);
                      return (
                        <path
                          key={idx}
                          d={`M${x1.toFixed(1)} ${SVG_H} L${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)} L${x2.toFixed(1)} ${SVG_H} Z`}
                          fill={fill}
                        />
                      );
                    })}

                    <path d={linePath} className="climb-ridge" />

                    {syncedPt && (
                      <g pointerEvents="none">
                        <line
                          x1={xOfDist(syncedPt.distanceKm)}
                          x2={xOfDist(syncedPt.distanceKm)}
                          y1={0}
                          y2={SVG_H}
                          className="climb-cross"
                        />
                        <circle
                          cx={xOfDist(syncedPt.distanceKm)}
                          cy={yOfEle(syncedPt.elevationM)}
                          r="3.2"
                          className="climb-dot"
                        />
                      </g>
                    )}
                  </svg>
                </div>

                <dl
                  className={`climb-metrics ${hasPowerMeter ? 'is-8' : 'is-7'} tabular-nums`}
                >
                  <div>
                    <dt>Distancia</dt>
                    <dd>{formatEs(climb.distanceKm, 1)} km</dd>
                  </div>
                  <div>
                    <dt>Desnivel</dt>
                    <dd>{formatEs(climb.elevationGainM)} m</dd>
                  </div>
                  <div>
                    <dt>Pend. media</dt>
                    <dd>{formatEs(climb.avgGradePct, 1)} %</dd>
                  </div>
                  <div>
                    <dt>Pend. máx.</dt>
                    <dd>{formatEs(climb.maxGradePct, 1)} %</dd>
                  </div>
                  <div>
                    <dt>Tiempo</dt>
                    <dd>{formatDurationClock(climb.durationSec)}</dd>
                  </div>
                  <div>
                    <dt>VAM</dt>
                    <dd>{formatEs(climb.vamMh)} m/h</dd>
                  </div>
                  {hasPowerMeter && (
                    <div>
                      <dt>Potencia</dt>
                      <dd>
                        {climb.avgPowerW !== undefined ? `${formatEs(climb.avgPowerW)} W` : '—'}
                      </dd>
                    </div>
                  )}
                  <div>
                    <dt>FC</dt>
                    <dd>
                      {climb.avgHrBpm !== undefined ? `${formatEs(climb.avgHrBpm)} ppm` : '—'}
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
