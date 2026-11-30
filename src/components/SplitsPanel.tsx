import { useMemo } from 'react';
import { formatDurationClock, formatEs } from '../lib/rideInsights';
import { getDeviceSplits } from '../lib/storage';
import { AthleteSettings, Ride } from '../types/ride';
import './SplitsPanel.css';

interface SplitsPanelProps {
  ride: Ride;
  settings: AthleteSettings;
}

export function SplitsPanel({ ride, settings }: SplitsPanelProps) {
  const deviceSplits = useMemo(() => getDeviceSplits(ride.splits), [ride.splits]);

  if (deviceSplits.length === 0) {
    return null;
  }

  return (
    <section className="splits-section rule-top" aria-label="Parciales del ciclocomputador">
      <div className="sec-head">
        <h2>Parciales del ciclocomputador</h2>
        <span className="sec-note tabular-nums">
          {deviceSplits.length} {deviceSplits.length === 1 ? 'parcial' : 'parciales'}
        </span>
      </div>

      <div className="splits-table-wrap">
        <table className="tbl tbl-splits">
          <thead>
            <tr>
              <th>Parcial</th>
              <th className="num">Distancia</th>
              <th className="num">Tiempo</th>
              <th className="num">km/h</th>
              <th className="num">Desn.+</th>
              {settings.hasPowerMeter && <th className="num">W</th>}
              <th className="num">FC</th>
            </tr>
          </thead>
          <tbody>
            {deviceSplits.map((split) => (
              <tr key={split.index}>
                <td className="splits-name">{split.label}</td>
                <td className="num">{formatEs(split.distanceM / 1000, 1)} km</td>
                <td className="num">{formatDurationClock(split.durationSec)}</td>
                <td className="num">{formatEs(split.avgSpeedKmh, 1)}</td>
                <td className="num">{formatEs(split.elevationGainM)} m</td>
                {settings.hasPowerMeter && (
                  <td className="num">
                    {split.avgPowerW !== undefined ? formatEs(split.avgPowerW) : '—'}
                  </td>
                )}
                <td className="num">
                  {split.avgHrBpm !== undefined ? formatEs(split.avgHrBpm) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
