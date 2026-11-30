import { Compass } from 'lucide-react';
import {
  formatDurationClock,
  getGradeColor,
  RideInsights,
  SustainedEffort,
  TerrainSegmentStats,
} from '../lib/rideInsights';
import { Ride } from '../types/ride';
import './RideDynamicsPanel.css';

interface RideDynamicsPanelProps {
  ride: Ride;
  insights: RideInsights;
  hasPowerMeter: boolean;
}

function renderEffortCard(
  title: string,
  effort: SustainedEffort | undefined,
  hasPowerMeter: boolean,
) {
  if (!effort) {
    return (
      <div className="dynamics-metric-card">
        <span className="dynamics-metric-label">{title}</span>
        <strong className="dynamics-metric-value mono">—</strong>
        <span className="dynamics-metric-sub">Duración insuficiente</span>
      </div>
    );
  }

  const showPower = hasPowerMeter && effort.avgPowerW !== undefined;
  const kmNote =
    effort.startKm !== undefined && effort.endKm !== undefined
      ? `Km ${effort.startKm.toFixed(1)}–${effort.endKm.toFixed(1)}`
      : undefined;

  return (
    <div className="dynamics-metric-card">
      <div className="dynamics-metric-top">
        <span className="dynamics-metric-label">{title}</span>
        {kmNote && <span className="dynamics-metric-tag mono">{kmNote}</span>}
      </div>

      {showPower ? (
        <>
          <strong className="dynamics-metric-value mono is-cobalt">
            {effort.avgPowerW} <span>W</span>
          </strong>
          <div className="dynamics-metric-sub mono">
            {effort.wPerKg !== undefined && <span>{effort.wPerKg.toFixed(2)} W/kg</span>}
            {effort.avgHrBpm !== undefined && (
              <>
                <span>·</span>
                <span>{effort.avgHrBpm} ppm</span>
              </>
            )}
          </div>
        </>
      ) : effort.avgSpeedKmh !== undefined ? (
        <>
          <strong className="dynamics-metric-value mono">
            {effort.avgSpeedKmh.toFixed(1)} <span>km/h</span>
          </strong>
          <div className="dynamics-metric-sub mono">
            {effort.avgHrBpm !== undefined ? (
              <span>{effort.avgHrBpm} ppm medios</span>
            ) : (
              <span>Ritmo pico sostenido</span>
            )}
          </div>
        </>
      ) : (
        <>
          <strong className="dynamics-metric-value mono is-crimson">
            {effort.avgHrBpm ?? '—'} <span>ppm</span>
          </strong>
          <span className="dynamics-metric-sub">Pulso medio sostenido</span>
        </>
      )}
    </div>
  );
}

export function RideDynamicsPanel({
  ride,
  insights,
  hasPowerMeter,
}: RideDynamicsPanelProps) {
  const { terrain, decoupling, best5Min, best20Min } = insights;
  const segments: TerrainSegmentStats[] = [
    terrain.climb,
    terrain.flat,
    terrain.descent,
  ];

  const decouplingStatusClass =
    decoupling?.status === 'Estable'
      ? 'is-stable'
      : decoupling?.status === 'Deriva moderada'
        ? 'is-moderate'
        : 'is-high';

  return (
    <section
      className="dynamics-panel panel"
      aria-label="Dinámica de etapa y perfil de terreno"
    >
      <div className="dynamics-header">
        <div className="dynamics-title-group">
          <Compass size={15} className="dynamics-icon" aria-hidden="true" />
          <h2 className="dynamics-title">Dinámica de etapa y perfil de terreno</h2>
        </div>

        <div className="dynamics-header-chips tabular-nums mono">
          {terrain.hasElevationData ? (
            <>
              <span>{insights.elevationPer10Km} m / 10 km</span>
              <span className="dynamics-chip-sep">·</span>
              <span>Descenso -{terrain.elevationLossM} m</span>
            </>
          ) : (
            <span>Terreno sin altimetría</span>
          )}
        </div>
      </div>

      <div className="dynamics-body">
        {/* Left column: Terrain distribution (Climb / Flat / Descent) */}
        <div className="dynamics-terrain-col">
          <div className="dynamics-col-head">
            <span className="dynamics-col-title">Distribución por pendiente</span>
            <span className="dynamics-col-note mono">
              Subida ≥1.5% · Llano ±1.5% · Bajada ≤-1.5%
            </span>
          </div>

          <div
            className="dynamics-terrain-bar tabular-nums"
            role="img"
            aria-label="Proporción de tiempo en subida, llano y bajada"
          >
            {segments.map((seg) => {
              if (seg.timePct <= 0) return null;
              return (
                <div
                  key={seg.key}
                  className={`dynamics-terrain-seg is-${seg.key}`}
                  style={{ width: `${Math.max(2, seg.timePct)}%` }}
                  title={`${seg.label}: ${seg.timePct.toFixed(1)}% (${formatDurationClock(seg.timeSec)}) · ${seg.distanceKm.toFixed(1)} km`}
                >
                  {seg.timePct >= 14 && (
                    <span className="mono">{Math.round(seg.timePct)}%</span>
                  )}
                </div>
              );
            })}
          </div>

          <div className="dynamics-terrain-table-wrap">
            <table className="dynamics-terrain-table tabular-nums">
              <thead>
                <tr>
                  <th>Terreno</th>
                  <th>Tiempo</th>
                  <th>Dist.</th>
                  <th>Vel. med.</th>
                  <th>{hasPowerMeter ? 'Pot.' : 'FC'}</th>
                </tr>
              </thead>
              <tbody>
                {segments.map((seg) => (
                  <tr key={seg.key}>
                    <td className="dynamics-terrain-name">
                      <span
                        className={`dynamics-terrain-dot is-${seg.key}`}
                        aria-hidden="true"
                      />
                      <span>{seg.label}</span>
                      <span className="dynamics-terrain-pct mono">
                        {Math.round(seg.timePct)}%
                      </span>
                    </td>
                    <td className="mono">
                      {seg.timeSec > 0 ? formatDurationClock(seg.timeSec) : '—'}
                    </td>
                    <td className="mono">
                      {seg.distanceKm > 0 ? `${seg.distanceKm.toFixed(1)} km` : '—'}
                    </td>
                    <td className="mono">
                      {seg.avgSpeedKmh > 0 ? `${seg.avgSpeedKmh.toFixed(1)} km/h` : '—'}
                    </td>
                    <td className="mono">
                      {hasPowerMeter
                        ? seg.avgPowerW !== undefined
                          ? `${seg.avgPowerW} W`
                          : '—'
                        : seg.avgHrBpm !== undefined
                          ? `${seg.avgHrBpm} ppm`
                          : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right column: 3x2 Advanced real metrics */}
        <div className="dynamics-metrics-grid tabular-nums">
          <div className="dynamics-metric-card">
            <div className="dynamics-metric-top">
              <span className="dynamics-metric-label">Velocidad máxima</span>
              {terrain.maxSpeedKmAt !== undefined && (
                <span className="dynamics-metric-tag mono">
                  Km {terrain.maxSpeedKmAt.toFixed(1)}
                </span>
              )}
            </div>
            <strong className="dynamics-metric-value mono">
              {ride.summary.maxSpeedKmh.toFixed(1)} <span>km/h</span>
            </strong>
            <span className="dynamics-metric-sub mono">
              Media {ride.summary.avgSpeedKmh.toFixed(1)} km/h
            </span>
          </div>

          <div className="dynamics-metric-card">
            <div className="dynamics-metric-top">
              <span className="dynamics-metric-label">Pendiente máx.</span>
              {terrain.maxElevationM !== undefined && (
                <span className="dynamics-metric-tag mono">
                  Techo {terrain.maxElevationM} m
                </span>
              )}
            </div>
            <strong
              className="dynamics-metric-value mono"
              style={{
                color: terrain.hasElevationData
                  ? getGradeColor(terrain.maxGradePct)
                  : undefined,
              }}
            >
              {terrain.hasElevationData ? `${terrain.maxGradePct.toFixed(1)}` : '—'}
              {terrain.hasElevationData && <span>%</span>}
            </strong>
            <span className="dynamics-metric-sub mono">
              {terrain.hasElevationData
                ? `Pend. media subida ${terrain.climb.avgGradePct.toFixed(1)}%`
                : 'Sin datos de altitud'}
            </span>
          </div>

          <div className="dynamics-metric-card">
            <div className="dynamics-metric-top">
              <span className="dynamics-metric-label">VAM subiendo</span>
            </div>
            <strong className="dynamics-metric-value mono is-ochre">
              {terrain.climbingVamMh !== undefined ? terrain.climbingVamMh : '—'}
              {terrain.climbingVamMh !== undefined && <span> m/h</span>}
            </strong>
            <span className="dynamics-metric-sub mono">
              {terrain.climb.timeSec > 0
                ? `${formatDurationClock(terrain.climb.timeSec)} en ascenso`
                : 'Sin tramos ≥ 1.5%'}
            </span>
          </div>

          <div className="dynamics-metric-card">
            <div className="dynamics-metric-top">
              <span className="dynamics-metric-label">Desacople</span>
              {decoupling && (
                <span className={`dynamics-decouple-pill ${decouplingStatusClass}`}>
                  {decoupling.status}
                </span>
              )}
            </div>
            {decoupling ? (
              <>
                <strong className="dynamics-metric-value mono">
                  {decoupling.decouplingPct > 0 ? '+' : ''}
                  {decoupling.decouplingPct.toFixed(1)}
                  <span>%</span>
                </strong>
                <span className="dynamics-metric-sub mono">
                  {decoupling.metricLabel}: {decoupling.firstHalfRatio.toFixed(2)} →{' '}
                  {decoupling.secondHalfRatio.toFixed(2)}
                </span>
              </>
            ) : (
              <>
                <strong className="dynamics-metric-value mono">—</strong>
                <span className="dynamics-metric-sub">Requiere ≥10 min con pulso</span>
              </>
            )}
          </div>

          {renderEffortCard('Mejor tramo 5 min', best5Min, hasPowerMeter)}
          {renderEffortCard('Mejor tramo 20 min', best20Min, hasPowerMeter)}
        </div>
      </div>
    </section>
  );
}
