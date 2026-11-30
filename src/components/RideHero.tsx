import { ChevronLeft, ChevronRight, List } from 'lucide-react';
import { formatDurationClock, formatEs, RideInsights } from '../lib/rideInsights';
import { AthleteSettings, Ride } from '../types/ride';
import './RideHero.css';

interface RideHeroProps {
  ride: Ride;
  settings: AthleteSettings;
  insights: RideInsights;
  ridesCount: number;
  hasPrevRide: boolean;
  hasNextRide: boolean;
  onPrevRide: () => void;
  onNextRide: () => void;
  onOpenDrawer: () => void;
}

function formatLongDateEs(dateIso: string): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'Fecha desconocida';
  const text = new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatStartClock(dateIso: string): string | null {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat('es-ES', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function RideHero({
  ride,
  settings,
  insights,
  ridesCount,
  hasPrevRide,
  hasNextRide,
  onPrevRide,
  onNextRide,
  onOpenDrawer,
}: RideHeroProps) {
  const { summary } = ride;
  const { stage, terrain } = insights;

  const hasPowerHero = settings.hasPowerMeter && summary.avgPowerW !== undefined;
  const primaryWatts = summary.normalizedPowerW ?? summary.avgPowerW;

  const wPerKg =
    primaryWatts !== undefined && settings.weightKg > 0
      ? formatEs(primaryWatts / settings.weightKg, 2)
      : undefined;

  const vi =
    summary.normalizedPowerW !== undefined &&
    summary.avgPowerW !== undefined &&
    summary.avgPowerW > 0
      ? formatEs(summary.normalizedPowerW / summary.avgPowerW, 2)
      : undefined;

  const hrPctMax =
    summary.avgHrBpm !== undefined && settings.maxHrBpm > 0
      ? Math.round((summary.avgHrBpm / settings.maxHrBpm) * 100)
      : undefined;

  const startClock = formatStartClock(ride.dateIso);
  const metaParts: string[] = [
    startClock ? `${formatLongDateEs(ride.dateIso)}, salida a las ${startClock}` : formatLongDateEs(ride.dateIso),
  ];
  if (ride.location) metaParts.push(ride.location);
  metaParts.push(stage.label);

  return (
    <>
      <div className="ride-title-block" data-r="" style={{ '--i': 0 } as React.CSSProperties}>
        <div className="ride-title-copy">
          <h1>{ride.name}</h1>
          <p className="ride-meta">{metaParts.join('. ')}.</p>
        </div>

        <div className="ride-nav">
          <button
            type="button"
            className="btn ride-drawer-trigger tabular-nums"
            onClick={onOpenDrawer}
            title="Ver todas las salidas (⌘K)"
          >
            <List size={14} aria-hidden="true" />
            <span>Salidas ({ridesCount})</span>
          </button>

          <div className="ride-step-nav" role="group" aria-label="Navegar entre salidas">
            <button
              type="button"
              className="ride-step-btn"
              onClick={onPrevRide}
              disabled={!hasPrevRide}
              title="Salida anterior en el tiempo"
            >
              <ChevronLeft size={14} aria-hidden="true" />
              <span>Anterior</span>
            </button>
            <button
              type="button"
              className="ride-step-btn"
              onClick={onNextRide}
              disabled={!hasNextRide}
              title="Salida siguiente en el tiempo"
            >
              <span>Siguiente</span>
              <ChevronRight size={14} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <dl
        className={`metrics-strip ${hasPowerHero ? 'is-8' : 'is-6'} tabular-nums`}
        data-r=""
        style={{ '--i': 1 } as React.CSSProperties}
        aria-label="Métricas principales de la salida"
      >
        <div className="metric-item">
          <dt>Distancia</dt>
          <dd>
            {formatEs(summary.distanceKm, 1)}
            <small>km</small>
          </dd>
          <span className="metric-sub">{formatEs(summary.avgSpeedKmh, 1)} km/h de media</span>
        </div>

        <div className="metric-item">
          <dt>Tiempo en movimiento</dt>
          <dd>{formatDurationClock(summary.movingTimeSec)}</dd>
          <span className="metric-sub">
            {summary.elapsedTimeSec > summary.movingTimeSec + 20
              ? `Total ${formatDurationClock(summary.elapsedTimeSec)}`
              : startClock
                ? `Salida ${startClock}`
                : `${insights.activeTimePct} % activo`}
          </span>
        </div>

        <div className="metric-item">
          <dt>Desnivel positivo</dt>
          <dd>
            {formatEs(summary.elevationGainM)}
            <small>m</small>
          </dd>
          <span className="metric-sub">
            {terrain.maxElevationM !== undefined
              ? `Máx. ${formatEs(terrain.maxElevationM)} m`
              : `${formatEs(insights.elevationPer10Km)} m / 10 km`}
          </span>
        </div>

        {hasPowerHero ? (
          <>
            <div className="metric-item">
              <dt>Potencia normalizada</dt>
              <dd>
                {primaryWatts !== undefined ? formatEs(primaryWatts) : '—'}
                {primaryWatts !== undefined && <small>W</small>}
              </dd>
              <span className="metric-sub">{wPerKg ? `${wPerKg} W/kg` : 'Sin potencia'}</span>
            </div>

            <div className="metric-item">
              <dt>Intensidad</dt>
              <dd>
                {summary.intensityFactor !== undefined ? formatEs(summary.intensityFactor, 2) : '—'}
              </dd>
              <span className="metric-sub">IF sobre FTP {settings.ftpWatts} W</span>
            </div>

            <div className="metric-item">
              <dt>Carga</dt>
              <dd>
                {summary.tss !== undefined ? formatEs(summary.tss) : '—'}
                {summary.tss !== undefined && <small>TSS</small>}
              </dd>
              <span className="metric-sub">
                {insights.workKj !== undefined
                  ? `${formatEs(insights.workKj)} kJ`
                  : summary.caloriesKcal !== undefined
                    ? `${formatEs(summary.caloriesKcal)} kcal`
                    : '—'}
              </span>
            </div>

            <div className="metric-item">
              <dt>Potencia media</dt>
              <dd>
                {formatEs(summary.avgPowerW!)}
                <small>W</small>
              </dd>
              <span className="metric-sub">
                {vi
                  ? `VI ${vi}`
                  : summary.maxPowerW !== undefined
                    ? `Máx. ${formatEs(summary.maxPowerW)} W`
                    : '—'}
              </span>
            </div>

            <div className="metric-item">
              <dt>FC media</dt>
              <dd>
                {summary.avgHrBpm !== undefined ? formatEs(summary.avgHrBpm) : '—'}
                {summary.avgHrBpm !== undefined && <small>ppm</small>}
              </dd>
              <span className="metric-sub">
                {summary.maxHrBpm !== undefined
                  ? `Máx. ${formatEs(summary.maxHrBpm)} ppm`
                  : 'Sin datos de pulso'}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="metric-item">
              <dt>FC media</dt>
              <dd>
                {summary.avgHrBpm !== undefined ? formatEs(summary.avgHrBpm) : '—'}
                {summary.avgHrBpm !== undefined && <small>ppm</small>}
              </dd>
              <span className="metric-sub">
                {summary.maxHrBpm !== undefined
                  ? `Máx. ${formatEs(summary.maxHrBpm)} ppm`
                  : 'Sin datos de pulso'}
              </span>
            </div>

            <div className="metric-item">
              <dt>Carga</dt>
              <dd>
                {summary.tss !== undefined ? formatEs(summary.tss) : '—'}
                {summary.tss !== undefined && <small>hrTSS</small>}
              </dd>
              <span className="metric-sub">
                {hrPctMax !== undefined
                  ? `${hrPctMax} % FC máx.`
                  : summary.caloriesKcal !== undefined
                    ? `${formatEs(summary.caloriesKcal)} kcal`
                    : '—'}
              </span>
            </div>

            <div className="metric-item">
              <dt>Velocidad máx.</dt>
              <dd>
                {formatEs(summary.maxSpeedKmh, 1)}
                <small>km/h</small>
              </dd>
              <span className="metric-sub">
                {summary.avgCadenceRpm !== undefined
                  ? `Cadencia ${formatEs(summary.avgCadenceRpm)} rpm`
                  : summary.caloriesKcal !== undefined
                    ? `${formatEs(summary.caloriesKcal)} kcal`
                    : '—'}
              </span>
            </div>
          </>
        )}
      </dl>
    </>
  );
}
