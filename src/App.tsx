import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, MapPin, Mountain, RotateCcw, Upload } from 'lucide-react';
import { createSampleRides } from './data/sampleRides';
import { computeRideSummary } from './lib/analytics';
import { parseFitFile } from './lib/parseFit';
import { parseGpxFile } from './lib/parseGpx';
import {
  DEFAULT_ATHLETE_SETTINGS,
  getDeviceSplits,
  loadRides,
  loadSettings,
  saveRides,
  saveSettings,
} from './lib/storage';
import { AthleteSettings, Ride } from './types/ride';
import { AthleteSettingsModal } from './components/AthleteSettingsModal';
import { AppView, Header } from './components/Header';
import { RideSidebar } from './components/RideSidebar';
import { RouteMap } from './components/RouteMap';
import { SeasonView } from './components/SeasonView';
import { SplitsPanel } from './components/SplitsPanel';
import { StravaModal } from './components/StravaModal';
import { TelemetryChart } from './components/TelemetryChart';
import { WorkoutBuilderView } from './components/WorkoutBuilderView';
import { ZonesPanel } from './components/ZonesPanel';
import './App.css';

const SOURCE_BADGES: Record<Ride['source'], string> = {
  fit: 'Archivo .FIT',
  gpx: 'Archivo .GPX',
  strava: 'Strava',
  sample: 'Etapa de ejemplo',
};

function formatLongDateEs(dateIso: string): string {
  const d = new Date(dateIso);
  if (Number.isNaN(d.getTime())) return 'Fecha desconocida';
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(d);
}

function formatMovingTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export function App() {
  const [settings, setSettings] = useState<AthleteSettings>(() => {
    try {
      return loadSettings();
    } catch {
      return DEFAULT_ATHLETE_SETTINGS;
    }
  });
  const [rides, setRides] = useState<Ride[]>([]);
  const [isInitializing, setIsInitializing] = useState(true);
  const [selectedRideId, setSelectedRideId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<AppView>('ride');
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [stravaModalOpen, setStravaModalOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('code'));
  });

  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  // Initial load from IndexedDB (or seed sample rides if empty)
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const stored = await loadRides();
        if (!active) return;
        if (stored.length > 0) {
          const sorted = [...stored].sort(
            (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime(),
          );
          setRides(sorted);
          setSelectedRideId(sorted[0].id);
        } else {
          const seeded = createSampleRides(settings);
          setRides(seeded);
          setSelectedRideId(seeded[0]?.id ?? null);
          await saveRides(seeded);
        }
      } catch {
        if (!active) return;
        const fallback = createSampleRides(settings);
        setRides(fallback);
        setSelectedRideId(fallback[0]?.id ?? null);
      } finally {
        if (active) setIsInitializing(false);
      }
    })();

    return () => {
      active = false;
    };
    // Run once on mount with initial settings
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedRide = useMemo(
    () => rides.find((r) => r.id === selectedRideId) ?? rides[0] ?? null,
    [rides, selectedRideId],
  );

  const handleSelectRide = useCallback((id: string) => {
    setSelectedRideId(id);
    setHoveredIndex(null);
    setActiveView('ride');
  }, []);

  const handleDeleteRide = useCallback(
    (id: string) => {
      setRides((prev) => {
        const next = prev.filter((r) => r.id !== id);
        void saveRides(next);
        if (selectedRideId === id) {
          setSelectedRideId(next[0]?.id ?? null);
          setHoveredIndex(null);
        }
        return next;
      });
    },
    [selectedRideId],
  );

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setIsUploading(true);
      setUploadErrors([]);

      const parsedRides: Ride[] = [];
      const errors: string[] = [];

      for (const file of files) {
        const lower = file.name.toLowerCase();
        try {
          if (lower.endsWith('.fit')) {
            const ride = await parseFitFile(file, settings);
            parsedRides.push(ride);
          } else if (lower.endsWith('.gpx')) {
            const ride = await parseGpxFile(file, settings);
            parsedRides.push(ride);
          } else {
            errors.push(
              `Formato no compatible en "${file.name}". Solo se admiten archivos .fit o .gpx.`,
            );
          }
        } catch (err) {
          const message =
            err instanceof Error
              ? err.message
              : `No se pudo leer el archivo "${file.name}".`;
          errors.push(message);
        }
      }

      if (parsedRides.length > 0) {
        setRides((prev) => {
          const next = [...parsedRides, ...prev].sort(
            (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime(),
          );
          void saveRides(next);
          return next;
        });
        setSelectedRideId(parsedRides[0].id);
        setHoveredIndex(null);
        setActiveView('ride');
      }

      if (errors.length > 0) {
        setUploadErrors(errors);
        setSidebarCollapsed(false);
      }
      setIsUploading(false);
    },
    [settings],
  );

  const handleImportStravaRides = useCallback((imported: Ride[]) => {
    if (imported.length === 0) return;
    setRides((prev) => {
      const existingIds = new Set(prev.map((r) => r.id));
      const uniqueNew = imported.filter((r) => !existingIds.has(r.id));
      const next = [...uniqueNew, ...prev].sort(
        (a, b) => new Date(b.dateIso).getTime() - new Date(a.dateIso).getTime(),
      );
      void saveRides(next);
      return next;
    });
    setSelectedRideId(imported[0].id);
    setHoveredIndex(null);
    setActiveView('ride');
  }, []);

  const handleSaveSettings = useCallback((nextSettings: AthleteSettings) => {
    setSettings(nextSettings);
    saveSettings(nextSettings);
    setRides((prev) => {
      const updated = prev.map((ride) =>
        ride.points.length > 0
          ? { ...ride, summary: computeRideSummary(ride.points, nextSettings) }
          : ride,
      );
      void saveRides(updated);
      return updated;
    });
  }, []);

  const handleRestoreSamples = useCallback(() => {
    const samples = createSampleRides(settings);
    setRides(samples);
    setSelectedRideId(samples[0]?.id ?? null);
    setHoveredIndex(null);
    void saveRides(samples);
  }, [settings]);

  const existingIds = useMemo(() => rides.map((r) => r.id), [rides]);

  const hasSplitsPanelContent = useMemo(() => {
    if (!selectedRide) return false;
    if (settings.hasPowerMeter) return true;
    return getDeviceSplits(selectedRide.splits).length > 0;
  }, [selectedRide, settings.hasPowerMeter]);

  return (
    <div className="etapa-shell">
      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        settings={settings}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onTriggerUpload={() => uploadInputRef.current?.click()}
        onOpenStrava={() => setStravaModalOpen(true)}
      />

      <div
        className={`etapa-layout ${
          activeView === 'workouts'
            ? 'etapa-layout--full'
            : sidebarCollapsed
              ? 'is-sidebar-collapsed'
              : ''
        }`}
      >
        {activeView !== 'workouts' && (
          <RideSidebar
            rides={rides}
            selectedRideId={selectedRide?.id ?? null}
            onSelectRide={handleSelectRide}
            onDeleteRide={handleDeleteRide}
            uploadInputRef={uploadInputRef}
            isUploading={isUploading}
            uploadErrors={uploadErrors}
            onDismissUploadErrors={() => setUploadErrors([])}
            onFilesSelected={handleFilesSelected}
            isCollapsed={sidebarCollapsed}
            onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
          />
        )}

        <main className="etapa-main">
          {activeView === 'workouts' ? (
            <WorkoutBuilderView settings={settings} />
          ) : activeView === 'season' ? (
            <SeasonView rides={rides} settings={settings} />
          ) : isInitializing ? (
            <div className="etapa-empty-stage panel">
              <p>Cargando salidas...</p>
            </div>
          ) : !selectedRide ? (
            <div className="etapa-empty-stage panel">
              <div className="etapa-empty-icon" aria-hidden="true">
                <Mountain size={24} />
              </div>
              <h2>No hay ninguna salida seleccionada</h2>
              <p>
                Sube un archivo .FIT o .GPX desde el panel lateral, importa tus actividades
                desde Strava o restaura las salidas de ejemplo.
              </p>
              <div className="etapa-empty-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => uploadInputRef.current?.click()}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>Subir .FIT / .GPX</span>
                </button>
                <button type="button" className="btn" onClick={handleRestoreSamples}>
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Restaurar ejemplos</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <section className="stage-banner panel" aria-label="Resumen de la salida">
                <div className="stage-banner-top">
                  <h1 className="stage-title">{selectedRide.name}</h1>
                  <div className="stage-meta">
                    <span className="stage-meta-item">
                      <Calendar size={12.5} aria-hidden="true" />
                      <span className="stage-date-text">
                        {formatLongDateEs(selectedRide.dateIso)}
                      </span>
                    </span>
                    {selectedRide.location && (
                      <span className="stage-meta-item">
                        <MapPin size={12.5} aria-hidden="true" />
                        <span>{selectedRide.location}</span>
                      </span>
                    )}
                    <span className="stage-source-pill">
                      {SOURCE_BADGES[selectedRide.source]}
                    </span>
                  </div>
                </div>

                <div
                  className={`telemetry-strip tabular-nums ${settings.hasPowerMeter ? '' : 'is-no-power'}`}
                >
                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">Distancia</span>
                    <strong className="telemetry-metric-value mono">
                      {selectedRide.summary.distanceKm.toFixed(1)}
                      <span>km</span>
                    </strong>
                  </div>

                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">Desnivel+</span>
                    <strong className="telemetry-metric-value mono is-ele">
                      +{Math.round(selectedRide.summary.elevationGainM)}
                      <span>m</span>
                    </strong>
                  </div>

                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">Tiempo en mov.</span>
                    <strong className="telemetry-metric-value mono">
                      {formatMovingTime(selectedRide.summary.movingTimeSec)}
                    </strong>
                  </div>

                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">Vel. media</span>
                    <strong className="telemetry-metric-value mono">
                      {selectedRide.summary.avgSpeedKmh.toFixed(1)}
                      <span>km/h</span>
                    </strong>
                  </div>

                  {settings.hasPowerMeter && (
                    <div className="telemetry-metric">
                      <span className="telemetry-metric-label">Potencia media / NP</span>
                      <strong className="telemetry-metric-value mono is-power">
                        {selectedRide.summary.avgPowerW !== undefined
                          ? `${Math.round(selectedRide.summary.avgPowerW)} / ${Math.round(
                              selectedRide.summary.normalizedPowerW ?? selectedRide.summary.avgPowerW,
                            )}`
                          : '—'}
                        {selectedRide.summary.avgPowerW !== undefined && <span>W</span>}
                      </strong>
                    </div>
                  )}

                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">FC media</span>
                    <strong className="telemetry-metric-value mono is-hr">
                      {selectedRide.summary.avgHrBpm !== undefined
                        ? Math.round(selectedRide.summary.avgHrBpm)
                        : '—'}
                      {selectedRide.summary.avgHrBpm !== undefined && <span>ppm</span>}
                    </strong>
                  </div>

                  <div className="telemetry-metric">
                    <span className="telemetry-metric-label">TSS</span>
                    <strong className="telemetry-metric-value mono">
                      {selectedRide.summary.tss !== undefined
                        ? Math.round(selectedRide.summary.tss)
                        : '—'}
                      {settings.hasPowerMeter && selectedRide.summary.intensityFactor !== undefined && (
                        <span className="telemetry-if-sub">
                          IF {selectedRide.summary.intensityFactor.toFixed(2)}
                        </span>
                      )}
                    </strong>
                  </div>
                </div>
              </section>

              <div className="etapa-hero-grid">
                <RouteMap
                  ride={selectedRide}
                  hoveredIndex={hoveredIndex}
                  onHoverIndex={setHoveredIndex}
                  ftpWatts={settings.ftpWatts}
                  hasPowerMeter={settings.hasPowerMeter}
                />
                <TelemetryChart
                  ride={selectedRide}
                  hoveredIndex={hoveredIndex}
                  onHoverIndex={setHoveredIndex}
                  hasPowerMeter={settings.hasPowerMeter}
                />
              </div>

              <div className={`etapa-detail-grid ${hasSplitsPanelContent ? '' : 'is-single'}`}>
                <ZonesPanel ride={selectedRide} settings={settings} />
                {hasSplitsPanelContent && <SplitsPanel ride={selectedRide} settings={settings} />}
              </div>
            </>
          )}
        </main>
      </div>

      <AthleteSettingsModal
        open={settingsModalOpen}
        settings={settings}
        onClose={() => setSettingsModalOpen(false)}
        onSave={handleSaveSettings}
      />

      <StravaModal
        open={stravaModalOpen}
        onClose={() => setStravaModalOpen(false)}
        settings={settings}
        existingIds={existingIds}
        onImportRides={handleImportStravaRides}
      />
    </div>
  );
}

export default App;
