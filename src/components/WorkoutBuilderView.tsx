import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  FileCode2,
  Flame,
  Heart,
  Layers,
  Plus,
  Repeat,
  Save,
  Sparkles,
  Trash2,
  TrendingUp,
  Zap,
} from 'lucide-react';
import { getHrZoneMethodLabel } from '../lib/analytics';
import {
  WORKOUT_TEMPLATES,
  clampPctForMetric,
  computeStepDurationSec,
  computeWorkoutMetrics,
  convertWorkoutHrBasis,
  convertWorkoutMetric,
  createBlankWorkout,
  createQuickWorkoutStep,
  createWorkoutId,
  deleteWorkoutFromStorage,
  ensureHrWorkoutsSeeded,
  exportWorkoutToJson,
  exportWorkoutToZwo,
  flattenWorkoutSteps,
  formatAbsoluteRange,
  formatClockDuration,
  formatWorkoutDuration,
  getActiveHrBasis,
  getMaxPctForMetric,
  getMetricReferenceBadge,
  getPctUnitLabel,
  getSafeLthrBpm,
  getThresholdPctForMetric,
  getWorkoutZones,
  getZoneForPct,
  isRampBlockType,
  loadWorkoutsForSettings,
  saveWorkouts,
  upsertWorkout,
} from '../lib/workoutStorage';
import type { AthleteSettings } from '../types/ride';
import type {
  FlattenedWorkoutSegment,
  StructuredWorkout,
  WorkoutBlockType,
  WorkoutStep,
  WorkoutTargetMetric,
  WorkoutZoneDefinition,
} from '../types/workout';
import './WorkoutBuilderView.css';

interface WorkoutBuilderViewProps {
  settings: AthleteSettings;
}

const BLOCK_TYPE_LABELS: Record<WorkoutBlockType, string> = {
  warmup: 'Calentamiento',
  interval: 'Intervalo',
  recovery: 'Recuperación',
  ramp: 'Rampa',
  cooldown: 'Enfriamiento',
  repeats: 'Serie repetida',
};

const CHART_W = 880;
const CHART_H = 230;
const PAD_L = 44;
const PAD_R = 16;
const PAD_T = 22;
const PAD_B = 28;
const PLOT_W = CHART_W - PAD_L - PAD_R;
const PLOT_H = CHART_H - PAD_T - PAD_B;

function slugifyFileName(title: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'entrenamiento-etapa';
}

function triggerFileDownload(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

interface DurationInputsProps {
  durationSec: number;
  onChange: (nextSec: number) => void;
}

function DurationInputs({ durationSec, onChange }: DurationInputsProps) {
  const mins = Math.floor(durationSec / 60);
  const secs = durationSec % 60;

  const update = (nextMin: number, nextSec: number) => {
    const safeMin = Math.max(0, Math.min(360, Math.round(nextMin || 0)));
    const safeSec = Math.max(0, Math.min(59, Math.round(nextSec || 0)));
    const total = Math.max(10, safeMin * 60 + safeSec);
    onChange(total);
  };

  return (
    <div className="wb-duration-inputs">
      <label className="wb-mini-field">
        <input
          type="number"
          min={0}
          max={360}
          value={mins}
          aria-label="Minutos"
          onChange={(e) => update(Number(e.target.value), secs)}
        />
        <span>m</span>
      </label>
      <label className="wb-mini-field">
        <input
          type="number"
          min={0}
          max={59}
          step={5}
          value={secs}
          aria-label="Segundos"
          onChange={(e) => update(mins, Number(e.target.value))}
        />
        <span>s</span>
      </label>
    </div>
  );
}

interface ZoneQuickPickProps {
  zones: WorkoutZoneDefinition[];
  activeZoneId: string;
  pctUnitLabel: string;
  onSelectZone: (zone: WorkoutZoneDefinition) => void;
}

function ZoneQuickPick({
  zones,
  activeZoneId,
  pctUnitLabel,
  onSelectZone,
}: ZoneQuickPickProps) {
  return (
    <div className="wb-zone-pills" role="group" aria-label="Zonas rápidas">
      {zones.map((z) => {
        const isActive = z.id === activeZoneId;
        return (
          <button
            key={z.id}
            type="button"
            className={`wb-zone-pill ${isActive ? 'is-active' : ''}`}
            style={{
              borderColor: isActive ? z.color : undefined,
              backgroundColor: isActive ? z.color : undefined,
              color: isActive ? '#ffffff' : z.color,
            }}
            title={`${z.id} · ${z.name} · ${z.rangeLabel} (${z.defaultMinPct}–${z.defaultMaxPct} ${pctUnitLabel})`}
            onClick={() => onSelectZone(z)}
          >
            {z.id}
          </button>
        );
      })}
    </div>
  );
}

function pickInitialWorkout(
  workouts: StructuredWorkout[],
  settings: AthleteSettings,
): StructuredWorkout {
  const candidates = settings.hasPowerMeter
    ? workouts
    : workouts.filter((w) => w.targetMetric === 'hr');
  const first = candidates[0];
  if (first) {
    const cloned = structuredClone(first);
    return cloned.targetMetric === 'hr'
      ? convertWorkoutHrBasis(cloned, settings)
      : cloned;
  }
  return createBlankWorkout(settings.hasPowerMeter ? 'power' : 'hr', settings);
}

export function WorkoutBuilderView({ settings }: WorkoutBuilderViewProps) {
  const [savedWorkouts, setSavedWorkouts] = useState<StructuredWorkout[]>(() =>
    loadWorkoutsForSettings(settings),
  );
  const [draft, setDraft] = useState<StructuredWorkout>(() =>
    pickInitialWorkout(savedWorkouts, settings),
  );
  const [selectedStepId, setSelectedStepId] = useState<string | null>(
    () => draft.steps[0]?.id ?? null,
  );
  const [hoveredSegment, setHoveredSegment] = useState<{
    segment: FlattenedWorkoutSegment;
    xPct: number;
    yPct: number;
  } | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  const savedWorkoutsRef = useRef(savedWorkouts);
  savedWorkoutsRef.current = savedWorkouts;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  useEffect(() => {
    if (!justSaved) return;
    const timer = window.setTimeout(() => setJustSaved(false), 1800);
    return () => window.clearTimeout(timer);
  }, [justSaved]);

  // Keep workouts library and active draft synchronized when Options change
  useEffect(() => {
    let currentList = savedWorkoutsRef.current;
    if (!settings.hasPowerMeter) {
      const seeded = ensureHrWorkoutsSeeded(currentList, settings);
      if (seeded.changed) {
        currentList = seeded.workouts;
        saveWorkouts(currentList);
        setSavedWorkouts(currentList);
      }
    }

    const currentDraft = draftRef.current;
    const targetBasis = getActiveHrBasis(settings);

    if (!settings.hasPowerMeter && currentDraft.targetMetric === 'power') {
      const nextHr = pickInitialWorkout(currentList, settings);
      setDraft(nextHr);
      setSelectedStepId(nextHr.steps[0]?.id ?? null);
      setHoveredSegment(null);
      setIsDirty(false);
      setJustSaved(false);
      return;
    }

    if (
      currentDraft.targetMetric === 'hr' &&
      (currentDraft.hrBasis ?? 'max_hr') !== targetBasis
    ) {
      setDraft((prev) => convertWorkoutHrBasis(prev, settings));
    }
  }, [settings]);

  // Always render an HR-consistent workout even on the transition frame
  const renderDraft = useMemo(() => {
    if (!settings.hasPowerMeter && draft.targetMetric === 'power') {
      return pickInitialWorkout(savedWorkouts, settings);
    }
    if (
      draft.targetMetric === 'hr' &&
      (draft.hrBasis ?? 'max_hr') !== getActiveHrBasis(settings)
    ) {
      return convertWorkoutHrBasis(draft, settings);
    }
    return draft;
  }, [draft, savedWorkouts, settings]);

  const visibleSavedWorkouts = useMemo(
    () =>
      settings.hasPowerMeter
        ? savedWorkouts
        : savedWorkouts.filter((wk) => wk.targetMetric === 'hr'),
    [savedWorkouts, settings.hasPowerMeter],
  );

  const activeTemplateMetric: WorkoutTargetMetric = settings.hasPowerMeter
    ? renderDraft.targetMetric
    : 'hr';

  const metrics = useMemo(
    () => computeWorkoutMetrics(renderDraft, settings),
    [renderDraft, settings],
  );
  const segments = useMemo(
    () => flattenWorkoutSteps(renderDraft.steps, renderDraft.targetMetric, settings),
    [renderDraft.steps, renderDraft.targetMetric, settings],
  );
  const zones = useMemo(
    () => getWorkoutZones(renderDraft.targetMetric, settings),
    [renderDraft.targetMetric, settings],
  );

  const pctUnitLabel = getPctUnitLabel(renderDraft.targetMetric, settings);
  const hrPctUnitLabel = getPctUnitLabel('hr', settings);
  const maxPct = getMaxPctForMetric(renderDraft.targetMetric, settings);
  const metricRefLabel = getMetricReferenceBadge(renderDraft.targetMetric, settings);
  const isFrielHr =
    renderDraft.targetMetric === 'hr' && getActiveHrBasis(settings) === 'friel_lthr';

  const applyDraftUpdate = (updater: (prev: StructuredWorkout) => StructuredWorkout) => {
    setDraft((prev) => {
      const base =
        !settings.hasPowerMeter && prev.targetMetric === 'power'
          ? pickInitialWorkout(savedWorkoutsRef.current, settings)
          : prev.targetMetric === 'hr' &&
              (prev.hrBasis ?? 'max_hr') !== getActiveHrBasis(settings)
            ? convertWorkoutHrBasis(prev, settings)
            : prev;
      const next = updater(base);
      return {
        ...next,
        hrBasis: next.targetMetric === 'hr' ? getActiveHrBasis(settings) : undefined,
        updatedAtIso: new Date().toISOString(),
      };
    });
    setIsDirty(true);
    setJustSaved(false);
  };

  const handleSelectSavedWorkout = (workout: StructuredWorkout) => {
    const cloned = structuredClone(workout);
    const aligned =
      cloned.targetMetric === 'hr' ? convertWorkoutHrBasis(cloned, settings) : cloned;
    setDraft(aligned);
    setSelectedStepId(aligned.steps[0]?.id ?? null);
    setHoveredSegment(null);
    setIsDirty(false);
    setJustSaved(false);
  };

  const handleLoadTemplate = (templateKey: string) => {
    const preset = WORKOUT_TEMPLATES.find((t) => t.templateKey === templateKey);
    if (!preset) return;
    const created = preset.create(activeTemplateMetric, settings);
    const copy: StructuredWorkout = {
      ...created,
      id: createWorkoutId('wk'),
    };
    setDraft(copy);
    setSelectedStepId(copy.steps[0]?.id ?? null);
    setHoveredSegment(null);
    setIsDirty(true);
    setJustSaved(false);
  };

  const handleNewWorkout = () => {
    const blank = createBlankWorkout(activeTemplateMetric, settings);
    setDraft(blank);
    setSelectedStepId(blank.steps[0]?.id ?? null);
    setHoveredSegment(null);
    setIsDirty(true);
    setJustSaved(false);
  };

  const handleSaveWorkout = () => {
    const cleanTitle = renderDraft.title.trim() || 'Entrenamiento sin título';
    const toSave: StructuredWorkout = {
      ...renderDraft,
      title: cleanTitle,
      hrBasis:
        renderDraft.targetMetric === 'hr' ? getActiveHrBasis(settings) : undefined,
      updatedAtIso: new Date().toISOString(),
    };
    const nextList = upsertWorkout(toSave);
    setSavedWorkouts(nextList);
    setDraft(structuredClone(toSave));
    setIsDirty(false);
    setJustSaved(true);
  };

  const handleDeleteSaved = (id: string) => {
    const nextList = deleteWorkoutFromStorage(id);
    setSavedWorkouts(nextList);
    const nextVisible = settings.hasPowerMeter
      ? nextList
      : nextList.filter((w) => w.targetMetric === 'hr');
    if (renderDraft.id === id) {
      if (nextVisible[0]) {
        handleSelectSavedWorkout(nextVisible[0]);
      } else {
        handleNewWorkout();
      }
    }
  };

  const handleSwitchMetric = (metric: WorkoutTargetMetric) => {
    if (metric === 'power' && !settings.hasPowerMeter) return;
    if (renderDraft.targetMetric === metric) return;
    applyDraftUpdate((prev) => convertWorkoutMetric(prev, metric, settings));
  };

  const handleAddStep = (type: WorkoutBlockType) => {
    const newStep = createQuickWorkoutStep(type, renderDraft.targetMetric, settings);
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: [...prev.steps, newStep],
    }));
    setSelectedStepId(newStep.id);
  };

  const handleUpdateStep = (stepId: string, patch: Partial<WorkoutStep>) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    }));
  };

  const handleMoveStep = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= renderDraft.steps.length) return;
    applyDraftUpdate((prev) => {
      const copy = [...prev.steps];
      const [item] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, item);
      return { ...prev, steps: copy };
    });
  };

  const handleDuplicateStep = (index: number) => {
    const orig = renderDraft.steps[index];
    if (!orig) return;
    const dup: WorkoutStep = {
      ...structuredClone(orig),
      id: createWorkoutId('st'),
      repeatSteps: orig.repeatSteps?.map((sub) => ({
        ...sub,
        id: createWorkoutId('sub'),
      })),
    };
    applyDraftUpdate((prev) => {
      const copy = [...prev.steps];
      copy.splice(index + 1, 0, dup);
      return { ...prev, steps: copy };
    });
    setSelectedStepId(dup.id);
  };

  const handleDeleteStep = (stepId: string) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: prev.steps.filter((s) => s.id !== stepId),
    }));
    if (selectedStepId === stepId) {
      setSelectedStepId(null);
    }
  };

  const handleUpdateSubStep = (
    parentId: string,
    subId: string,
    patch: Partial<WorkoutStep>,
  ) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => {
        if (s.id !== parentId) return s;
        return {
          ...s,
          repeatSteps: (s.repeatSteps ?? []).map((sub) =>
            sub.id === subId ? { ...sub, ...patch } : sub,
          ),
        };
      }),
    }));
  };

  const handleAddSubStep = (parentId: string) => {
    const templateStep = createQuickWorkoutStep(
      'interval',
      renderDraft.targetMetric,
      settings,
    );
    const newSub: WorkoutStep = {
      id: createWorkoutId('sub'),
      type: 'interval',
      label: 'Bloque',
      durationSec: 120,
      targetMinPct: templateStep.targetMinPct,
      targetMaxPct: templateStep.targetMaxPct,
      cadenceRpm: 90,
    };
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: prev.steps.map((s) =>
        s.id === parentId
          ? { ...s, repeatSteps: [...(s.repeatSteps ?? []), newSub] }
          : s,
      ),
    }));
  };

  const handleDeleteSubStep = (parentId: string, subId: string) => {
    applyDraftUpdate((prev) => ({
      ...prev,
      steps: prev.steps.map((s) => {
        if (s.id !== parentId) return s;
        const remaining = (s.repeatSteps ?? []).filter((sub) => sub.id !== subId);
        return { ...s, repeatSteps: remaining };
      }),
    }));
  };

  const handleExportZwo = () => {
    const xml = exportWorkoutToZwo(renderDraft, settings);
    triggerFileDownload(
      xml,
      `${slugifyFileName(renderDraft.title)}.zwo`,
      'application/xml;charset=utf-8',
    );
  };

  const handleExportJson = () => {
    const json = exportWorkoutToJson(renderDraft);
    triggerFileDownload(
      json,
      `${slugifyFileName(renderDraft.title)}.json`,
      'application/json;charset=utf-8',
    );
  };

  // Timeline chart geometry
  const chartData = useMemo(() => {
    const totalSec = Math.max(1, metrics.totalDurationSec);
    const thresholdPct = getThresholdPctForMetric(renderDraft.targetMetric, settings);
    const maxSegPct = segments.reduce(
      (max, seg) => Math.max(max, seg.startPct, seg.endPct),
      renderDraft.targetMetric === 'power' ? 110 : isFrielHr ? 106 : 95,
    );
    const yMax =
      renderDraft.targetMetric === 'power'
        ? Math.max(125, Math.ceil((maxSegPct + 12) / 20) * 20)
        : isFrielHr
          ? Math.max(115, Math.min(125, Math.ceil((maxSegPct + 8) / 10) * 10))
          : Math.max(105, Math.ceil((maxSegPct + 6) / 10) * 10);
    const yMin = isFrielHr ? 50 : 30;
    const ySpan = yMax - yMin;

    const xOfSec = (sec: number) => PAD_L + (sec / totalSec) * PLOT_W;
    const yOfPct = (pct: number) => {
      const clamped = Math.max(yMin, Math.min(yMax, pct));
      return PAD_T + PLOT_H - ((clamped - yMin) / ySpan) * PLOT_H;
    };
    const baselineY = PAD_T + PLOT_H;

    // Group repeat brackets for visual clarity
    const repeatBrackets: Array<{
      stepId: string;
      xStart: number;
      xEnd: number;
      repeatsCount: number;
    }> = [];
    let cursor = 0;
    for (const step of renderDraft.steps) {
      const stepDur = computeStepDurationSec(step);
      if (step.type === 'repeats' && stepDur > 0) {
        repeatBrackets.push({
          stepId: step.id,
          xStart: xOfSec(cursor),
          xEnd: xOfSec(cursor + stepDur),
          repeatsCount: Math.max(1, Math.round(step.repeatsCount ?? 1)),
        });
      }
      cursor += stepDur;
    }

    const rawTicks =
      renderDraft.targetMetric === 'power'
        ? [50, 75, 100, 125, 150, 175, 200]
        : isFrielHr
          ? [60, 75, 90, 100, 110, 120]
          : [50, 65, 80, 95];
    const yTicks = rawTicks.filter((v) => v >= yMin && v <= yMax);

    const xTicks: number[] = [];
    const stepMinutes = totalSec <= 1800 ? 5 : totalSec <= 5400 ? 15 : 30;
    const stepSec = stepMinutes * 60;
    for (let t = 0; t <= totalSec; t += stepSec) {
      xTicks.push(t);
    }
    if (xTicks[xTicks.length - 1] < totalSec - 120) {
      xTicks.push(totalSec);
    }

    return {
      totalSec,
      yMin,
      yMax,
      thresholdPct,
      xOfSec,
      yOfPct,
      baselineY,
      repeatBrackets,
      yTicks,
      xTicks,
    };
  }, [
    isFrielHr,
    metrics.totalDurationSec,
    renderDraft.steps,
    renderDraft.targetMetric,
    segments,
    settings,
  ]);

  const chartSubtitle =
    renderDraft.targetMetric === 'power'
      ? 'Haz clic en un bloque para editarlo o pasa el cursor para ver vatios exactos (% FTP).'
      : `Haz clic en un bloque para editarlo o pasa el cursor para ver pulsaciones exactas (${pctUnitLabel} · ${getHrZoneMethodLabel(settings.hrZoneMethod)}).`;

  return (
    <div className="wb-shell">
      {/* Left library & templates rail */}
      <aside className="wb-library panel" aria-label="Biblioteca y plantillas">
        <div className="wb-library-head">
          <div>
            <h2 className="wb-section-title">Entrenamientos</h2>
            <p className="wb-section-sub">Biblioteca local y plantillas</p>
          </div>
          <button
            type="button"
            className="btn btn-primary wb-new-btn"
            onClick={handleNewWorkout}
          >
            <Plus size={14} aria-hidden="true" />
            <span>Nuevo entrenamiento</span>
          </button>
        </div>

        <div className="wb-library-block">
          <div className="wb-library-label">
            <Sparkles size={12} aria-hidden="true" />
            <span>Plantillas listas (1 clic)</span>
          </div>
          <div className="wb-template-list">
            {WORKOUT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.templateKey}
                type="button"
                className="wb-template-btn"
                onClick={() => handleLoadTemplate(tpl.templateKey)}
              >
                <span className="wb-template-title">
                  {tpl.getTitle(activeTemplateMetric, settings)}
                </span>
                <span className="wb-template-sub">
                  {tpl.getSubtitle(activeTemplateMetric, settings)}
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="wb-library-block wb-saved-block">
          <div className="wb-library-label">
            <Layers size={12} aria-hidden="true" />
            <span>Guardados ({visibleSavedWorkouts.length})</span>
          </div>
          {visibleSavedWorkouts.length === 0 ? (
            <p className="wb-empty-note">
              No hay entrenamientos guardados. Carga una plantilla o crea uno nuevo.
            </p>
          ) : (
            <ul className="wb-saved-list">
              {visibleSavedWorkouts.map((wk) => {
                const wkSummary = computeWorkoutMetrics(wk, settings);
                const isSelected = wk.id === renderDraft.id;
                return (
                  <li key={wk.id} className={`wb-saved-item ${isSelected ? 'is-selected' : ''}`}>
                    <button
                      type="button"
                      className="wb-saved-select"
                      onClick={() => handleSelectSavedWorkout(wk)}
                    >
                      <span className="wb-saved-title">{wk.title}</span>
                      <span className="wb-saved-meta tabular-nums">
                        <span>{formatWorkoutDuration(wkSummary.totalDurationSec)}</span>
                        <span>·</span>
                        <span>
                          {wkSummary.estimatedTss} {wk.targetMetric === 'power' ? 'TSS' : 'hrTSS'}
                        </span>
                        <span className="wb-metric-tag">
                          {wk.targetMetric === 'power' ? 'W' : 'FC'}
                        </span>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="wb-icon-danger"
                      title={`Eliminar "${wk.title}"`}
                      aria-label={`Eliminar "${wk.title}"`}
                      onClick={() => handleDeleteSaved(wk.id)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* Main builder stage */}
      <div className="wb-workspace">
        {/* Top workout metadata, target mode & action bar */}
        <section className="wb-header-card panel" aria-label="Configuración del entrenamiento">
          <div className="wb-header-top">
            <div className="wb-title-inputs">
              <input
                type="text"
                className="wb-title-input"
                value={renderDraft.title}
                placeholder="Título del entrenamiento"
                aria-label="Título del entrenamiento"
                onChange={(e) =>
                  applyDraftUpdate((prev) => ({ ...prev, title: e.target.value }))
                }
              />
              <input
                type="text"
                className="wb-desc-input"
                value={renderDraft.description}
                placeholder="Descripción u objetivo fisiológico de la sesión..."
                aria-label="Descripción del entrenamiento"
                onChange={(e) =>
                  applyDraftUpdate((prev) => ({ ...prev, description: e.target.value }))
                }
              />
            </div>

            <div className="wb-actions-group">
              <div className="wb-mode-wrap">
                {settings.hasPowerMeter ? (
                  <>
                    <div className="wb-mode-switch" role="group" aria-label="Métrica objetivo">
                      <button
                        type="button"
                        className={`wb-mode-btn ${renderDraft.targetMetric === 'power' ? 'is-active' : ''}`}
                        onClick={() => handleSwitchMetric('power')}
                      >
                        <Zap size={13} aria-hidden="true" />
                        <span>Potencia (% FTP)</span>
                      </button>
                      <button
                        type="button"
                        className={`wb-mode-btn ${renderDraft.targetMetric === 'hr' ? 'is-active' : ''}`}
                        onClick={() => handleSwitchMetric('hr')}
                      >
                        <Heart size={13} aria-hidden="true" />
                        <span>Frecuencia cardíaca ({hrPctUnitLabel})</span>
                      </button>
                    </div>
                    <span className="wb-ref-badge tabular-nums">{metricRefLabel}</span>
                  </>
                ) : (
                  <div
                    className="wb-mode-indicator tabular-nums"
                    aria-label="Modo frecuencia cardíaca activo"
                  >
                    <Heart size={13} aria-hidden="true" />
                    <span>Frecuencia cardíaca</span>
                    <span className="wb-mode-indicator-sep">·</span>
                    <span className="wb-mode-indicator-meta">{metricRefLabel}</span>
                  </div>
                )}
              </div>

              <div className="wb-export-btns">
                <button
                  type="button"
                  className={`btn ${isDirty ? 'btn-primary' : ''}`}
                  onClick={handleSaveWorkout}
                >
                  {justSaved ? (
                    <Check size={14} aria-hidden="true" />
                  ) : (
                    <Save size={14} aria-hidden="true" />
                  )}
                  <span>{justSaved ? 'Guardado' : isDirty ? 'Guardar cambios' : 'Guardar'}</span>
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleExportZwo}
                  title="Descargar archivo .zwo compatible con Zwift y TrainingPeaks"
                >
                  <FileCode2 size={14} aria-hidden="true" />
                  <span>Exportar .zwo</span>
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={handleExportJson}
                  title="Descargar estructura en JSON"
                >
                  <Download size={14} aria-hidden="true" />
                  <span>Exportar .json</span>
                </button>
              </div>
            </div>
          </div>

          {/* Live summary strip */}
          <div className="wb-summary-strip tabular-nums">
            <div className="wb-kpi">
              <span className="wb-kpi-label">Duración total</span>
              <strong className="wb-kpi-value mono">
                {formatClockDuration(metrics.totalDurationSec)}
              </strong>
            </div>

            <div className="wb-kpi">
              <span className="wb-kpi-label">
                {renderDraft.targetMetric === 'power' ? 'TSS estimado' : 'hrTSS estimado'}
              </span>
              <strong className="wb-kpi-value mono is-accent">
                <Flame size={14} aria-hidden="true" />
                {metrics.estimatedTss}
              </strong>
            </div>

            <div className="wb-kpi">
              <span className="wb-kpi-label">IF estimado</span>
              <strong className="wb-kpi-value mono">
                <TrendingUp size={14} aria-hidden="true" />
                {metrics.estimatedIf.toFixed(2)}
              </strong>
            </div>

            <div className="wb-kpi">
              <span className="wb-kpi-label">Intensidad media</span>
              <strong className="wb-kpi-value mono">
                {metrics.avgTargetPct}%
                <span className="wb-kpi-sub">
                  {formatAbsoluteRange(
                    metrics.avgTargetPct,
                    metrics.avgTargetPct,
                    renderDraft.targetMetric,
                    settings,
                  )}
                </span>
              </strong>
            </div>

            <div className="wb-zone-summary">
              <div className="wb-zone-summary-head">
                <span>Distribución por zonas</span>
                <div className="wb-zone-mini-legend">
                  {metrics.zones
                    .filter((z) => z.seconds > 0)
                    .map((z) => (
                      <span
                        key={z.id}
                        className="wb-zone-mini-item"
                        title={`${z.id} · ${z.name} (${z.rangeLabel})`}
                      >
                        <i style={{ backgroundColor: z.color }} />
                        <span>
                          {z.id} {Math.round(z.pct)}%
                        </span>
                      </span>
                    ))}
                </div>
              </div>
              <div className="wb-zone-bar" aria-label="Barra de tiempo por zonas">
                {metrics.zones
                  .filter((z) => z.seconds > 0)
                  .map((z) => (
                    <div
                      key={z.id}
                      className="wb-zone-bar-slice"
                      style={{
                        width: `${Math.max(2, z.pct)}%`,
                        backgroundColor: z.color,
                      }}
                      title={`${z.id} ${z.name} (${z.rangeLabel}): ${formatWorkoutDuration(z.seconds)} (${z.pct}%)`}
                    />
                  ))}
              </div>
            </div>
          </div>
        </section>

        {/* Visual proportional block timeline chart */}
        <section className="wb-timeline-card panel" aria-label="Perfil gráfico del entrenamiento">
          <div className="wb-card-head">
            <div>
              <h3 className="wb-card-title">Perfil de bloques proporcional</h3>
              <p className="wb-card-sub">{chartSubtitle}</p>
            </div>
          </div>

          <div className="wb-zones-strip tabular-nums" aria-label="Zonas activas">
            {zones.map((z) => (
              <span
                key={z.id}
                className="wb-zone-chip"
                title={`${z.id} · ${z.name} · ${z.rangeLabel} (${z.minPct}–${z.maxPct} ${pctUnitLabel})`}
              >
                <i style={{ backgroundColor: z.color }} />
                <span className="wb-zone-chip-id">{z.id}</span>
                <span className="wb-zone-chip-range">{z.rangeLabel}</span>
              </span>
            ))}
          </div>

          <div
            className="wb-chart-wrap"
            onMouseLeave={() => setHoveredSegment(null)}
          >
            {segments.length === 0 ? (
              <div className="wb-chart-empty">
                <Activity size={20} aria-hidden="true" />
                <span>Añade bloques abajo para construir el perfil del entrenamiento.</span>
              </div>
            ) : (
              <svg
                className="wb-chart-svg"
                viewBox={`0 0 ${CHART_W} ${CHART_H}`}
                role="img"
                aria-label="Gráfico proporcional de intensidad y duración del entrenamiento"
              >
                {/* Horizontal grid & Y labels */}
                {chartData.yTicks.map((tick) => {
                  const y = chartData.yOfPct(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={PAD_L}
                        x2={CHART_W - PAD_R}
                        y1={y}
                        y2={y}
                        stroke="#E3E6DE"
                        strokeWidth={1}
                      />
                      <text
                        x={PAD_L - 8}
                        y={y + 3.5}
                        textAnchor="end"
                        className="wb-axis-text"
                      >
                        {tick}%
                      </text>
                    </g>
                  );
                })}

                {/* Threshold dashed reference line */}
                {chartData.thresholdPct >= chartData.yMin &&
                  chartData.thresholdPct <= chartData.yMax && (
                    <g>
                      <line
                        x1={PAD_L}
                        x2={CHART_W - PAD_R}
                        y1={chartData.yOfPct(chartData.thresholdPct)}
                        y2={chartData.yOfPct(chartData.thresholdPct)}
                        stroke="#C97A16"
                        strokeWidth={1.3}
                        strokeDasharray="4 4"
                      />
                      <text
                        x={CHART_W - PAD_R - 4}
                        y={chartData.yOfPct(chartData.thresholdPct) - 4}
                        textAnchor="end"
                        className="wb-threshold-label"
                      >
                        {renderDraft.targetMetric === 'power'
                          ? `FTP 100% · ${settings.ftpWatts} W`
                          : isFrielHr
                            ? `LTHR 100% · ${getSafeLthrBpm(settings)} ppm`
                            : `Umbral ${chartData.thresholdPct}% · ${getSafeLthrBpm(settings)} ppm`}
                      </text>
                    </g>
                  )}

                {/* Repeat group brackets above bars */}
                {chartData.repeatBrackets.map((br) => {
                  const width = br.xEnd - br.xStart;
                  if (width < 18) return null;
                  const midX = (br.xStart + br.xEnd) / 2;
                  return (
                    <g key={br.stepId} className="wb-repeat-bracket">
                      <path
                        d={`M${br.xStart + 2},15 L${br.xStart + 2},10 L${br.xEnd - 2},10 L${br.xEnd - 2},15`}
                        fill="none"
                        stroke="#1B5E9E"
                        strokeWidth={1.25}
                      />
                      <rect
                        x={midX - 18}
                        y={2}
                        width={36}
                        height={14}
                        rx={7}
                        fill="#EFF2EC"
                        stroke="#CDD3C7"
                        strokeWidth={0.8}
                      />
                      <text
                        x={midX}
                        y={11.5}
                        textAnchor="middle"
                        className="wb-repeat-badge-text"
                      >
                        {br.repeatsCount}×
                      </text>
                    </g>
                  );
                })}

                {/* Proportional block polygons */}
                {segments.map((seg) => {
                  const x1 = chartData.xOfSec(seg.startSec);
                  const x2 = chartData.xOfSec(seg.endSec);
                  const w = Math.max(2.5, x2 - x1);
                  const gap = w > 5 ? 1.2 : 0.4;
                  const rx1 = x1 + gap / 2;
                  const rx2 = Math.max(rx1 + 1.5, x2 - gap / 2);
                  const yStart = chartData.yOfPct(seg.startPct);
                  const yEnd = chartData.yOfPct(seg.endPct);
                  const base = chartData.baselineY;
                  const isSelected = seg.stepId === selectedStepId;
                  const isHovered = hoveredSegment?.segment.key === seg.key;

                  const points = `${rx1.toFixed(1)},${base} ${rx1.toFixed(1)},${yStart.toFixed(
                    1,
                  )} ${rx2.toFixed(1)},${yEnd.toFixed(1)} ${rx2.toFixed(1)},${base}`;

                  const xCenterPct = (((rx1 + rx2) / 2) / CHART_W) * 100;
                  const yTopPct = (Math.min(yStart, yEnd) / CHART_H) * 100;

                  return (
                    <g
                      key={seg.key}
                      className="wb-chart-seg"
                      onClick={() => setSelectedStepId(seg.stepId)}
                      onMouseEnter={() =>
                        setHoveredSegment({
                          segment: seg,
                          xPct: xCenterPct,
                          yPct: yTopPct,
                        })
                      }
                    >
                      <polygon
                        points={points}
                        fill={seg.zone.color}
                        fillOpacity={isHovered ? 0.96 : isSelected ? 0.9 : 0.78}
                        stroke={isSelected || isHovered ? '#14191F' : '#FFFFFF'}
                        strokeWidth={isSelected ? 1.6 : isHovered ? 1.3 : 0.7}
                      />
                    </g>
                  );
                })}

                {/* X-axis baseline & time ticks */}
                <line
                  x1={PAD_L}
                  x2={CHART_W - PAD_R}
                  y1={chartData.baselineY}
                  y2={chartData.baselineY}
                  stroke="#CDD3C7"
                  strokeWidth={1}
                />
                {chartData.xTicks.map((t) => {
                  const x = chartData.xOfSec(t);
                  return (
                    <g key={t}>
                      <line
                        x1={x}
                        x2={x}
                        y1={chartData.baselineY}
                        y2={chartData.baselineY + 4}
                        stroke="#CDD3C7"
                        strokeWidth={1}
                      />
                      <text
                        x={x}
                        y={CHART_H - 8}
                        textAnchor={t === 0 ? 'start' : t >= chartData.totalSec - 60 ? 'end' : 'middle'}
                        className="wb-axis-text"
                      >
                        {Math.round(t / 60)}m
                      </text>
                    </g>
                  );
                })}
              </svg>
            )}

            {/* Crisp hover tooltip */}
            {hoveredSegment && (
              <div
                className="wb-chart-tooltip"
                style={{
                  left: `${Math.min(82, Math.max(18, hoveredSegment.xPct))}%`,
                  top: `${Math.max(8, hoveredSegment.yPct - 4)}%`,
                }}
              >
                <div className="wb-tt-head">
                  <span
                    className="wb-tt-zone"
                    style={{ backgroundColor: hoveredSegment.segment.zone.color }}
                  >
                    {hoveredSegment.segment.zone.id}
                  </span>
                  <strong>{hoveredSegment.segment.label}</strong>
                </div>
                <div className="wb-tt-meta tabular-nums">
                  <span>{formatWorkoutDuration(hoveredSegment.segment.durationSec)}</span>
                  <span>·</span>
                  <span>
                    {hoveredSegment.segment.startPct === hoveredSegment.segment.endPct
                      ? `${hoveredSegment.segment.startPct} ${pctUnitLabel}`
                      : `${hoveredSegment.segment.startPct}→${hoveredSegment.segment.endPct} ${pctUnitLabel}`}
                  </span>
                  <span>·</span>
                  <strong>
                    {formatAbsoluteRange(
                      hoveredSegment.segment.startPct,
                      hoveredSegment.segment.endPct,
                      renderDraft.targetMetric,
                      settings,
                    )}
                  </strong>
                </div>
                {(hoveredSegment.segment.repeatIndex || hoveredSegment.segment.cadenceRpm) && (
                  <div className="wb-tt-sub tabular-nums">
                    {hoveredSegment.segment.repeatIndex && (
                      <span>
                        Repetición {hoveredSegment.segment.repeatIndex}/
                        {hoveredSegment.segment.totalRepeats}
                      </span>
                    )}
                    {hoveredSegment.segment.cadenceRpm && (
                      <span>{hoveredSegment.segment.cadenceRpm} rpm</span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Block palette & step editor */}
        <section className="wb-editor-card panel" aria-label="Editor de bloques">
          <div className="wb-palette-bar">
            <span className="wb-palette-label">Añadir bloque:</span>
            <div className="wb-palette-btns">
              <button
                type="button"
                className="btn wb-add-btn"
                onClick={() => handleAddStep('warmup')}
              >
                + Calentamiento
              </button>
              <button
                type="button"
                className="btn wb-add-btn"
                onClick={() => handleAddStep('interval')}
              >
                + Intervalo
              </button>
              <button
                type="button"
                className="btn wb-add-btn"
                onClick={() => handleAddStep('recovery')}
              >
                + Recuperación
              </button>
              <button
                type="button"
                className="btn wb-add-btn"
                onClick={() => handleAddStep('ramp')}
              >
                + Rampa
              </button>
              <button
                type="button"
                className="btn wb-add-btn is-repeat"
                onClick={() => handleAddStep('repeats')}
              >
                <Repeat size={13} aria-hidden="true" />
                <span>+ Serie repetida (4×)</span>
              </button>
              <button
                type="button"
                className="btn wb-add-btn"
                onClick={() => handleAddStep('cooldown')}
              >
                + Enfriamiento
              </button>
            </div>
          </div>

          {renderDraft.steps.length === 0 ? (
            <div className="wb-steps-empty">
              <p>Este entrenamiento no tiene bloques. Usa los botones de arriba para añadir el primero.</p>
            </div>
          ) : (
            <div className="wb-steps-list">
              {renderDraft.steps.map((step, index) => {
                const isSelected = step.id === selectedStepId;
                const stepDuration = computeStepDurationSec(step);
                const isRamp = isRampBlockType(step.type);
                const avgPct = (step.targetMinPct + step.targetMaxPct) / 2;
                const zone = getZoneForPct(avgPct, renderDraft.targetMetric, settings);

                return (
                  <div
                    key={step.id}
                    className={`wb-step-row ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedStepId(step.id)}
                  >
                    <div
                      className="wb-step-stripe"
                      style={{
                        backgroundColor: step.type === 'repeats' ? '#1B5E9E' : zone.color,
                      }}
                    />

                    <div className="wb-step-body">
                      <div className="wb-step-top">
                        <div className="wb-step-ident">
                          <span className="wb-step-index tabular-nums">#{index + 1}</span>
                          <select
                            className="wb-type-select"
                            value={step.type}
                            aria-label="Tipo de bloque"
                            onChange={(e) => {
                              const nextType = e.target.value as WorkoutBlockType;
                              if (nextType === 'repeats' && !step.repeatSteps?.length) {
                                const freshRepeat = createQuickWorkoutStep(
                                  'repeats',
                                  renderDraft.targetMetric,
                                  settings,
                                );
                                handleUpdateStep(step.id, {
                                  type: 'repeats',
                                  repeatsCount: freshRepeat.repeatsCount,
                                  repeatSteps: freshRepeat.repeatSteps,
                                });
                              } else {
                                handleUpdateStep(step.id, { type: nextType });
                              }
                            }}
                          >
                            {(Object.keys(BLOCK_TYPE_LABELS) as WorkoutBlockType[]).map((t) => (
                              <option key={t} value={t}>
                                {BLOCK_TYPE_LABELS[t]}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            className="wb-step-label-input"
                            value={step.label}
                            aria-label="Nombre del bloque"
                            onChange={(e) =>
                              handleUpdateStep(step.id, { label: e.target.value })
                            }
                          />
                        </div>

                        <div className="wb-step-actions">
                          <span className="wb-step-total-dur mono">
                            {formatWorkoutDuration(stepDuration)}
                          </span>
                          <button
                            type="button"
                            className="wb-tool-btn"
                            disabled={index === 0}
                            title="Subir bloque"
                            aria-label="Subir bloque"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveStep(index, -1);
                            }}
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            className="wb-tool-btn"
                            disabled={index === renderDraft.steps.length - 1}
                            title="Bajar bloque"
                            aria-label="Bajar bloque"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleMoveStep(index, 1);
                            }}
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            className="wb-tool-btn"
                            title="Duplicar bloque"
                            aria-label="Duplicar bloque"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDuplicateStep(index);
                            }}
                          >
                            <Copy size={13} />
                          </button>
                          <button
                            type="button"
                            className="wb-tool-btn is-danger"
                            title="Eliminar bloque"
                            aria-label="Eliminar bloque"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteStep(step.id);
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>

                      {step.type === 'repeats' ? (
                        <div className="wb-repeat-editor">
                          <div className="wb-repeat-controls">
                            <label className="wb-repeat-count-field">
                              <Repeat size={13} aria-hidden="true" />
                              <span>Repeticiones</span>
                              <input
                                type="number"
                                min={1}
                                max={40}
                                value={step.repeatsCount ?? 4}
                                onChange={(e) =>
                                  handleUpdateStep(step.id, {
                                    repeatsCount: Math.max(
                                      1,
                                      Math.min(40, Math.round(Number(e.target.value) || 1)),
                                    ),
                                  })
                                }
                              />
                              <span>×</span>
                            </label>
                            <button
                              type="button"
                              className="btn wb-sub-add-btn"
                              onClick={() => handleAddSubStep(step.id)}
                            >
                              <Plus size={12} aria-hidden="true" />
                              <span>Añadir paso</span>
                            </button>
                          </div>

                          <div className="wb-substeps-list">
                            {(step.repeatSteps ?? []).map((sub) => {
                              const subAvg = (sub.targetMinPct + sub.targetMaxPct) / 2;
                              const subZone = getZoneForPct(
                                subAvg,
                                renderDraft.targetMetric,
                                settings,
                              );
                              return (
                                <div key={sub.id} className="wb-substep-row">
                                  <span
                                    className="wb-substep-dot"
                                    style={{ backgroundColor: subZone.color }}
                                  />
                                  <input
                                    type="text"
                                    className="wb-substep-label"
                                    value={sub.label}
                                    aria-label="Nombre del sub-paso"
                                    onChange={(e) =>
                                      handleUpdateSubStep(step.id, sub.id, {
                                        label: e.target.value,
                                      })
                                    }
                                  />
                                  <DurationInputs
                                    durationSec={sub.durationSec}
                                    onChange={(nextSec) =>
                                      handleUpdateSubStep(step.id, sub.id, {
                                        durationSec: nextSec,
                                      })
                                    }
                                  />
                                  <div
                                    className="wb-pct-group"
                                    title={`Objetivo en ${pctUnitLabel}`}
                                  >
                                    <label className="wb-mini-field">
                                      <input
                                        type="number"
                                        min={35}
                                        max={maxPct}
                                        value={sub.targetMinPct}
                                        aria-label={`Porcentaje mínimo (${pctUnitLabel})`}
                                        onChange={(e) =>
                                          handleUpdateSubStep(step.id, sub.id, {
                                            targetMinPct: clampPctForMetric(
                                              Number(e.target.value),
                                              renderDraft.targetMetric,
                                              settings,
                                            ),
                                          })
                                        }
                                      />
                                      <span>%</span>
                                    </label>
                                    <span className="wb-pct-dash">–</span>
                                    <label className="wb-mini-field">
                                      <input
                                        type="number"
                                        min={35}
                                        max={maxPct}
                                        value={sub.targetMaxPct}
                                        aria-label={`Porcentaje máximo (${pctUnitLabel})`}
                                        onChange={(e) =>
                                          handleUpdateSubStep(step.id, sub.id, {
                                            targetMaxPct: clampPctForMetric(
                                              Number(e.target.value),
                                              renderDraft.targetMetric,
                                              settings,
                                            ),
                                          })
                                        }
                                      />
                                      <span>%</span>
                                    </label>
                                  </div>
                                  <span className="wb-abs-readout mono">
                                    {formatAbsoluteRange(
                                      sub.targetMinPct,
                                      sub.targetMaxPct,
                                      renderDraft.targetMetric,
                                      settings,
                                    )}
                                  </span>
                                  <ZoneQuickPick
                                    zones={zones}
                                    activeZoneId={subZone.id}
                                    pctUnitLabel={pctUnitLabel}
                                    onSelectZone={(z) =>
                                      handleUpdateSubStep(step.id, sub.id, {
                                        targetMinPct: z.defaultMinPct,
                                        targetMaxPct: z.defaultMaxPct,
                                      })
                                    }
                                  />
                                  <label
                                    className="wb-mini-field wb-cadence-field"
                                    title="Cadencia objetivo (rpm)"
                                  >
                                    <input
                                      type="number"
                                      min={40}
                                      max={140}
                                      placeholder="—"
                                      value={sub.cadenceRpm ?? ''}
                                      aria-label="Cadencia rpm"
                                      onChange={(e) =>
                                        handleUpdateSubStep(step.id, sub.id, {
                                          cadenceRpm: e.target.value
                                            ? Math.round(Number(e.target.value))
                                            : undefined,
                                        })
                                      }
                                    />
                                    <span>rpm</span>
                                  </label>
                                  <button
                                    type="button"
                                    className="wb-icon-danger"
                                    disabled={(step.repeatSteps ?? []).length <= 1}
                                    title="Eliminar paso de la serie"
                                    aria-label="Eliminar paso de la serie"
                                    onClick={() => handleDeleteSubStep(step.id, sub.id)}
                                  >
                                    <Trash2 size={12} />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ) : (
                        <div className="wb-step-controls">
                          <div className="wb-control-cell">
                            <span className="wb-control-label">Duración</span>
                            <DurationInputs
                              durationSec={step.durationSec}
                              onChange={(nextSec) =>
                                handleUpdateStep(step.id, { durationSec: nextSec })
                              }
                            />
                          </div>

                          <div className="wb-control-cell">
                            <span className="wb-control-label">
                              {isRamp
                                ? `Inicio → Fin (${pctUnitLabel})`
                                : `Objetivo (${pctUnitLabel})`}
                            </span>
                            <div className="wb-pct-group">
                              <label className="wb-mini-field">
                                <input
                                  type="number"
                                  min={35}
                                  max={maxPct}
                                  value={step.targetMinPct}
                                  aria-label={`Objetivo mínimo (${pctUnitLabel})`}
                                  onChange={(e) =>
                                    handleUpdateStep(step.id, {
                                      targetMinPct: clampPctForMetric(
                                        Number(e.target.value),
                                        renderDraft.targetMetric,
                                        settings,
                                      ),
                                    })
                                  }
                                />
                                <span>%</span>
                              </label>
                              <span className="wb-pct-dash">{isRamp ? '→' : '–'}</span>
                              <label className="wb-mini-field">
                                <input
                                  type="number"
                                  min={35}
                                  max={maxPct}
                                  value={step.targetMaxPct}
                                  aria-label={`Objetivo máximo (${pctUnitLabel})`}
                                  onChange={(e) =>
                                    handleUpdateStep(step.id, {
                                      targetMaxPct: clampPctForMetric(
                                        Number(e.target.value),
                                        renderDraft.targetMetric,
                                        settings,
                                      ),
                                    })
                                  }
                                />
                                <span>%</span>
                              </label>
                            </div>
                          </div>

                          <div className="wb-control-cell">
                            <span className="wb-control-label">Referencia</span>
                            <span className="wb-abs-readout mono">
                              {formatAbsoluteRange(
                                step.targetMinPct,
                                step.targetMaxPct,
                                renderDraft.targetMetric,
                                settings,
                              )}
                            </span>
                          </div>

                          <div className="wb-control-cell">
                            <span className="wb-control-label">Zona rápida</span>
                            <ZoneQuickPick
                              zones={zones}
                              activeZoneId={zone.id}
                              pctUnitLabel={pctUnitLabel}
                              onSelectZone={(z) =>
                                handleUpdateStep(step.id, {
                                  targetMinPct: isRamp
                                    ? clampPctForMetric(
                                        z.minPct > 0
                                          ? z.minPct
                                          : Math.max(35, z.defaultMinPct - 6),
                                        renderDraft.targetMetric,
                                        settings,
                                      )
                                    : z.defaultMinPct,
                                  targetMaxPct: z.defaultMaxPct,
                                })
                              }
                            />
                          </div>

                          <div className="wb-control-cell">
                            <span className="wb-control-label">Cadencia</span>
                            <label className="wb-mini-field wb-cadence-field">
                              <input
                                type="number"
                                min={40}
                                max={140}
                                placeholder="—"
                                value={step.cadenceRpm ?? ''}
                                aria-label="Cadencia objetivo en rpm"
                                onChange={(e) =>
                                  handleUpdateStep(step.id, {
                                    cadenceRpm: e.target.value
                                      ? Math.round(Number(e.target.value))
                                      : undefined,
                                  })
                                }
                              />
                              <span>rpm</span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
