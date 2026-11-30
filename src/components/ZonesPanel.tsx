import { useMemo } from 'react';
import {
  computeHrZones,
  computePowerZones,
  getHrZoneMethodLabel,
  getPowerZoneMethodLabel,
} from '../lib/analytics';
import { formatEs } from '../lib/rideInsights';
import { AthleteSettings, Ride, ZoneBucket } from '../types/ride';
import './ZonesPanel.css';

interface ZonesPanelProps {
  ride: Ride;
  settings: AthleteSettings;
}

function formatZoneTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) {
    return `${h} h ${String(m).padStart(2, '0')} min`;
  }
  if (m === 0 && s > 0) {
    return `${s} s`;
  }
  return `${m} min`;
}

function formatCompactRange(rangeLabel: string): string {
  return rangeLabel
    .replace(' ppm', '')
    .replace(' W', '')
    .replace('≥ ', '> ')
    .trim();
}

function getHrSubtitle(settings: AthleteSettings): string {
  if (settings.hrZoneMethod === 'friel_lthr') {
    const lthr = settings.lthrBpm ?? Math.round(settings.maxHrBpm * 0.88);
    return `Umbral ${lthr} ppm`;
  }
  return `FC máx. ${settings.maxHrBpm} ppm`;
}

interface ZoneSectionProps {
  title: string;
  reference: string;
  buckets: ZoneBucket[];
}

function ZoneSection({ title, reference, buckets }: ZoneSectionProps) {
  const maxPct = Math.max(10, ...buckets.map((b) => b.pct));

  return (
    <div className="zone-block">
      <div className="zone-sub">
        <span>{title}</span>
        <span className="zone-sub-ref tabular-nums">{reference}</span>
      </div>

      <div className="zstack" role="img" aria-label={`Resumen de ${title}`}>
        {buckets
          .filter((b) => b.pct > 0)
          .map((b) => (
            <span
              key={b.zone}
              style={{
                flexGrow: Math.max(1, b.pct),
                background: b.color,
              }}
              title={`${b.zone} ${b.name}: ${formatEs(b.pct, 1)} % (${formatZoneTime(b.seconds)})`}
            />
          ))}
      </div>

      <div className="zones-list">
        {buckets.map((bucket) => {
          const widthPct = bucket.pct > 0 ? Math.max(2, (bucket.pct / maxPct) * 100) : 0;
          return (
            <div key={bucket.zone} className="zrow">
              <span className="zid">{bucket.zone}</span>
              <span className="zname" title={bucket.name}>
                {bucket.name}
              </span>
              <span className="zrange tabular-nums">{formatCompactRange(bucket.rangeLabel)}</span>
              <span className="zbar" aria-hidden="true">
                <span
                  className="zfill"
                  style={{
                    width: `${widthPct}%`,
                    background: bucket.color,
                  }}
                />
              </span>
              <span className="ztime tabular-nums">{formatZoneTime(bucket.seconds)}</span>
              <span className="zpct tabular-nums">{formatEs(bucket.pct, 1)} %</span>
            </div>
          );
        })}
      </div>
    </div>
  );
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

  const powerBuckets = useMemo(
    () => (hasPower ? computePowerZones(ride.points, settings) : []),
    [hasPower, ride.points, settings],
  );

  const hrBuckets = useMemo(
    () => (hasHr ? computeHrZones(ride.points, settings) : []),
    [hasHr, ride.points, settings],
  );

  const powerMethodLabel = getPowerZoneMethodLabel(settings.powerZoneMethod);
  const hrMethodLabel = getHrZoneMethodLabel(settings.hrZoneMethod);

  return (
    <section className="zones-section rule-top" aria-label="Distribución por zonas">
      <div className="sec-head">
        <h2>Zonas</h2>
        <span className="sec-note">Tiempo en cada zona</span>
      </div>

      {powerBuckets.length === 0 && hrBuckets.length === 0 ? (
        <p className="zones-empty">
          {settings.hasPowerMeter
            ? 'Esta salida no contiene datos de potencia ni de frecuencia cardíaca para calcular zonas.'
            : 'Esta salida no contiene datos de frecuencia cardíaca para calcular zonas.'}
        </p>
      ) : (
        <div className={`zones-stack ${powerBuckets.length > 0 && hrBuckets.length > 0 ? 'has-both' : ''}`}>
          {powerBuckets.length > 0 && (
            <ZoneSection
              title={`Potencia, ${powerMethodLabel}`}
              reference={`FTP ${settings.ftpWatts} W`}
              buckets={powerBuckets}
            />
          )}

          {hrBuckets.length > 0 && (
            <ZoneSection
              title={`Frecuencia cardíaca, ${hrMethodLabel}`}
              reference={getHrSubtitle(settings)}
              buckets={hrBuckets}
            />
          )}
        </div>
      )}
    </section>
  );
}
