import { useMemo, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import {
  computeHrZones,
  computePowerZones,
  getHrZoneMethodLabel,
  getPowerZoneMethodLabel,
} from '../lib/analytics';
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

function getHrSubtitle(settings: AthleteSettings): string {
  const methodLabel = getHrZoneMethodLabel(settings.hrZoneMethod);
  if (settings.hrZoneMethod === 'karvonen' || settings.hrZoneMethod === 'custom') {
    return `${methodLabel} · FC máx ${settings.maxHrBpm} / reposo ${settings.restingHrBpm} ppm`;
  }
  if (settings.hrZoneMethod === 'friel_lthr') {
    const lthr = settings.lthrBpm ?? Math.round(settings.maxHrBpm * 0.88);
    return `${methodLabel} · Umbral ${lthr} ppm`;
  }
  return `${methodLabel} · FC máx ${settings.maxHrBpm} ppm`;
}

export function ZonesPanel({ ride, settings }: ZonesPanelProps) {
  const hasPowerData = useMemo(
    () => ride.points.some((p) => typeof p.powerW === 'number' && p.powerW > 0),
    [ride.points],
  );
  const hasPower = settings.hasPowerMeter && hasPowerData;
  const hasHr = useMemo(
    () => ride.points.some((p) => typeof p.heartRateBpm === 'number' && p.heartRateBpm > 0),
    [ride.points],
  );

  const [preferredMode, setPreferredMode] = useState<ZoneMode>('power');
  const activeMode: ZoneMode = !settings.hasPowerMeter
    ? 'hr'
    : preferredMode === 'power' && hasPower
      ? 'power'
      : preferredMode === 'hr' && hasHr
        ? 'hr'
        : hasPower
          ? 'power'
          : 'hr';

  const buckets = useMemo(() => {
    if (activeMode === 'power' && hasPower) {
      return computePowerZones(ride.points, settings);
    }
    if (hasHr) {
      return computeHrZones(ride.points, settings);
    }
    return [];
  }, [activeMode, hasPower, hasHr, ride.points, settings]);

  const maxPct = useMemo(
    () => Math.max(10, ...buckets.map((b) => b.pct)),
    [buckets],
  );

  const dominantBucket = useMemo(() => {
    if (buckets.length === 0) return undefined;
    return [...buckets].sort((a, b) => b.pct - a.pct).find((b) => b.pct > 0);
  }, [buckets]);

  const nonZeroBuckets = useMemo(
    () => buckets.filter((b) => b.pct > 0),
    [buckets],
  );

  const powerMethodLabel = getPowerZoneMethodLabel(settings.powerZoneMethod);

  return (
    <section className="zones-panel panel" aria-label="Distribución por zonas">
      <div className="zones-header">
        <div className="zones-title-group">
          <BarChart3 size={15} className="zones-icon" aria-hidden="true" />
          <div>
            <h2 className="zones-title">
              {activeMode === 'power'
                ? `Zonas de potencia (${powerMethodLabel})`
                : 'Zonas de frecuencia cardíaca'}
            </h2>
            <p className="zones-subtitle mono">
              {activeMode === 'power'
                ? `${powerMethodLabel} · FTP ${settings.ftpWatts} W`
                : getHrSubtitle(settings)}
            </p>
          </div>
        </div>

        {settings.hasPowerMeter && hasPower && hasHr && (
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
          {settings.hasPowerMeter
            ? 'Esta salida no contiene datos de potencia ni de frecuencia cardíaca para calcular zonas.'
            : 'Esta salida no contiene datos de frecuencia cardíaca para calcular zonas.'}
        </div>
      ) : (
        <>
          {/* Compact stacked summary bar */}
          <div className="zones-summary-wrap">
            <div className="zones-summary-bar" role="img" aria-label="Resumen proporcional de zonas">
              {nonZeroBuckets.map((b) => (
                <div
                  key={b.zone}
                  className="zones-summary-seg"
                  style={{ width: `${Math.max(2, b.pct)}%`, backgroundColor: b.color }}
                  title={`${b.zone} ${b.name}: ${b.pct.toFixed(1)}% (${formatZoneTime(b.seconds)})`}
                />
              ))}
            </div>
            {dominantBucket && (
              <span className="zones-dominant-chip tabular-nums">
                <span
                  className="zones-dominant-dot"
                  style={{ backgroundColor: dominantBucket.color }}
                  aria-hidden="true"
                />
                <span>Dom.</span>
                <strong className="mono">
                  {dominantBucket.zone} · {dominantBucket.pct.toFixed(0)}%
                </strong>
              </span>
            )}
          </div>

          <div className="zones-list">
            {buckets.map((bucket) => {
              const barWidthPct = bucket.pct > 0 ? Math.max(2, (bucket.pct / maxPct) * 100) : 0;
              const isDominant = dominantBucket?.zone === bucket.zone && bucket.pct > 0;
              return (
                <div
                  key={bucket.zone}
                  className={`zone-row ${isDominant ? 'is-dominant' : ''}`}
                >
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
        </>
      )}
    </section>
  );
}
