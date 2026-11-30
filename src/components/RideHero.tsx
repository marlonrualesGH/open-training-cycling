import { Calendar, Flame, Gauge, MapPin, Mountain, Timer, Zap } from 'lucide-react';
import {
  formatDurationClock,
  formatDurationShort,
  RideInsights,
} from '../lib/rideInsights';
import { AthleteSettings, Ride } from '../types/ride';
import './RideHero.css';

interface RideHeroProps {
  ride: Ride;
  settings: AthleteSettings;
  insights: RideInsights;
}

const SOURCE_BADGES: Record<Ride['source'], string> = {
  fit: 'Archivo .FIT',
  gpx: 'Archivo .GPX',
  strava: 'Strava',
  sample: 'Etapa de ejemplo',
};

function formatLongDateEs(dateIso: string): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'Fecha desconocida';
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

export function RideHero({ ride, settings, insights }: RideHeroProps) {
  const { summary } = ride;
  const { stage, zones, zoneMode, dominantZone, terrain } = insights;

  const hasPowerHero =
    settings.hasPowerMeter && summary.avgPowerW !== undefined;

  const primaryWatts = summary.normalizedPowerW ?? summary.avgPowerW;
  const wPerKg =
    primaryWatts !== undefined && settings.weightKg > 0
      ? (primaryWatts / settings.weightKg).toFixed(2)
      : undefined;

  const hrPctMax =
    summary.avgHrBpm !== undefined && settings.maxHrBpm > 0
      ? Math.round((summary.avgHrBpm / settings.maxHrBpm) * 100)
      : undefined;

  const nonZeroZones = zones.filter((z) => z.pct > 0);
  const topZones = [...nonZeroZones]
    .sort((a, b) => b.pct - a.pct)
    .slice(0, 3);

  const climbPct = Math.round(terrain.climb.timePct);
  const flatPct = Math.round(terrain.flat.timePct);
  const descentPct = Math.max(0, 100 - climbPct - flatPct);

  return (
    <section
      className={`ride-hero panel is-accent-${stage.accent}`}
      aria-label="Resumen editorial de la salida"
    >
      <div className="ride-hero-accent-bar" aria-hidden="true" />

      {/* Editorial Masthead + Physiological Signature */}
      <div className="ride-hero-masthead">
        <div className="ride-hero-identity">
          <div className="ride-hero-meta">
            <span className={`ride-stage-badge is-${stage.accent}`}>
              <span className="ride-stage-dot" aria-hidden="true" />
              <span>{stage.label}</span>
            </span>

            {ride.location && (
              <span className="ride-meta-item">
                <MapPin size={12.5} aria-hidden="true" />
                <span>{ride.location}</span>
              </span>
            )}

            <span className="ride-meta-item">
              <Calendar size={12.5} aria-hidden="true" />
              <span className="ride-meta-date">{formatLongDateEs(ride.dateIso)}</span>
            </span>

            <span className="ride-source-pill">{SOURCE_BADGES[ride.source]}</span>
          </div>

          <h1 className="ride-hero-title">{ride.name}</h1>
        </div>

        <div className="ride-hero-signature">
          <div className="ride-hero-load-row">
            {summary.tss !== undefined && (
              <div className="ride-load-pill mono tabular-nums">
                <span className="ride-load-key">
                  {hasPowerHero ? 'TSS' : 'hrTSS'}
                </span>
                <strong>{Math.round(summary.tss)}</strong>
                {hasPowerHero && summary.intensityFactor !== undefined && (
                  <span className="ride-load-sub">
                    · IF {summary.intensityFactor.toFixed(2)}
                  </span>
                )}
                {!hasPowerHero && hrPctMax !== undefined && (
                  <span className="ride-load-sub">· {hrPctMax}% FC máx</span>
                )}
              </div>
            )}

            {zoneMode !== 'none' && dominantZone && (
              <div className="ride-dominant-pill tabular-nums">
                <span
                  className="ride-dominant-swatch"
                  style={{ backgroundColor: dominantZone.color }}
                  aria-hidden="true"
                />
                <span>
                  {zoneMode === 'power' ? 'Potencia' : 'Pulso'} dom.{' '}
                  <strong className="mono">
                    {dominantZone.zone} {Math.round(dominantZone.pct)}%
                  </strong>
                </span>
              </div>
            )}
          </div>

          {nonZeroZones.length > 0 && (
            <div className="ride-zone-ribbon-wrap">
              <div
                className="ride-zone-ribbon"
                role="img"
                aria-label={`Distribución por zonas de ${zoneMode === 'power' ? 'potencia' : 'frecuencia cardíaca'}`}
              >
                {nonZeroZones.map((z) => (
                  <div
                    key={z.zone}
                    className="ride-zone-segment"
                    style={{
                      width: `${Math.max(1.5, z.pct)}%`,
                      backgroundColor: z.color,
                    }}
                    title={`${z.zone} ${z.name} (${z.rangeLabel}): ${z.pct.toFixed(1)}% · ${formatDurationShort(z.seconds)}`}
                  />
                ))}
              </div>
              <div className="ride-zone-micro-legend tabular-nums">
                {topZones.map((z) => (
                  <span key={z.zone} className="ride-zone-micro-item">
                    <span
                      className="ride-zone-micro-dot"
                      style={{ backgroundColor: z.color }}
                      aria-hidden="true"
                    />
                    <span className="mono">{z.zone}</span>
                    <em>{Math.round(z.pct)}%</em>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 4 Protagonist KPIs Deck */}
      <div className="ride-hero-kpi-deck tabular-nums">
        {/* KPI 1: Distancia */}
        <div className="ride-kpi-cell">
          <div className="ride-kpi-header">
            <Gauge size={13} className="ride-kpi-icon" aria-hidden="true" />
            <span className="ride-kpi-label">Distancia</span>
          </div>
          <div className="ride-kpi-value-row">
            <strong className="ride-kpi-value mono">
              {summary.distanceKm.toFixed(1)}
            </strong>
            <span className="ride-kpi-unit">km</span>
          </div>
          <div className="ride-kpi-sub mono">
            <span>Media {summary.avgSpeedKmh.toFixed(1)} km/h</span>
            <span className="ride-kpi-sep">·</span>
            <span>Máx {summary.maxSpeedKmh.toFixed(1)} km/h</span>
          </div>
        </div>

        {/* KPI 2: Desnivel+ */}
        <div className="ride-kpi-cell">
          <div className="ride-kpi-header">
            <Mountain size={13} className="ride-kpi-icon is-ochre" aria-hidden="true" />
            <span className="ride-kpi-label">Desnivel positivo</span>
          </div>
          <div className="ride-kpi-value-row">
            <strong className="ride-kpi-value mono is-ochre">
              +{Math.round(summary.elevationGainM)}
            </strong>
            <span className="ride-kpi-unit">m</span>
          </div>
          <div className="ride-kpi-sub mono">
            <span>
              Máx {terrain.hasElevationData ? `${terrain.maxGradePct.toFixed(1)}%` : '—'}
            </span>
            <span className="ride-kpi-sep">·</span>
            <span>
              {terrain.climbingVamMh !== undefined
                ? `VAM ${terrain.climbingVamMh} m/h`
                : `${insights.elevationPer10Km} m/10km`}
            </span>
          </div>
        </div>

        {/* KPI 3: Tiempo en movimiento */}
        <div className="ride-kpi-cell">
          <div className="ride-kpi-header">
            <Timer size={13} className="ride-kpi-icon" aria-hidden="true" />
            <span className="ride-kpi-label">Tiempo en movimiento</span>
          </div>
          <div className="ride-kpi-value-row">
            <strong className="ride-kpi-value mono">
              {formatDurationClock(summary.movingTimeSec)}
            </strong>
          </div>
          <div className="ride-kpi-sub mono">
            <span>Total {formatDurationClock(summary.elapsedTimeSec)}</span>
            <span className="ride-kpi-sep">·</span>
            <span>{insights.activeTimePct}% activo</span>
          </div>
        </div>

        {/* KPI 4: Intensidad / Carga */}
        <div className="ride-kpi-cell">
          <div className="ride-kpi-header">
            <Zap
              size={13}
              className={`ride-kpi-icon ${hasPowerHero ? 'is-cobalt' : 'is-crimson'}`}
              aria-hidden="true"
            />
            <span className="ride-kpi-label">
              {hasPowerHero ? 'Potencia NP / Media' : 'Frecuencia cardíaca'}
            </span>
          </div>

          {hasPowerHero ? (
            <>
              <div className="ride-kpi-value-row">
                <strong className="ride-kpi-value mono is-cobalt">
                  {Math.round(summary.normalizedPowerW ?? summary.avgPowerW!)}
                </strong>
                <span className="ride-kpi-unit">W</span>
                <span className="ride-kpi-secondary mono">
                  / {Math.round(summary.avgPowerW!)} W med.
                </span>
              </div>
              <div className="ride-kpi-sub mono">
                <span>IF {summary.intensityFactor?.toFixed(2) ?? '—'}</span>
                <span className="ride-kpi-sep">·</span>
                <span>TSS {summary.tss !== undefined ? Math.round(summary.tss) : '—'}</span>
                {wPerKg && (
                  <>
                    <span className="ride-kpi-sep">·</span>
                    <span>{wPerKg} W/kg</span>
                  </>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="ride-kpi-value-row">
                <strong className="ride-kpi-value mono is-crimson">
                  {summary.avgHrBpm !== undefined ? Math.round(summary.avgHrBpm) : '—'}
                </strong>
                {summary.avgHrBpm !== undefined && (
                  <span className="ride-kpi-unit">ppm</span>
                )}
                {summary.maxHrBpm !== undefined && (
                  <span className="ride-kpi-secondary mono">
                    / {Math.round(summary.maxHrBpm)} máx
                  </span>
                )}
              </div>
              <div className="ride-kpi-sub mono">
                <span>
                  hrTSS {summary.tss !== undefined ? Math.round(summary.tss) : '—'}
                </span>
                {hrPctMax !== undefined && (
                  <>
                    <span className="ride-kpi-sep">·</span>
                    <span>{hrPctMax}% FC máx</span>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Bottom Telemetry Complement Rail */}
      <div className="ride-hero-rail tabular-nums">
        <div className="ride-rail-item">
          <span className="ride-rail-label">Altitud máx</span>
          <strong className="ride-rail-val mono">
            {terrain.maxElevationM !== undefined ? `${terrain.maxElevationM} m` : 'Sin datos'}
          </strong>
          {terrain.minElevationM !== undefined &&
            terrain.maxElevationM !== undefined &&
            terrain.maxElevationM > terrain.minElevationM && (
              <span className="ride-rail-extra mono">
                ({terrain.minElevationM}–{terrain.maxElevationM} m)
              </span>
            )}
        </div>

        <div className="ride-rail-item">
          {summary.avgCadenceRpm !== undefined ? (
            <>
              <span className="ride-rail-label">Cadencia media</span>
              <strong className="ride-rail-val mono">
                {Math.round(summary.avgCadenceRpm)} rpm
              </strong>
            </>
          ) : (
            <>
              <span className="ride-rail-label">Desnivel negativo</span>
              <strong className="ride-rail-val mono">
                {terrain.hasElevationData ? `-${terrain.elevationLossM} m` : '—'}
              </strong>
            </>
          )}
          {hasPowerHero && summary.avgHrBpm !== undefined && (
            <span className="ride-rail-extra mono">
              · FC {Math.round(summary.avgHrBpm)} ppm
            </span>
          )}
        </div>

        <div className="ride-rail-item">
          <Flame size={12.5} className="ride-rail-icon" aria-hidden="true" />
          <span className="ride-rail-label">Energía</span>
          <strong className="ride-rail-val mono">
            {summary.caloriesKcal !== undefined
              ? `${summary.caloriesKcal.toLocaleString('es-ES')} kcal`
              : '—'}
          </strong>
          {settings.hasPowerMeter && insights.workKj !== undefined && (
            <span className="ride-rail-extra mono">
              ({insights.workKj.toLocaleString('es-ES')} kJ)
            </span>
          )}
        </div>

        <div className="ride-rail-item ride-rail-terrain">
          <span className="ride-rail-label">Terreno</span>
          {terrain.hasElevationData ? (
            <div className="ride-rail-terrain-info">
              <div className="ride-rail-terrain-bar" aria-hidden="true">
                {climbPct > 0 && (
                  <span
                    className="is-climb"
                    style={{ width: `${climbPct}%` }}
                  />
                )}
                {flatPct > 0 && (
                  <span
                    className="is-flat"
                    style={{ width: `${flatPct}%` }}
                  />
                )}
                {descentPct > 0 && (
                  <span
                    className="is-descent"
                    style={{ width: `${descentPct}%` }}
                  />
                )}
              </div>
              <span className="ride-rail-terrain-text mono">
                Sub {climbPct}% · Lla {flatPct}% · Baj {descentPct}%
              </span>
            </div>
          ) : (
            <strong className="ride-rail-val mono">Plano / Rodillo</strong>
          )}
        </div>
      </div>
    </section>
  );
}
