import { useEffect, useState } from 'react';
import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { AthleteSettings } from '../types/ride';
import './AthleteSettingsModal.css';

interface AthleteSettingsModalProps {
  open: boolean;
  settings: AthleteSettings;
  onClose: () => void;
  onSave: (next: AthleteSettings) => void;
}

const DEFAULT_SETTINGS: AthleteSettings = {
  ftpWatts: 250,
  maxHrBpm: 188,
  restingHrBpm: 52,
  weightKg: 70,
};

export function AthleteSettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: AthleteSettingsModalProps) {
  const [ftpWatts, setFtpWatts] = useState(String(settings.ftpWatts));
  const [maxHrBpm, setMaxHrBpm] = useState(String(settings.maxHrBpm));
  const [restingHrBpm, setRestingHrBpm] = useState(String(settings.restingHrBpm));
  const [weightKg, setWeightKg] = useState(String(settings.weightKg));
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setFtpWatts(String(settings.ftpWatts));
      setMaxHrBpm(String(settings.maxHrBpm));
      setRestingHrBpm(String(settings.restingHrBpm));
      setWeightKg(String(settings.weightKg));
      setError(null);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  const parsedFtp = Number(ftpWatts);
  const parsedMaxHr = Number(maxHrBpm);
  const parsedRestHr = Number(restingHrBpm);
  const parsedWeight = Number(weightKg);

  const validPreview =
    Number.isFinite(parsedFtp) &&
    parsedFtp > 0 &&
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0;

  const wPerKg = validPreview ? (parsedFtp / parsedWeight).toFixed(2) : '—';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!Number.isFinite(parsedFtp) || parsedFtp < 50 || parsedFtp > 650) {
      setError('El FTP debe estar entre 50 y 650 W.');
      return;
    }
    if (!Number.isFinite(parsedMaxHr) || parsedMaxHr < 110 || parsedMaxHr > 230) {
      setError('La FC máxima debe estar entre 110 y 230 ppm.');
      return;
    }
    if (!Number.isFinite(parsedRestHr) || parsedRestHr < 30 || parsedRestHr > 110) {
      setError('La FC en reposo debe estar entre 30 y 110 ppm.');
      return;
    }
    if (parsedMaxHr <= parsedRestHr + 20) {
      setError('La FC máxima debe superar a la FC en reposo por al menos 20 ppm.');
      return;
    }
    if (!Number.isFinite(parsedWeight) || parsedWeight < 35 || parsedWeight > 160) {
      setError('El peso debe estar entre 35 y 160 kg.');
      return;
    }

    onSave({
      ftpWatts: Math.round(parsedFtp),
      maxHrBpm: Math.round(parsedMaxHr),
      restingHrBpm: Math.round(parsedRestHr),
      weightKg: Math.round(parsedWeight * 10) / 10,
    });
    onClose();
  };

  const handleReset = () => {
    setFtpWatts(String(DEFAULT_SETTINGS.ftpWatts));
    setMaxHrBpm(String(DEFAULT_SETTINGS.maxHrBpm));
    setRestingHrBpm(String(DEFAULT_SETTINGS.restingHrBpm));
    setWeightKg(String(DEFAULT_SETTINGS.weightKg));
    setError(null);
  };

  return (
    <div
      className="settings-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="settings-modal panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div className="settings-modal-header">
          <div className="settings-modal-title-wrap">
            <span className="settings-modal-icon" aria-hidden="true">
              <SlidersHorizontal size={16} />
            </span>
            <div>
              <h2 id="settings-modal-title" className="settings-modal-title">
                Ajustes del ciclista
              </h2>
              <p className="settings-modal-sub">
                Recalcula zonas de potencia, IF, TSS y W/kg en todas tus salidas.
              </p>
            </div>
          </div>
          <button
            type="button"
            className="settings-close-btn"
            onClick={onClose}
            aria-label="Cerrar ajustes"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <div className="settings-grid">
            <label className="settings-field">
              <span className="settings-label">FTP (W)</span>
              <input
                type="number"
                min={50}
                max={650}
                step={1}
                value={ftpWatts}
                onChange={(e) => setFtpWatts(e.target.value)}
                className="settings-input tabular-nums"
              />
              <span className="settings-hint">Umbral funcional de potencia</span>
            </label>

            <label className="settings-field">
              <span className="settings-label">Peso (kg)</span>
              <input
                type="number"
                min={35}
                max={160}
                step={0.5}
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="settings-input tabular-nums"
              />
              <span className="settings-hint">Para cálculo de W/kg</span>
            </label>

            <label className="settings-field">
              <span className="settings-label">FC máxima (ppm)</span>
              <input
                type="number"
                min={110}
                max={230}
                step={1}
                value={maxHrBpm}
                onChange={(e) => setMaxHrBpm(e.target.value)}
                className="settings-input tabular-nums"
              />
              <span className="settings-hint">Zonas de frecuencia cardíaca</span>
            </label>

            <label className="settings-field">
              <span className="settings-label">FC reposo (ppm)</span>
              <input
                type="number"
                min={30}
                max={110}
                step={1}
                value={restingHrBpm}
                onChange={(e) => setRestingHrBpm(e.target.value)}
                className="settings-input tabular-nums"
              />
              <span className="settings-hint">Base para hrTSS sin potenciómetro</span>
            </label>
          </div>

          <div className="settings-preview panel-subtle">
            <div className="settings-preview-item">
              <span className="settings-preview-label">Relación peso/potencia</span>
              <strong className="settings-preview-val mono">{wPerKg} W/kg</strong>
            </div>
            <div className="settings-preview-item">
              <span className="settings-preview-label">Zona 2 (Resistencia)</span>
              <strong className="settings-preview-val mono">
                {validPreview
                  ? `${Math.round(parsedFtp * 0.56)}–${Math.round(parsedFtp * 0.75)} W`
                  : '—'}
              </strong>
            </div>
            <div className="settings-preview-item">
              <span className="settings-preview-label">Zona 4 (Umbral)</span>
              <strong className="settings-preview-val mono">
                {validPreview
                  ? `${Math.round(parsedFtp * 0.91)}–${Math.round(parsedFtp * 1.05)} W`
                  : '—'}
              </strong>
            </div>
          </div>

          {error && (
            <p className="settings-error" role="alert">
              {error}
            </p>
          )}

          <div className="settings-footer">
            <button type="button" className="btn" onClick={handleReset}>
              <RotateCcw size={14} aria-hidden="true" />
              <span>Restablecer</span>
            </button>
            <div className="settings-footer-right">
              <button type="button" className="btn" onClick={onClose}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary">
                Guardar cambios
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
