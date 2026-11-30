import { useMemo } from 'react';
import { computePeakEfforts } from '../lib/analytics';
import { formatEs, RideInsights, TerrainSegmentStats } from '../lib/rideInsights';
import { AthleteSettings, Ride } from '../types/ride';
import './RideDynamicsPanel.css';

interface RideDynamicsPanelProps {
  ride: Ride;
  settings: AthleteSettings;
  insights: RideInsights;
  hasPowerMeter: boolean;
  isWide?: boolean;
}

export function RideDynamicsPanel({
  ride,
  settings,
  insights,
  hasPowerMeter,
  isWide = false,
}: RideDynamicsPanelProps) {
  const { terrain, decoupling, best5Min, best20Min } = insights;

  const segments: Array<{ seg: TerrainSegmentStats; bg: string }> = [
    { seg: terrain.climb, bg: 'var(--ink)' },
    { seg: terrain.flat, bg: 'var(--ink-3)' },
    { seg: terrain.descent, bg: 'var(--rule)' },
  ];

  const peakEfforts = useMemo(
    () => (hasPowerMeter ? computePeakEfforts(ride.points, settings.weightKg) : []),
    [hasPowerMeter, ride.points, settings.weightKg],
  );

  const ftp = Math.max(50, settings.ftpWatts);

  return (
    <section
      className={`dyn-section rule-top ${isWide ? 'is-wide' : ''}`}
      aria-label="Dinámica de la salida y picos"
    >
      <div className="dyn-col">
        <div className="sec-head">
          <h2>Dinámica de la salida</h2>
        </div>

        <div className="terrain-bar" role="img" aria-label="Distribución por terreno">
          {segments.map(({ seg, bg }) =>
            seg.timePct > 0 ? (
              <span
                key={seg.key}
                style={{
                  flexGrow: Math.max(1, seg.timePct),
                  background: bg,
                }}
                title={`${seg.label}: ${formatEs(seg.timePct)} %`}
              />
            ) : null,
          )}
        </div>

        <div className="terrain-legend tabular-nums">
          {segments.map(({ seg }) => {
            const detail =
              hasPowerMeter && seg.avgPowerW !== undefined
                ? `${formatEs(seg.distanceKm, 1)} km, ${formatEs(seg.avgPowerW)} W`
                : seg.avgHrBpm !== undefined
                  ? `${formatEs(seg.distanceKm, 1)} km, ${formatEs(seg.avgHrBpm)} ppm`
                  : `${formatEs(seg.distanceKm, 1)} km`;
            return (
              <div key={seg.key}>
                <span className="terrain-lbl">{seg.label}</span>
                <b>{formatEs(seg.timePct)} %</b>
                <span className="terrain-sub">{detail}</span>
              </div>
            );
          })}
        </div>

        <dl className="dyn-kv tabular-nums">
          <div>
            <dt>VAM subiendo</dt>
            <dd>
              {terrain.climbingVamMh !== undefined
                ? `${formatEs(terrain.climbingVamMh)} m/h`
                : '—'}
            </dd>
          </div>

          <div>
            <dt>Desacople {decoupling ? decoupling.metricLabel : 'Pw:FC'}</dt>
            <dd>
              {decoupling
                ? `${decoupling.decouplingPct > 0 ? '+' : ''}${formatEs(decoupling.decouplingPct, 1)} %`
                : '—'}
            </dd>
            {decoupling && <span className="dyn-kv-note">{decoupling.status}</span>}
          </div>

          <div>
            <dt>Velocidad máx.</dt>
            <dd>{formatEs(ride.summary.maxSpeedKmh, 1)} km/h</dd>
          </div>

          <div>
            <dt>{ride.summary.avgCadenceRpm !== undefined ? 'Cadencia media' : 'Pendiente máx.'}</dt>
            <dd>
              {ride.summary.avgCadenceRpm !== undefined
                ? `${formatEs(ride.summary.avgCadenceRpm)} rpm`
                : terrain.hasElevationData
                  ? `${formatEs(terrain.maxGradePct, 1)} %`
                  : '—'}
            </dd>
          </div>
        </dl>
      </div>

      <div className="dyn-col dyn-peaks-col">
        {hasPowerMeter ? (
          <>
            <div className="sec-head dyn-peaks-head">
              <h2>Picos de potencia</h2>
              <span className="sec-note tabular-nums">{settings.weightKg} kg</span>
            </div>

            <table className="tbl tbl-peaks">
              <thead>
                <tr>
                  <th>Duración</th>
                  <th className="num">W</th>
                  <th className="num">W/kg</th>
                  <th className="num">% FTP</th>
                </tr>
              </thead>
              <tbody>
                {peakEfforts.map((effort) => (
                  <tr key={effort.label}>
                    <td>{effort.label}</td>
                    <td className="num">
                      {effort.watts !== undefined ? formatEs(effort.watts) : '—'}
                    </td>
                    <td className="num">
                      {effort.wPerKg !== undefined ? formatEs(effort.wPerKg, 2) : '—'}
                    </td>
                    <td className="num">
                      {effort.watts !== undefined ? formatEs((effort.watts / ftp) * 100) : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        ) : (
          <>
            <div className="sec-head dyn-peaks-head">
              <h2>Mejores esfuerzos sostenidos</h2>
            </div>

            <table className="tbl tbl-peaks">
              <thead>
                <tr>
                  <th>Tramo</th>
                  <th>Ubicación</th>
                  <th className="num">Ritmo</th>
                  <th className="num">FC media</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { label: '5 min', effort: best5Min },
                  { label: '20 min', effort: best20Min },
                ].map(({ label, effort }) => (
                  <tr key={label}>
                    <td>{label}</td>
                    <td>
                      {effort?.startKm !== undefined && effort.endKm !== undefined
                        ? `Km ${formatEs(effort.startKm, 1)}–${formatEs(effort.endKm, 1)}`
                        : '—'}
                    </td>
                    <td className="num">
                      {effort?.avgSpeedKmh !== undefined
                        ? `${formatEs(effort.avgSpeedKmh, 1)} km/h`
                        : '—'}
                    </td>
                    <td className="num">
                      {effort?.avgHrBpm !== undefined ? `${formatEs(effort.avgHrBpm)} ppm` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}
