import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Gauge,
  HeartPulse,
  RotateCcw,
  SlidersHorizontal,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import {
  computeHrBoundaryBpm,
  formatHrZoneRange,
  formatPowerZoneRange,
  getEffectiveHrZones,
  getEffectivePowerZones,
  getPresetHrZones,
  getPresetPowerZones,
} from '../lib/analytics';
import { DEFAULT_ATHLETE_SETTINGS } from '../lib/storage';
import {
  AthleteSettings,
  HrCustomBasis,
  HrZoneMethod,
  PowerZoneMethod,
  ZoneDefinition,
} from '../types/ride';
import './AthleteSettingsModal.css';

interface AthleteSettingsModalProps {
  open: boolean;
  settings: AthleteSettings;
  onClose: () => void;
  onSave: (next: AthleteSettings) => void;
}

type ModalTab = 'profile' | 'hr' | 'power';

interface HrMethodOption {
  id: HrZoneMethod;
  label: string;
  badge: string;
}

interface PowerMethodOption {
  id: PowerZoneMethod;
  label: string;
  badge: string;
}

const HR_METHOD_OPTIONS: HrMethodOption[] = [
  { id: 'karvonen', label: 'Karvonen (HRR)', badge: '5Z · Reserva FC' },
  { id: 'max_hr', label: '% FC Máx', badge: '5Z · Directo' },
  { id: 'friel_lthr', label: 'Joe Friel (LTHR)', badge: '7Z · Umbral' },
  { id: 'seiler_3', label: 'Polarizado (Seiler 3Z)', badge: '3Z · 80/20' },
  { id: 'custom', label: 'Manual', badge: 'Editable' },
];

const POWER_METHOD_OPTIONS: PowerMethodOption[] = [
  { id: 'coggan_6', label: 'Coggan (6Z)', badge: '6Z · % FTP' },
  { id: 'seiler_3', label: 'Polarizado (Seiler 3Z)', badge: '3Z · 80/20' },
  { id: 'custom', label: 'Manual', badge: 'Editable' },
];

const HR_CUSTOM_BASIS_OPTIONS: Array<{ id: HrCustomBasis; label: string }> = [
  { id: 'karvonen', label: 'HRR (Karvonen)' },
  { id: 'max_hr', label: '% FC Máx' },
  { id: 'friel_lthr', label: '% LTHR' },
];

function cloneZones(zones: ZoneDefinition[]): ZoneDefinition[] {
  return zones.map((z) => ({ ...z }));
}

function getBasisFromHrMethod(
  method: HrZoneMethod,
  existingBasis?: HrCustomBasis,
): HrCustomBasis {
  if (method === 'karvonen') return 'karvonen';
  if (method === 'friel_lthr') return 'friel_lthr';
  if (method === 'custom' && existingBasis) return existingBasis;
  return 'max_hr';
}

export function AthleteSettingsModal({
  open,
  settings,
  onClose,
  onSave,
}: AthleteSettingsModalProps) {
  const [activeTab, setActiveTab] = useState<ModalTab>('profile');

  // Profile & sensor state
  const [hasPowerMeter, setHasPowerMeter] = useState<boolean>(settings.hasPowerMeter);
  const [ftpWatts, setFtpWatts] = useState<string>(String(settings.ftpWatts));
  const [weightKg, setWeightKg] = useState<string>(String(settings.weightKg));
  const [maxHrBpm, setMaxHrBpm] = useState<string>(String(settings.maxHrBpm));
  const [restingHrBpm, setRestingHrBpm] = useState<string>(String(settings.restingHrBpm));
  const [lthrBpm, setLthrBpm] = useState<string>(
    String(settings.lthrBpm ?? Math.round(settings.maxHrBpm * 0.88)),
  );

  // Zone methods & editable zone tables
  const [hrZoneMethod, setHrZoneMethod] = useState<HrZoneMethod>(settings.hrZoneMethod);
  const [hrCustomBasis, setHrCustomBasis] = useState<HrCustomBasis>(
    getBasisFromHrMethod(settings.hrZoneMethod, settings.hrCustomBasis),
  );
  const [hrZones, setHrZones] = useState<ZoneDefinition[]>(() =>
    cloneZones(getEffectiveHrZones(settings)),
  );

  const [powerZoneMethod, setPowerZoneMethod] = useState<PowerZoneMethod>(
    settings.powerZoneMethod,
  );
  const [powerZones, setPowerZones] = useState<ZoneDefinition[]>(() =>
    cloneZones(getEffectivePowerZones(settings)),
  );

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab('profile');
      setHasPowerMeter(settings.hasPowerMeter);
      setFtpWatts(String(settings.ftpWatts));
      setWeightKg(String(settings.weightKg));
      setMaxHrBpm(String(settings.maxHrBpm));
      setRestingHrBpm(String(settings.restingHrBpm));
      setLthrBpm(String(settings.lthrBpm ?? Math.round(settings.maxHrBpm * 0.88)));
      setHrZoneMethod(settings.hrZoneMethod);
      setHrCustomBasis(getBasisFromHrMethod(settings.hrZoneMethod, settings.hrCustomBasis));
      setHrZones(cloneZones(getEffectiveHrZones(settings)));
      setPowerZoneMethod(settings.powerZoneMethod);
      setPowerZones(cloneZones(getEffectivePowerZones(settings)));
      setError(null);
    }
  }, [open, settings]);

  useEffect(() => {
    if (!hasPowerMeter && activeTab === 'power') {
      setActiveTab('profile');
    }
  }, [hasPowerMeter, activeTab]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  const parsedFtp = Number(ftpWatts);
  const parsedWeight = Number(weightKg);
  const parsedMaxHr = Number(maxHrBpm);
  const parsedRestHr = Number(restingHrBpm);
  const parsedLthr = Number(lthrBpm);

  const safeFtpPreview =
    Number.isFinite(parsedFtp) && parsedFtp >= 50 ? Math.round(parsedFtp) : settings.ftpWatts;
  const safeMaxHrPreview =
    Number.isFinite(parsedMaxHr) && parsedMaxHr >= 110
      ? Math.round(parsedMaxHr)
      : settings.maxHrBpm;
  const safeRestHrPreview =
    Number.isFinite(parsedRestHr) && parsedRestHr >= 30 && parsedRestHr < safeMaxHrPreview - 10
      ? Math.round(parsedRestHr)
      : settings.restingHrBpm;
  const safeLthrPreview =
    Number.isFinite(parsedLthr) && parsedLthr >= 90 && parsedLthr <= safeMaxHrPreview
      ? Math.round(parsedLthr)
      : Math.round(safeMaxHrPreview * 0.88);

  const previewSettings: AthleteSettings = useMemo(
    () => ({
      ftpWatts: safeFtpPreview,
      maxHrBpm: safeMaxHrPreview,
      restingHrBpm: safeRestHrPreview,
      weightKg:
        Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : settings.weightKg,
      hasPowerMeter,
      hrZoneMethod,
      hrCustomBasis,
      lthrBpm: safeLthrPreview,
      hrZones,
      powerZoneMethod,
      powerZones,
    }),
    [
      safeFtpPreview,
      safeMaxHrPreview,
      safeRestHrPreview,
      parsedWeight,
      settings.weightKg,
      hasPowerMeter,
      hrZoneMethod,
      hrCustomBasis,
      safeLthrPreview,
      hrZones,
      powerZoneMethod,
      powerZones,
    ],
  );

  if (!open) return null;

  const validWkg =
    hasPowerMeter &&
    Number.isFinite(parsedFtp) &&
    parsedFtp > 0 &&
    Number.isFinite(parsedWeight) &&
    parsedWeight > 0;
  const wPerKg = validWkg ? (parsedFtp / parsedWeight).toFixed(2) : '—';
  const hrrSpan =
    Number.isFinite(parsedMaxHr) &&
    Number.isFinite(parsedRestHr) &&
    parsedMaxHr > parsedRestHr
      ? Math.round(parsedMaxHr - parsedRestHr)
      : null;

  const handleSelectHrMethod = (method: HrZoneMethod) => {
    setError(null);
    if (method === 'custom') {
      setHrCustomBasis(getBasisFromHrMethod(hrZoneMethod, hrCustomBasis));
      setHrZoneMethod('custom');
      return;
    }
    setHrZoneMethod(method);
    setHrCustomBasis(getBasisFromHrMethod(method));
    setHrZones(cloneZones(getPresetHrZones(method)));
  };

  const handleSelectPowerMethod = (method: PowerZoneMethod) => {
    setError(null);
    if (method === 'custom') {
      setPowerZoneMethod('custom');
      return;
    }
    setPowerZoneMethod(method);
    setPowerZones(cloneZones(getPresetPowerZones(method)));
  };

  const updateHrZoneRow = (
    index: number,
    patch: Partial<Pick<ZoneDefinition, 'name' | 'minPct' | 'maxPct'>>,
  ) => {
    setError(null);
    if (hrZoneMethod !== 'custom') {
      setHrCustomBasis(getBasisFromHrMethod(hrZoneMethod, hrCustomBasis));
      setHrZoneMethod('custom');
    }
    setHrZones((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const updatePowerZoneRow = (
    index: number,
    patch: Partial<Pick<ZoneDefinition, 'name' | 'minPct' | 'maxPct'>>,
  ) => {
    setError(null);
    if (powerZoneMethod !== 'custom') {
      setPowerZoneMethod('custom');
    }
    setPowerZones((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row)),
    );
  };

  const handleEstimateLthr = () => {
    const baseMax =
      Number.isFinite(parsedMaxHr) && parsedMaxHr >= 110 && parsedMaxHr <= 230
        ? parsedMaxHr
        : settings.maxHrBpm;
    setLthrBpm(String(Math.round(baseMax * 0.88)));
    setError(null);
  };

  const handleReset = () => {
    const defaults: AthleteSettings = { ...DEFAULT_ATHLETE_SETTINGS };
    setHasPowerMeter(defaults.hasPowerMeter);
    setFtpWatts(String(defaults.ftpWatts));
    setWeightKg(String(defaults.weightKg));
    setMaxHrBpm(String(defaults.maxHrBpm));
    setRestingHrBpm(String(defaults.restingHrBpm));
    setLthrBpm(String(defaults.lthrBpm ?? Math.round(defaults.maxHrBpm * 0.88)));
    setHrZoneMethod(defaults.hrZoneMethod);
    setHrCustomBasis('karvonen');
    setHrZones(cloneZones(getPresetHrZones(defaults.hrZoneMethod)));
    setPowerZoneMethod(defaults.powerZoneMethod);
    setPowerZones(cloneZones(getPresetPowerZones(defaults.powerZoneMethod)));
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!Number.isFinite(parsedWeight) || parsedWeight < 35 || parsedWeight > 160) {
      setActiveTab('profile');
      setError('El peso debe estar entre 35 y 160 kg.');
      return;
    }

    if (hasPowerMeter && (!Number.isFinite(parsedFtp) || parsedFtp < 50 || parsedFtp > 650)) {
      setActiveTab('profile');
      setError('El FTP debe estar entre 50 y 650 W.');
      return;
    }

    if (!Number.isFinite(parsedMaxHr) || parsedMaxHr < 110 || parsedMaxHr > 230) {
      setActiveTab('profile');
      setError('La FC máxima debe estar entre 110 y 230 ppm.');
      return;
    }

    if (!Number.isFinite(parsedRestHr) || parsedRestHr < 30 || parsedRestHr > 110) {
      setActiveTab('profile');
      setError('La FC en reposo debe estar entre 30 y 110 ppm.');
      return;
    }

    if (parsedMaxHr <= parsedRestHr + 20) {
      setActiveTab('profile');
      setError('La FC máxima debe superar a la FC en reposo por al menos 20 ppm.');
      return;
    }

    if (
      !Number.isFinite(parsedLthr) ||
      parsedLthr < Math.max(90, parsedRestHr + 10) ||
      parsedLthr > parsedMaxHr
    ) {
      setActiveTab('profile');
      setError('El umbral LTHR debe estar entre la FC de reposo + 10 y la FC máxima.');
      return;
    }

    for (const z of hrZones) {
      if (!Number.isFinite(z.minPct) || !Number.isFinite(z.maxPct) || z.minPct < 0 || z.maxPct <= z.minPct) {
        setActiveTab('hr');
        setError(`Revisa los porcentajes de la zona ${z.zone} de FC (% máx debe ser mayor que % mín).`);
        return;
      }
      if (z.maxPct > 200) {
        setActiveTab('hr');
        setError(`El límite superior de la zona ${z.zone} de FC no debe superar 200%.`);
        return;
      }
    }

    if (hasPowerMeter) {
      for (const z of powerZones) {
        if (!Number.isFinite(z.minPct) || !Number.isFinite(z.maxPct) || z.minPct < 0 || z.maxPct <= z.minPct) {
          setActiveTab('power');
          setError(`Revisa los porcentajes de la zona ${z.zone} de potencia (% máx debe ser mayor que % mín).`);
          return;
        }
        if (z.maxPct > 300) {
          setActiveTab('power');
          setError(`El límite superior de la zona ${z.zone} de potencia no debe superar 300%.`);
          return;
        }
      }
    }

    const sanitizedHrZones = hrZones.map((z, idx) => ({
      ...z,
      name: z.name.trim() || `Zona ${idx + 1}`,
      minPct: Math.round(z.minPct),
      maxPct: Math.round(z.maxPct),
    }));

    const sanitizedPowerZones = powerZones.map((z, idx) => ({
      ...z,
      name: z.name.trim() || `Zona ${idx + 1}`,
      minPct: Math.round(z.minPct),
      maxPct: Math.round(z.maxPct),
    }));

    const finalFtp =
      hasPowerMeter && Number.isFinite(parsedFtp)
        ? Math.round(parsedFtp)
        : settings.ftpWatts;

    onSave({
      ftpWatts: finalFtp,
      maxHrBpm: Math.round(parsedMaxHr),
      restingHrBpm: Math.round(parsedRestHr),
      weightKg: Math.round(parsedWeight * 10) / 10,
      hasPowerMeter,
      hrZoneMethod,
      hrCustomBasis: hrZoneMethod === 'custom' ? hrCustomBasis : undefined,
      lthrBpm: Math.round(parsedLthr),
      hrZones: hrZoneMethod === 'custom' ? sanitizedHrZones : undefined,
      powerZoneMethod,
      powerZones: powerZoneMethod === 'custom' ? sanitizedPowerZones : undefined,
    });
    onClose();
  };

  const z2HrRange = hrZones[1]
    ? formatHrZoneRange(hrZones[1], 1, hrZones.length, previewSettings)
    : `${computeHrBoundaryBpm(60, previewSettings)}–${computeHrBoundaryBpm(70, previewSettings)} ppm`;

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
          <div className="settings-modal-header-top">
            <div className="settings-modal-title-wrap">
              <span className="settings-modal-icon" aria-hidden="true">
                <SlidersHorizontal size={17} />
              </span>
              <div>
                <h2 id="settings-modal-title" className="settings-modal-title">
                  Ajustes del ciclista
                </h2>
                <p className="settings-modal-sub">
                  Configura tus sensores, perfil fisiológico y modelos científicos de zonas.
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

          <div className="settings-summary-pills tabular-nums">
            <span className="settings-summary-pill">
              <span className="settings-pill-dot is-hr" aria-hidden="true" />
              <em>FC máx</em>
              <strong className="mono">
                {Number.isFinite(parsedMaxHr) && parsedMaxHr > 0 ? Math.round(parsedMaxHr) : '—'} ppm
              </strong>
            </span>
            <span className="settings-summary-pill">
              <span className="settings-pill-dot is-pine" aria-hidden="true" />
              <em>FC reposo</em>
              <strong className="mono">
                {Number.isFinite(parsedRestHr) && parsedRestHr > 0 ? Math.round(parsedRestHr) : '—'} ppm
              </strong>
            </span>
            <span className="settings-summary-pill">
              <span className="settings-pill-dot is-neutral" aria-hidden="true" />
              <em>Peso</em>
              <strong className="mono">
                {Number.isFinite(parsedWeight) && parsedWeight > 0 ? parsedWeight : '—'} kg
              </strong>
            </span>
            {hasPowerMeter && (
              <span className="settings-summary-pill is-power-pill">
                <span className="settings-pill-dot is-cobalt" aria-hidden="true" />
                <em>W/kg</em>
                <strong className="mono">{wPerKg} W/kg</strong>
              </span>
            )}
          </div>
        </div>

        <div className="settings-tabs-bar" role="tablist" aria-label="Secciones de ajustes">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'profile'}
            className={`settings-tab-btn ${activeTab === 'profile' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <UserCheck size={14} aria-hidden="true" />
            <span>Perfil y Sensores</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'hr'}
            className={`settings-tab-btn ${activeTab === 'hr' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('hr')}
          >
            <HeartPulse size={14} aria-hidden="true" />
            <span>Zonas de FC</span>
          </button>

          {hasPowerMeter && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'power'}
              className={`settings-tab-btn ${activeTab === 'power' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('power')}
            >
              <Zap size={14} aria-hidden="true" />
              <span>Zonas de Potencia</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="settings-form">
          <div className="settings-body">
            {activeTab === 'profile' && (
              <div className="settings-tab-panel" role="tabpanel">
                <div
                  className={`settings-sensor-card ${hasPowerMeter ? 'is-enabled' : 'is-disabled'}`}
                >
                  <div className="settings-sensor-info">
                    <div className="settings-sensor-title-row">
                      <span className="settings-sensor-icon" aria-hidden="true">
                        <Gauge size={16} />
                      </span>
                      <div>
                        <div className="settings-sensor-title">Tengo potenciómetro</div>
                        <p className="settings-sensor-desc">
                          Desactívalo si entrenas solo con pulso/velocidad para ocultar métricas y
                          paneles de potencia
                        </p>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hasPowerMeter}
                    aria-label="Tengo potenciómetro"
                    className={`settings-switch ${hasPowerMeter ? 'is-on' : ''}`}
                    onClick={() => {
                      setHasPowerMeter((prev) => !prev);
                      setError(null);
                    }}
                  >
                    <span className="settings-switch-thumb" />
                  </button>
                </div>

                <div className="settings-grid">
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
                    <span className="settings-hint">
                      {hasPowerMeter ? 'Base para W/kg y gasto calórico' : 'Base para gasto calórico'}
                    </span>
                  </label>

                  {hasPowerMeter && (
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
                      <span className="settings-hint">Umbral funcional de potencia (60 min)</span>
                    </label>
                  )}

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
                    <span className="settings-hint">Frecuencia cardíaca máxima medida</span>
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
                    <span className="settings-hint">Base para Karvonen (HRR) y hrTSS</span>
                  </label>

                  <label className="settings-field settings-field-lthr">
                    <div className="settings-label-row">
                      <span className="settings-label">LTHR — Umbral de pulso (ppm)</span>
                      <button
                        type="button"
                        className="settings-inline-action"
                        onClick={handleEstimateLthr}
                        title="Estimar al 88% de la FC máxima"
                      >
                        Estimar (88%)
                      </button>
                    </div>
                    <input
                      type="number"
                      min={90}
                      max={230}
                      step={1}
                      value={lthrBpm}
                      onChange={(e) => setLthrBpm(e.target.value)}
                      className="settings-input tabular-nums"
                    />
                    <span className="settings-hint">
                      Pulso sostenible en umbral anaeróbico (modelo Joe Friel)
                    </span>
                  </label>
                </div>

                <div className="settings-preview panel-subtle">
                  <div className="settings-preview-item">
                    <span className="settings-preview-label">Reserva cardíaca (HRR)</span>
                    <strong className="settings-preview-val mono">
                      {hrrSpan !== null ? `${hrrSpan} ppm` : '—'}
                    </strong>
                  </div>
                  <div className="settings-preview-item">
                    <span className="settings-preview-label">Zona 2 FC (Aeróbico)</span>
                    <strong className="settings-preview-val mono">{z2HrRange}</strong>
                  </div>
                  {hasPowerMeter ? (
                    <div className="settings-preview-item">
                      <span className="settings-preview-label">Zona 4 Potencia (Umbral)</span>
                      <strong className="settings-preview-val mono">
                        {validWkg
                          ? `${Math.round(parsedFtp * 0.91)}–${Math.round(parsedFtp * 1.05)} W`
                          : '—'}
                      </strong>
                    </div>
                  ) : (
                    <div className="settings-preview-item">
                      <span className="settings-preview-label">Umbral LTHR</span>
                      <strong className="settings-preview-val mono">{safeLthrPreview} ppm</strong>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'hr' && (
              <div className="settings-tab-panel" role="tabpanel">
                <div className="settings-method-section">
                  <div className="settings-method-header">
                    <span className="settings-method-label">Modelo de zonas cardíacas</span>
                    <span className="settings-method-meta mono">
                      FC máx {safeMaxHrPreview} · Reposo {safeRestHrPreview} · LTHR{' '}
                      {safeLthrPreview} ppm
                    </span>
                  </div>
                  <div className="settings-method-pills" role="radiogroup" aria-label="Modelo de zonas de FC">
                    {HR_METHOD_OPTIONS.map((opt) => {
                      const active = hrZoneMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`settings-method-pill ${active ? 'is-active' : ''}`}
                          onClick={() => handleSelectHrMethod(opt.id)}
                        >
                          <span className="settings-method-name">{opt.label}</span>
                          <span className="settings-method-badge">{opt.badge}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="settings-formula-banner panel-subtle">
                  <div className="settings-formula-text">
                    <Activity size={14} aria-hidden="true" />
                    <span>
                      {hrZoneMethod === 'karvonen' &&
                        `Karvonen (HRR): ${safeRestHrPreview} + (${safeMaxHrPreview - safeRestHrPreview}) × % reserva cardíaca.`}
                      {hrZoneMethod === 'max_hr' &&
                        `Porcentaje directo sobre tu FC máxima (${safeMaxHrPreview} ppm).`}
                      {hrZoneMethod === 'friel_lthr' &&
                        `Joe Friel (7 zonas): calculado sobre tu umbral LTHR (${safeLthrPreview} ppm).`}
                      {hrZoneMethod === 'seiler_3' &&
                        `Polarizado de Seiler (3 zonas): modelo 80/20 sobre FC máxima (${safeMaxHrPreview} ppm).`}
                      {hrZoneMethod === 'custom' &&
                        'Modo manual activo: ajusta nombres o porcentajes para personalizar tus zonas.'}
                    </span>
                  </div>

                  {hrZoneMethod === 'custom' && (
                    <div className="settings-basis-switch" aria-label="Base de porcentaje manual">
                      <span className="settings-basis-label">Base:</span>
                      {HR_CUSTOM_BASIS_OPTIONS.map((basis) => (
                        <button
                          key={basis.id}
                          type="button"
                          className={`settings-basis-btn ${hrCustomBasis === basis.id ? 'is-active' : ''}`}
                          onClick={() => setHrCustomBasis(basis.id)}
                        >
                          {basis.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="settings-zones-table-wrap">
                  <table className="settings-zones-table">
                    <thead>
                      <tr>
                        <th>Zona</th>
                        <th>Nombre</th>
                        <th className="is-num">% Mín</th>
                        <th className="is-num">% Máx</th>
                        <th className="is-num">Rango (ppm)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {hrZones.map((zone, idx) => (
                        <tr key={`${zone.zone}-${idx}`}>
                          <td>
                            <div className="settings-zone-badge-cell">
                              <span
                                className="settings-zone-swatch"
                                style={{ backgroundColor: zone.color }}
                                aria-hidden="true"
                              />
                              <span className="settings-zone-code mono">{zone.zone}</span>
                            </div>
                          </td>
                          <td>
                            <input
                              type="text"
                              value={zone.name}
                              aria-label={`Nombre zona ${zone.zone}`}
                              onChange={(e) =>
                                updateHrZoneRow(idx, { name: e.target.value })
                              }
                              className="settings-table-input is-name"
                            />
                          </td>
                          <td className="is-num">
                            <div className="settings-pct-input-wrap">
                              <input
                                type="number"
                                min={0}
                                max={199}
                                value={zone.minPct}
                                aria-label={`Porcentaje mínimo ${zone.zone}`}
                                onChange={(e) =>
                                  updateHrZoneRow(idx, {
                                    minPct: Number(e.target.value),
                                  })
                                }
                                className="settings-table-input is-pct mono tabular-nums"
                              />
                              <span className="settings-pct-unit">%</span>
                            </div>
                          </td>
                          <td className="is-num">
                            <div className="settings-pct-input-wrap">
                              <input
                                type="number"
                                min={1}
                                max={200}
                                value={zone.maxPct}
                                aria-label={`Porcentaje máximo ${zone.zone}`}
                                onChange={(e) =>
                                  updateHrZoneRow(idx, {
                                    maxPct: Number(e.target.value),
                                  })
                                }
                                className="settings-table-input is-pct mono tabular-nums"
                              />
                              <span className="settings-pct-unit">%</span>
                            </div>
                          </td>
                          <td className="is-num">
                            <span className="settings-zone-range-pill mono tabular-nums">
                              {formatHrZoneRange(zone, idx, hrZones.length, previewSettings)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === 'power' && hasPowerMeter && (
              <div className="settings-tab-panel" role="tabpanel">
                <div className="settings-method-section">
                  <div className="settings-method-header">
                    <span className="settings-method-label">Modelo de zonas de potencia</span>
                    <span className="settings-method-meta mono">
                      FTP {safeFtpPreview} W · {wPerKg} W/kg
                    </span>
                  </div>
                  <div
                    className="settings-method-pills"
                    role="radiogroup"
                    aria-label="Modelo de zonas de potencia"
                  >
                    {POWER_METHOD_OPTIONS.map((opt) => {
                      const active = powerZoneMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`settings-method-pill ${active ? 'is-active' : ''}`}
                          onClick={() => handleSelectPowerMethod(opt.id)}
                        >
                          <span className="settings-method-name">{opt.label}</span>
                          <span className="settings-method-badge">{opt.badge}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="settings-formula-banner panel-subtle">
                  <div className="settings-formula-text">
                    <Zap size={14} aria-hidden="true" />
                    <span>
                      {powerZoneMethod === 'coggan_6' &&
                        `Coggan clásico (6 zonas): rangos calculados como % sobre tu FTP (${safeFtpPreview} W).`}
                      {powerZoneMethod === 'seiler_3' &&
                        `Polarizado de Seiler (3 zonas): distribución 80/20 sobre tu FTP (${safeFtpPreview} W).`}
                      {powerZoneMethod === 'custom' &&
                        `Modo manual activo: porcentajes personalizados sobre FTP (${safeFtpPreview} W).`}
                    </span>
                  </div>
                </div>

                <div className="settings-zones-table-wrap">
                  <table className="settings-zones-table">
                    <thead>
                      <tr>
                        <th>Zona</th>
                        <th>Nombre</th>
                        <th className="is-num">% Mín</th>
                        <th className="is-num">% Máx</th>
                        <th className="is-num">Rango (W)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {powerZones.map((zone, idx) => (
                        <tr key={`${zone.zone}-${idx}`}>
                          <td>
                            <div className="settings-zone-badge-cell">
                              <span
                                className="settings-zone-swatch"
                                style={{ backgroundColor: zone.color }}
                                aria-hidden="true"
                              />
                              <span className="settings-zone-code mono">{zone.zone}</span>
                            </div>
                          </td>
                          <td>
                            <input
                              type="text"
                              value={zone.name}
                              aria-label={`Nombre zona ${zone.zone}`}
                              onChange={(e) =>
                                updatePowerZoneRow(idx, { name: e.target.value })
                              }
                              className="settings-table-input is-name"
                            />
                          </td>
                          <td className="is-num">
                            <div className="settings-pct-input-wrap">
                              <input
                                type="number"
                                min={0}
                                max={299}
                                value={zone.minPct}
                                aria-label={`Porcentaje mínimo ${zone.zone}`}
                                onChange={(e) =>
                                  updatePowerZoneRow(idx, {
                                    minPct: Number(e.target.value),
                                  })
                                }
                                className="settings-table-input is-pct mono tabular-nums"
                              />
                              <span className="settings-pct-unit">%</span>
                            </div>
                          </td>
                          <td className="is-num">
                            <div className="settings-pct-input-wrap">
                              <input
                                type="number"
                                min={1}
                                max={300}
                                value={zone.maxPct}
                                aria-label={`Porcentaje máximo ${zone.zone}`}
                                onChange={(e) =>
                                  updatePowerZoneRow(idx, {
                                    maxPct: Number(e.target.value),
                                  })
                                }
                                className="settings-table-input is-pct mono tabular-nums"
                              />
                              <span className="settings-pct-unit">%</span>
                            </div>
                          </td>
                          <td className="is-num">
                            <span className="settings-zone-range-pill is-power mono tabular-nums">
                              {formatPowerZoneRange(zone, idx, powerZones.length, safeFtpPreview)}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="settings-error-wrap">
              <p className="settings-error" role="alert">
                {error}
              </p>
            </div>
          )}

          <div className="settings-footer">
            <button
              type="button"
              className="btn settings-reset-btn"
              onClick={handleReset}
              aria-label="Restablecer valores por defecto"
              title="Restablecer valores por defecto"
            >
              <RotateCcw size={14} aria-hidden="true" />
              <span className="settings-reset-label">Restablecer</span>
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
