import { useMemo } from 'react';
import { Award, Flag } from 'lucide-react';
import { computePeakEfforts } from '../lib/analytics';
import { AthleteSettings, Ride } from '../types/ride';
import './SplitsPanel.css';

interface SplitsPanelProps {
  ride: Ride;
  settings: AthleteSettings;
}

function formatSplitDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function SplitsPanel({ ride, settings }: SplitsPanelProps) {
  const peakEfforts = useMemo(
    () => (settings.hasPowerMeter ? computePeakEfforts(ride.points, settings.weightKg) : []),
    [ride.points, settings.weightKg, settings.hasPowerMeter],
  );

  const hasPeakPower = peakEfforts.some((e) => e.watts !== undefined);

  return (
    <section className="splits-panel panel" aria-label="Parciales y esfuerzos pico">
      {settings.hasPowerMeter && (
        <>
          <div className="splits-section-header">
            <div className="splits-title-group">
              <Award size={15} className="splits-icon-peak" aria-hidden="true" />
              <h2 className="splits-title">Esfuerzos pico de potencia</h2>
            </div>
            <span className="splits-weight-tag mono">Peso: {settings.weightKg} kg</span>
          </div>

          <div className="peak-grid">
            {peakEfforts.map((effort) => (
              <div key={effort.label} className="peak-card panel-subtle">
                <span className="peak-duration">{effort.label}</span>
                <strong className="peak-watts mono">
                  {effort.watts !== undefined ? `${effort.watts} W` : '—'}
                </strong>
                <span className="peak-wkg mono">
                  {effort.wPerKg !== undefined ? `${effort.wPerKg.toFixed(2)} W/kg` : 'Sin potencia'}
                </span>
              </div>
            ))}
          </div>

          {!hasPeakPower && (
            <p className="splits-no-power-note">
              No se registró potenciómetro suficiente para calcular picos de potencia en esta salida.
            </p>
          )}
        </>
      )}

      <div
        className={`splits-section-header ${settings.hasPowerMeter ? 'is-table-header' : ''}`}
      >
        <div className="splits-title-group">
          <Flag size={15} className="splits-icon-flag" aria-hidden="true" />
          <h2 className="splits-title">Parciales por tramo (5 km)</h2>
        </div>
        <span className="splits-count mono">{ride.splits.length} tramos</span>
      </div>

      {ride.splits.length === 0 ? (
        <div className="splits-empty">
          No hay suficientes datos de distancia para generar parciales cada 5 km.
        </div>
      ) : (
        <div className="splits-table-wrap">
          <table className="splits-table">
            <thead>
              <tr>
                <th>Km</th>
                <th>Tiempo</th>
                <th>Vel. media</th>
                <th>Desnivel+</th>
                {settings.hasPowerMeter && <th>Potencia</th>}
                <th>FC</th>
              </tr>
            </thead>
            <tbody>
              {ride.splits.map((split) => (
                <tr key={split.index}>
                  <td className="splits-col-label">{split.label}</td>
                  <td className="mono">{formatSplitDuration(split.durationSec)}</td>
                  <td className="mono">{split.avgSpeedKmh.toFixed(1)} km/h</td>
                  <td className="mono splits-col-ele">+{Math.round(split.elevationGainM)} m</td>
                  {settings.hasPowerMeter && (
                    <td className="mono splits-col-power">
                      {split.avgPowerW !== undefined ? `${Math.round(split.avgPowerW)} W` : '—'}
                    </td>
                  )}
                  <td className="mono splits-col-hr">
                    {split.avgHrBpm !== undefined ? `${Math.round(split.avgHrBpm)} ppm` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
