import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Mountain, RotateCcw, Upload } from 'lucide-react';
import { createSampleRides } from './data/sampleRides';
import { computeRideSummary } from './lib/analytics';
import { parseFitFile } from './lib/parseFit';
import { parseGpxFile } from './lib/parseGpx';
import { computeRideInsights, DetectedClimb } from './lib/rideInsights';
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
import { AppView, Header } from './components/Header';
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
  const [hoveredClimb, setHoveredClimb] = useState<DetectedClimb | null>(null);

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

  const handleSelectRide = useCallback((id: string) => {
    setSelectedRideId(id);
    setHoveredIndex(null);
    setHoveredClimb(null);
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
    setHoveredClimb(null);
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
    setHoveredClimb(null);
    void saveRides(samples);
  }, [settings]);

  const existingIds = useMemo(() => rides.map((r) => r.id), [rides]);

  const hasSplitsPanelContent = useMemo(() => {
    if (!selectedRide) return false;
    if (settings.hasPowerMeter) return true;
    return getDeviceSplits(selectedRide.splits).length > 0;
  }, [selectedRide, settings.hasPowerMeter]);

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
          activeView === 'workouts' || activeView === 'season' || activeView === 'hr-beta'
            ? 'etapa-layout--full'
            : sidebarCollapsed
              ? 'is-sidebar-collapsed'
              : ''
        }`}
      >
        {activeView === 'ride' && (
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
            <SeasonView rides={rides} settings={settings} onOpenRide={handleSelectRide} />
          ) : activeView === 'hr-beta' ? (
            <HrBetaView rides={rides} settings={settings} />
          ) : isInitializing ? (
            <div className="etapa-empty-stage panel">
              <p>Cargando salidas...</p>
            </div>
          ) : !selectedRide || !rideInsights ? (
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
              <RideHero
                ride={selectedRide}
                settings={settings}
                insights={rideInsights}
              />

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
                  highlightedRange={highlightedTelemetryRange}
                />
              </div>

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

              <RideDynamicsPanel
                ride={selectedRide}
                insights={rideInsights}
                hasPowerMeter={settings.hasPowerMeter}
              />

              <div className={`etapa-detail-grid ${hasSplitsPanelContent ? '' : 'is-single'}`}>
                <ZonesPanel ride={selectedRide} settings={settings} />
                {hasSplitsPanelContent && <SplitsPanel ride={selectedRide} settings={settings} />}
              </div>

              <Vo2MaxPanel
                ride={selectedRide}
                settings={settings}
                params={vo2Params}
                summary={vo2Summary}
                onToggleTest={handleToggleVo2Test}
                onParamsChange={setVo2Params}
              />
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
