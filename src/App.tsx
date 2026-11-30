import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Mountain, RotateCcw, Upload, X } from 'lucide-react';
import { createSampleRides } from './data/sampleRides';
import { computeRideSummary } from './lib/analytics';
import { parseFitFile } from './lib/parseFit';
import { parseGpxFile } from './lib/parseGpx';
import { computeRideInsights, DetectedClimb, formatEs } from './lib/rideInsights';
import { loadStravaConfig } from './lib/strava';
import { loadVo2Params, summarizeVo2Tests, Vo2Params } from './lib/vo2max';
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
import { ClimbHighlights } from './components/ClimbHighlights';
import { AppView, Header, ThemeMode } from './components/Header';
import { HrBetaView } from './components/HrBetaView';
import { RideDynamicsPanel } from './components/RideDynamicsPanel';
import { RideHero } from './components/RideHero';
import { RideSidebar } from './components/RideSidebar';
import { RouteMap } from './components/RouteMap';
import { SeasonView } from './components/SeasonView';
import { SplitsPanel } from './components/SplitsPanel';
import { StravaModal } from './components/StravaModal';
import { TelemetryChart } from './components/TelemetryChart';
import { Vo2MaxPanel } from './components/Vo2MaxPanel';
import { WorkoutBuilderView } from './components/WorkoutBuilderView';
import { ZonesPanel } from './components/ZonesPanel';
import './App.css';

const SOURCE_FOOTER_LABELS: Record<Ride['source'], string> = {
  fit: 'Archivo .FIT',
  gpx: 'Archivo .GPX',
  strava: 'Importado desde Strava',
  sample: 'Salida de muestra',
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() =>
    document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
  );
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
  const [hoveredClimb, setHoveredClimb] = useState<DetectedClimb | null>(null);

  const [isUploading, setIsUploading] = useState(false);
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [isGlobalDragging, setIsGlobalDragging] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [stravaModalOpen, setStravaModalOpen] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return Boolean(params.get('code'));
  });
  const [stravaConnected, setStravaConnected] = useState(() =>
    Boolean(loadStravaConfig()?.accessToken),
  );

  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const globalDragCounterRef = useRef(0);

  // Sync theme to document root & localStorage
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('etapa_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Refresh Strava connection badge when modal closes
  useEffect(() => {
    if (!stravaModalOpen) {
      setStravaConnected(Boolean(loadStravaConfig()?.accessToken));
    }
  }, [stravaModalOpen]);

  // Global Cmd/Ctrl+K shortcut to toggle rides drawer
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setDrawerOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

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

  const selectedRideIndex = useMemo(() => {
    if (rides.length === 0) return -1;
    const idx = rides.findIndex((r) => r.id === selectedRideId);
    return idx >= 0 ? idx : 0;
  }, [rides, selectedRideId]);

  const selectedRide = selectedRideIndex >= 0 ? rides[selectedRideIndex] : null;

  const rideInsights = useMemo(
    () => (selectedRide ? computeRideInsights(selectedRide, settings) : null),
    [selectedRide, settings],
  );

  // Parámetros de la bici para la estimación de VO₂ máx. (se guardan aparte de los ajustes).
  const [vo2Params, setVo2Params] = useState<Vo2Params>(() => loadVo2Params());

  // Historial de intentos de VO₂ máx.: solo cuentan las salidas marcadas.
  const vo2Summary = useMemo(
    () => summarizeVo2Tests(rides, settings, vo2Params),
    [rides, settings, vo2Params],
  );

  const handleToggleVo2Test = useCallback((rideId: string, value: boolean) => {
    setRides((prev) => {
      const next = prev.map((r) => (r.id === rideId ? { ...r, vo2Test: value } : r));
      void saveRides(next);
      return next;
    });
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleSelectRide = useCallback((id: string) => {
    setSelectedRideId(id);
    setHoveredIndex(null);
    setHoveredClimb(null);
    setActiveView('ride');
  }, []);

  const handlePrevRide = useCallback(() => {
    if (selectedRideIndex < 0 || selectedRideIndex >= rides.length - 1) return;
    handleSelectRide(rides[selectedRideIndex + 1].id);
  }, [selectedRideIndex, rides, handleSelectRide]);

  const handleNextRide = useCallback(() => {
    if (selectedRideIndex <= 0) return;
    handleSelectRide(rides[selectedRideIndex - 1].id);
  }, [selectedRideIndex, rides, handleSelectRide]);

  const handleDeleteRide = useCallback(
    (id: string) => {
      setRides((prev) => {
        const next = prev.filter((r) => r.id !== id);
        void saveRides(next);
        if (selectedRideId === id) {
          setSelectedRideId(next[0]?.id ?? null);
          setHoveredIndex(null);
          setHoveredClimb(null);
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
        setHoveredClimb(null);
        setActiveView('ride');
        setDrawerOpen(false);
      }

      if (errors.length > 0) {
        setUploadErrors(errors);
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
    setHoveredClimb(null);
    setActiveView('ride');
    setStravaConnected(true);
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
    setHoveredClimb(null);
    setActiveView('ride');
    setDrawerOpen(false);
    void saveRides(samples);
  }, [settings]);

  const existingIds = useMemo(() => rides.map((r) => r.id), [rides]);

  const hasDeviceSplits = useMemo(() => {
    if (!selectedRide) return false;
    return getDeviceSplits(selectedRide.splits).length > 0;
  }, [selectedRide]);

  const highlightedTelemetryRange = useMemo(() => {
    if (hoveredClimb) {
      return {
        startIndex: hoveredClimb.startIndex,
        endIndex: hoveredClimb.endIndex,
        label: hoveredClimb.label,
        category: hoveredClimb.category,
      };
    }
    return null;
  }, [hoveredClimb]);

  const handleGlobalDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    globalDragCounterRef.current += 1;
    if (!isGlobalDragging) setIsGlobalDragging(true);
  };

  const handleGlobalDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleGlobalDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    globalDragCounterRef.current = Math.max(0, globalDragCounterRef.current - 1);
    if (globalDragCounterRef.current === 0) {
      setIsGlobalDragging(false);
    }
  };

  const handleGlobalDrop = (e: React.DragEvent<HTMLDivElement>) => {
    globalDragCounterRef.current = 0;
    setIsGlobalDragging(false);
    if (e.defaultPrevented) return;
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    if (!isUploading) {
      void handleFilesSelected(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void handleFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div
      className="etapa-shell"
      onDragEnter={handleGlobalDragEnter}
      onDragOver={handleGlobalDragOver}
      onDragLeave={handleGlobalDragLeave}
      onDrop={handleGlobalDrop}
    >
      <input
        ref={uploadInputRef}
        type="file"
        accept=".fit,.gpx"
        multiple
        className="etapa-file-input"
        onChange={handleFileInputChange}
      />

      <Header
        activeView={activeView}
        onChangeView={setActiveView}
        settings={settings}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        stravaConnected={stravaConnected}
        onOpenSettings={() => setSettingsModalOpen(true)}
        onTriggerUpload={() => uploadInputRef.current?.click()}
        onOpenStrava={() => setStravaModalOpen(true)}
      />

      {uploadErrors.length > 0 && (
        <div className="etapa-upload-banner">
          <div className="wrap etapa-upload-banner-inner" role="alert">
            <AlertCircle size={15} className="etapa-upload-banner-icon" aria-hidden="true" />
            <div className="etapa-upload-banner-msg">
              {uploadErrors.map((err, idx) => (
                <p key={idx}>{err}</p>
              ))}
            </div>
            <button
              type="button"
              className="etapa-upload-banner-close"
              onClick={() => setUploadErrors([])}
              aria-label="Cerrar aviso"
            >
              <X size={15} />
            </button>
          </div>
        </div>
      )}

      <main className="wrap etapa-main">
        {activeView === 'workouts' ? (
          <WorkoutBuilderView settings={settings} />
        ) : activeView === 'season' ? (
          <SeasonView rides={rides} settings={settings} onOpenRide={handleSelectRide} />
        ) : activeView === 'hr-beta' ? (
          <HrBetaView rides={rides} settings={settings} />
        ) : isInitializing ? (
          <div className="etapa-empty-stage">
            <p>Cargando salidas...</p>
          </div>
        ) : !selectedRide || !rideInsights ? (
          <div className="etapa-empty-stage" data-r="0" style={{ '--i': 0 } as React.CSSProperties}>
            <div className="etapa-empty-icon" aria-hidden="true">
              <Mountain size={24} strokeWidth={1.75} />
            </div>
            <h2>No hay ninguna salida seleccionada</h2>
            <p>
              Importa un archivo .FIT o .GPX, arrástralo directamente sobre la ventana, conecta
              tu cuenta de Strava o restaura las salidas de ejemplo.
            </p>
            <div className="etapa-empty-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => uploadInputRef.current?.click()}
              >
                <Upload size={14} aria-hidden="true" />
                <span>Importar .FIT / .GPX</span>
              </button>
              <button type="button" className="btn" onClick={handleRestoreSamples}>
                <RotateCcw size={14} aria-hidden="true" />
                <span>Restaurar ejemplos</span>
              </button>
            </div>
          </div>
        ) : (
          <div key={selectedRide.id} className="etapa-ride-stage">
            <RideHero
              ride={selectedRide}
              settings={settings}
              insights={rideInsights}
              ridesCount={rides.length}
              hasPrevRide={selectedRideIndex >= 0 && selectedRideIndex < rides.length - 1}
              hasNextRide={selectedRideIndex > 0}
              onPrevRide={handlePrevRide}
              onNextRide={handleNextRide}
              onOpenDrawer={() => setDrawerOpen(true)}
            />

            <div className="etapa-grid">
              <div className="s-map" data-r="" style={{ '--i': 2 } as React.CSSProperties}>
                <RouteMap
                  ride={selectedRide}
                  hoveredIndex={hoveredIndex}
                  onHoverIndex={setHoveredIndex}
                  ftpWatts={settings.ftpWatts}
                  hasPowerMeter={settings.hasPowerMeter}
                  theme={theme}
                  highlightedClimb={hoveredClimb}
                />
              </div>

              <div className="s-tl" data-r="" style={{ '--i': 3 } as React.CSSProperties}>
                <TelemetryChart
                  ride={selectedRide}
                  hoveredIndex={hoveredIndex}
                  onHoverIndex={setHoveredIndex}
                  hasPowerMeter={settings.hasPowerMeter}
                  ftpWatts={settings.ftpWatts}
                  highlightedRange={highlightedTelemetryRange}
                />
              </div>

              {rideInsights.terrain.hasElevationData && (
                <div className="s-climbs" data-r="" style={{ '--i': 4 } as React.CSSProperties}>
                  <ClimbHighlights
                    ride={selectedRide}
                    climbs={rideInsights.climbs}
                    hasElevationData={rideInsights.terrain.hasElevationData}
                    hasPowerMeter={settings.hasPowerMeter}
                    activeClimbId={hoveredClimb?.id ?? null}
                    hoveredIndex={hoveredIndex}
                    onHoverClimb={setHoveredClimb}
                    onHoverIndex={setHoveredIndex}
                  />
                </div>
              )}

              <div
                className={rideInsights.terrain.hasElevationData ? 's-zones' : 's-zones-wide'}
                data-r=""
                style={{ '--i': 5 } as React.CSSProperties}
              >
                <ZonesPanel ride={selectedRide} settings={settings} />
              </div>

              {hasDeviceSplits ? (
                <>
                  <div className="s-splits" data-r="" style={{ '--i': 6 } as React.CSSProperties}>
                    <SplitsPanel ride={selectedRide} settings={settings} />
                  </div>
                  <div className="s-side" data-r="" style={{ '--i': 7 } as React.CSSProperties}>
                    <RideDynamicsPanel
                      ride={selectedRide}
                      settings={settings}
                      insights={rideInsights}
                      hasPowerMeter={settings.hasPowerMeter}
                    />
                  </div>
                </>
              ) : (
                <div className="s-side-wide" data-r="" style={{ '--i': 6 } as React.CSSProperties}>
                  <RideDynamicsPanel
                    ride={selectedRide}
                    settings={settings}
                    insights={rideInsights}
                    hasPowerMeter={settings.hasPowerMeter}
                    isWide
                  />
                </div>
              )}

              <div className="s-vo2" data-r="" style={{ '--i': 8 } as React.CSSProperties}>
                <Vo2MaxPanel
                  ride={selectedRide}
                  settings={settings}
                  params={vo2Params}
                  summary={vo2Summary}
                  onToggleTest={handleToggleVo2Test}
                  onParamsChange={setVo2Params}
                />
              </div>
            </div>

            <footer className="etapa-footer tabular-nums">
              <span>
                {selectedRide.fileName ? `Archivo ${selectedRide.fileName}` : selectedRide.name},{' '}
                {SOURCE_FOOTER_LABELS[selectedRide.source]},{' '}
                {formatEs(selectedRide.points.length)} muestras de telemetría.
              </span>
              <span>
                {settings.hasPowerMeter
                  ? `FTP ${settings.ftpWatts} W · ${settings.weightKg} kg · FC máx. ${settings.maxHrBpm} ppm`
                  : `FC máx. ${settings.maxHrBpm} ppm · Reposo ${settings.restingHrBpm} ppm · ${settings.weightKg} kg`}
              </span>
            </footer>
          </div>
        )}
      </main>

      {isGlobalDragging && (
        <div className="etapa-drop-curtain" aria-hidden="true">
          <div className="etapa-drop-box">
            <Upload size={22} strokeWidth={1.75} />
            <strong>Suelta archivos .FIT o .GPX</strong>
            <span>Se procesarán localmente en tu navegador</span>
          </div>
        </div>
      )}

      <RideSidebar
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        rides={rides}
        selectedRideId={selectedRide?.id ?? null}
        onSelectRide={handleSelectRide}
        onDeleteRide={handleDeleteRide}
        onRestoreSamples={handleRestoreSamples}
        onTriggerUpload={() => uploadInputRef.current?.click()}
        isUploading={isUploading}
        uploadErrors={uploadErrors}
        onDismissUploadErrors={() => setUploadErrors([])}
        onFilesSelected={handleFilesSelected}
      />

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
