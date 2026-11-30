import { useMemo } from 'react';
import { HeartPulse } from 'lucide-react';
import {
  estimateVo2FromRide,
  saveVo2Params,
  Vo2Params,
  Vo2Status,
  Vo2Summary,
} from '../lib/vo2max';
import { AthleteSettings, Ride } from '../types/ride';
import './Vo2MaxPanel.css';

interface Vo2MaxPanelProps {
  ride: Ride;
  settings: AthleteSettings;
  params: Vo2Params;
  summary: Vo2Summary;
  onToggleTest: (rideId: string, value: boolean) => void;
  onParamsChange: (params: Vo2Params) => void;
}

const STATUS_LABELS: Record<Vo2Status, string> = {
  ok: 'Válido',
  sin_hr: 'Sin FC',
  sin_tramo_estable: 'Sin tramo estable',
  baja_intensidad: 'Baja intensidad',
  fuera_de_rango: 'Fuera de rango',
};

const PARAM_LIMITS = {
  bikeWeightKg: { min: 3, max: 30 },
  cdaM2: { min: 0.15, max: 0.7 },
  crr: { min: 0.001, max: 0.02 },
} as const;

function formatDateEs(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Fecha desconocida';
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
}

export function Vo2MaxPanel({
  ride,
  settings,
  params,
  summary,
  onToggleTest,
  onParamsChange,
}: Vo2MaxPanelProps) {
  const isTest = ride.vo2Test === true;

  // Solo se calcula el detalle de la salida seleccionada; el historial viene de `summary`.
  const result = useMemo(
    () => estimateVo2FromRide(ride, settings, params),
    [ride, settings, params],
  );

  // Cambia un parámetro de la bici, valida el rango y lo guarda en localStorage.
  function commitParam(key: keyof Vo2Params, raw: string, input: HTMLInputElement) {
    const value = Number(raw.replace(',', '.'));
    const limits = PARAM_LIMITS[key];
    if (!Number.isFinite(value) || value < limits.min || value > limits.max) {
      input.value = String(params[key]); // revierte si el valor no es válido
      return;
    }
    const next = { ...params, [key]: value };
    saveVo2Params(next);
    onParamsChange(next);
  }

  return (
    <section className="panel vo2-panel" aria-labelledby="vo2-panel-title">
      <header className="vo2-header">
        <div className="vo2-title">
          <HeartPulse size={16} aria-hidden="true" />
          <h3 id="vo2-panel-title">VO₂ máx. estimado (solo FC)</h3>
        </div>
        <button
          type="button"
          className={`btn vo2-toggle ${isTest ? 'is-active' : ''}`}
          aria-pressed={isTest}
          onClick={() => onToggleTest(ride.id, !isTest)}
        >
          {isTest ? 'Quitar marca de intento' : 'Marcar como intento de VO₂ máx.'}
        </button>
      </header>

      {isTest ? (
        result.status === 'ok' ? (
          <div className="vo2-result">
            <div className="vo2-value">
              <span className="vo2-number">{result.vo2max?.toFixed(1)}</span>
              <span className="vo2-unit">ml/kg/min</span>
            </div>
            <p className="vo2-caption">{result.message}</p>
          </div>
        ) : (
          <p className="vo2-notice" role="status">
            {result.message}
          </p>
        )
      ) : (
        <p className="vo2-hint">
          Esta salida no entra en la estimación. Marcala como intento si hiciste un esfuerzo de VO₂ máx.;
          las salidas suaves no bajan el valor porque no se cuentan.
        </p>
      )}

      {isTest && result.status === 'ok' && (
        <dl className="vo2-facts">
          <div>
            <dt>Potencia estimada</dt>
            <dd>{result.avgPowerW} W</dd>
          </div>
          <div>
            <dt>FC media</dt>
            <dd>{result.meanHrBpm} bpm</dd>
          </div>
          <div>
            <dt>% reserva FC</dt>
            <dd>{Math.round((result.pctFcr ?? 0) * 100)} %</dd>
          </div>
          <div>
            <dt>Tramo</dt>
            <dd>{Math.round((result.durationSec ?? 0) / 60)} min</dd>
          </div>
        </dl>
      )}

      <div className="vo2-history">
        <div className="vo2-history-head">
          <h4>Historial de intentos</h4>
          <span className="vo2-current">
            {summary.currentVo2max !== undefined
              ? <>Actual: <strong>{summary.currentVo2max.toFixed(1)}</strong> ml/kg/min</>
              : 'Sin estimación válida todavía'}
          </span>
        </div>
        {summary.entries.length === 0 ? (
          <p className="vo2-hint">Todavía no hay intentos marcados.</p>
        ) : (
          <ul className="vo2-list">
            {summary.entries.map((entry) => (
              <li key={entry.rideId} className={entry.rideId === ride.id ? 'is-current' : ''}>
                <span className="vo2-list-date">{formatDateEs(entry.dateIso)}</span>
                <span className="vo2-list-name">{entry.name}</span>
                <span className="vo2-list-value">
                  {entry.result.status === 'ok' && entry.result.vo2max !== undefined
                    ? `${entry.result.vo2max.toFixed(1)} ml/kg/min`
                    : STATUS_LABELS[entry.result.status]}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="vo2-note">
          El valor actual es la mediana de los últimos 3 intentos válidos. Es una aproximación sin
          potenciómetro; no sustituye a un test de laboratorio.
        </p>
      </div>

      <div className="vo2-params">
        <h4>Parámetros de la bici</h4>
        <div className="vo2-param-grid">
          <label>
            <span>Peso de la bici (kg)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.1"
              defaultValue={params.bikeWeightKg}
              key={`bike-${params.bikeWeightKg}`}
              onBlur={(e) => commitParam('bikeWeightKg', e.currentTarget.value, e.currentTarget)}
            />
          </label>
          <label>
            <span>CdA (m²)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.01"
              defaultValue={params.cdaM2}
              key={`cda-${params.cdaM2}`}
              onBlur={(e) => commitParam('cdaM2', e.currentTarget.value, e.currentTarget)}
            />
          </label>
          <label>
            <span>Rodadura (Crr)</span>
            <input
              type="number"
              inputMode="decimal"
              step="0.001"
              defaultValue={params.crr}
              key={`crr-${params.crr}`}
              onBlur={(e) => commitParam('crr', e.currentTarget.value, e.currentTarget)}
            />
          </label>
        </div>
        <p className="vo2-note">
          CdA típico: ~0,35–0,40 con manetas, ~0,30–0,33 en la parte baja del manillar. Crr típico de
          neumático de carretera: ~0,004.
        </p>
      </div>
    </section>
  );
}
