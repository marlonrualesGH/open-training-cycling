import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { computeHrZones, computePowerZones } from '../lib/analytics';
import { AthleteSettings, Ride } from '../types/ride';
import './ZonesPanel.css';

interface ZonesPanelProps {
  ride: Ride;
  settings: AthleteSettings;
}

type ZoneMode = 'power' | 'hr';

function formatZoneTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function ZonesPanel({ ride, settings }: ZonesPanelProps) {
  const hasPower = useMemo(
    () => ride.points.some((p) => typeof p.powerW === 'number' && p.powerW > 0),
    [ride.points],
  );
  const hasHr = useMemo(
    () => ride.points.some((p) => typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0),
    [ride.points],
  );

  const [preferredMode, setPreferredMode] = useState<ZoneMode>('power');
  const activeMode: ZoneMode =
    preferredMode === 'power' && hasPower
      ? 'power'
      : preferredMode === 'hr' && hasHr
        ? 'hr'
        : hasPower
          ? 'power'
          : 'hr';

  const buckets = useMemo(() => {
    if (activeMode === 'power' && hasPower) {
      return computePowerZones(ride.points, settings.ftpWatts);
    }
    if (hasHr) {
      return computeHrZones(ride.points, settings.maxHrBpm);
    }
    return [];
  }, [activeMode, hasPower, hasHr, ride.points, settings.ftpWatts, settings.maxHrBpm]);

  const maxPct = useMemo(
    () => Math.max(10, ...buckets.map((b) => b.pct)),
    [buckets],
  );

  return (
    <section className="zones-panel panel" aria-label="Distribución por zonas">
      <div className="zones-header">
        <div className="zones-title-group">
          <BarChart3 size={15} className="zones-icon" aria-hidden="true" />
          <div>
            <h2 className="zones-title">
              {activeMode === 'power'
                ? 'Zonas de potencia (Coggan)'
                : 'Zonas de frecuencia cardíaca'}
            </h2>
            <p className="zones-subtitle mono">
              {activeMode === 'power'
                ? `Referencia FTP: ${settings.ftpWatts} W`
                : `Referencia FC máx: ${settings.maxHrBpm} ppm`}
            </p>
          </div>
        </div>

        {hasPower && hasHr && (
          <div className="zones-switch" role="group" aria-label="Tipo de zonas">
            <button
              type="button"
              className={`zones-switch-btn ${activeMode === 'power' ? 'is-active' : ''}`}
              onClick={() => setPreferredMode('power')}
            >
              Potencia
            </button>
            <button
              type="button"
              className={`zones-switch-btn ${activeMode === 'hr' ? 'is-active' : ''}`}
              onClick={() => setPreferredMode('hr')}
            >
              FC
            </button>
          </div>
        )}
      </div>

      {buckets.length === 0 ? (
        <div className="zones-empty">
          Esta salida no contiene datos de potencia ni de frecuencia cardíaca para calcular zonas.
        </div>
      ) : (
        <div className="zones-list">
          {buckets.map((bucket) => {
            const barWidthPct = bucket.pct > 0 ? Math.max(2, (bucket.pct / maxPct) * 100) : 0;
            return (
              <div key={bucket.zone} className="zone-row">
                <div className="zone-meta">
                  <span
                    className="zone-code mono"
                    style={{
                      borderColor: bucket.color,
                      color: bucket.color,
                    }}
                  >
                    {bucket.zone}
                  </span>
                  <div className="zone-label-wrap">
                    <span className="zone-name">{bucket.name}</span>
                    <span className="zone-range mono">{bucket.rangeLabel}</span>
                  </div>
                </div>

                <div className="zone-bar-track" aria-hidden="true">
                  <div
                    className="zone-bar-fill"
                    style={{
                      width: `${barWidthPct}%`,
                      backgroundColor: bucket.color,
                    }}
                  />
                </div>

                <div className="zone-values tabular-nums">
                  <span className="zone-time mono">{formatZoneTime(bucket.seconds)}</span>
                  <span className="zone-pct mono">{bucket.pct.toFixed(1)}%</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
