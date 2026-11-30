import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Bike, LocateFixed } from 'lucide-react';
import { DetectedClimb, formatDurationShort, formatEs } from '../lib/rideInsights';
import { Ride } from '../types/ride';
import { ThemeMode } from './Header';
import './RouteMap.css';

interface RouteMapProps {
  ride: Ride;
  hoveredIndex: number | null;
  onHoverIndex: (idx: number | null) => void;
  ftpWatts: number;
  hasPowerMeter?: boolean;
  theme: ThemeMode;
  highlightedClimb?: DetectedClimb | null;
}

type ColorMode = 'ink' | 'grade' | 'power';
type TileStyle = 'osm' | 'cyclosm' | 'topo';

interface GpsPoint {
  pointIndex: number;
  lat: number;
  lon: number;
  elevationM?: number;
  powerW?: number;
  gradePct?: number;
}

interface TileLayerConfig {
  label: string;
  url: string;
  attribution: string;
  subdomains?: string;
  maxZoom: number;
}

const TILE_STYLE_ORDER: TileStyle[] = ['osm', 'cyclosm', 'topo'];

const TILE_LAYERS: Record<TileStyle, TileLayerConfig> = {
  osm: {
    label: 'Mapa',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    maxZoom: 19,
  },
  cyclosm: {
    label: 'Ciclismo',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution:
      '&copy; OSM · <a href="https://www.cyclosm.org" target="_blank" rel="noreferrer">CyclOSM</a>',
    subdomains: 'abc',
    maxZoom: 20,
  },
  topo: {
    label: 'Topo',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; OSM, SRTM · <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a>',
    subdomains: 'abc',
    maxZoom: 17,
  },
};

const OSMFR_FALLBACK_LAYER: Omit<TileLayerConfig, 'label'> = {
  url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> · OSM France',
  subdomains: 'abc',
  maxZoom: 20,
};

const TILE_ERROR_THRESHOLD = 3;

function buildTileLayer(cfg: Omit<TileLayerConfig, 'label'>): L.TileLayer {
  const options: L.TileLayerOptions = {
    attribution: cfg.attribution,
    maxZoom: cfg.maxZoom,
  };
  if (cfg.subdomains) {
    options.subdomains = cfg.subdomains;
  }
  return L.tileLayer(cfg.url, options);
}

function resolveCssColors(vars: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof document === 'undefined') return out;
  const probe = document.createElement('span');
  probe.style.position = 'absolute';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  document.body.appendChild(probe);

  for (const name of vars) {
    probe.style.color = `var(${name})`;
    out[name] = getComputedStyle(probe).color || '#16181d';
  }

  document.body.removeChild(probe);
  return out;
}

function getGradeBucketVar(gradePct: number | undefined): string {
  const g = gradePct ?? 0;
  if (g < 3) return '--g1';
  if (g < 6) return '--g2';
  if (g < 9) return '--g3';
  if (g < 12) return '--g4';
  return '--g5';
}

function getPowerBucketVar(powerW: number | undefined, ftp: number): string {
  if (powerW === undefined || ftp <= 0) return '--ink-3';
  const ratio = powerW / ftp;
  if (ratio < 0.56) return '--z1';
  if (ratio < 0.76) return '--z2';
  if (ratio < 0.91) return '--z3';
  if (ratio < 1.06) return '--z4';
  if (ratio < 1.21) return '--z5';
  return '--z6';
}

export function RouteMap({
  ride,
  hoveredIndex,
  onHoverIndex,
  ftpWatts,
  hasPowerMeter = true,
  theme,
  highlightedClimb = null,
}: RouteMapProps) {
  const hasPower = useMemo(
    () => hasPowerMeter && ride.points.some((p) => p.powerW !== undefined && p.powerW > 0),
    [ride.points, hasPowerMeter],
  );
  const hasElevation = useMemo(
    () => ride.points.some((p) => typeof p.elevationM === 'number' && Number.isFinite(p.elevationM)),
    [ride.points],
  );

  const [colorMode, setColorMode] = useState<ColorMode>('ink');
  const [tileStyle, setTileStyle] = useState<TileStyle>('osm');

  const activeMode: ColorMode =
    colorMode === 'power' && (!hasPowerMeter || !hasPower)
      ? 'ink'
      : colorMode === 'grade' && !hasElevation
        ? 'ink'
        : colorMode;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const climbLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const hoverLayerRef = useRef<L.LayerGroup | null>(null);

  const palette = useMemo(
    () =>
      resolveCssColors([
        '--bg',
        '--ink',
        '--ink-2',
        '--ink-3',
        '--accent',
        '--g1',
        '--g2',
        '--g3',
        '--g4',
        '--g5',
        '--z1',
        '--z2',
        '--z3',
        '--z4',
        '--z5',
        '--z6',
      ]),
    // Re-evaluate resolved RGB values whenever theme changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [theme],
  );

  const gpsData = useMemo(() => {
    const gpsPoints: GpsPoint[] = [];
    let minEle = Infinity;
    let maxEle = -Infinity;

    ride.points.forEach((pt, idx) => {
      if (
        pt.lat !== undefined &&
        pt.lon !== undefined &&
        Number.isFinite(pt.lat) &&
        Number.isFinite(pt.lon)
      ) {
        gpsPoints.push({
          pointIndex: idx,
          lat: pt.lat,
          lon: pt.lon,
          elevationM: pt.elevationM,
          powerW: pt.powerW,
          gradePct: pt.gradePct,
        });
        if (pt.elevationM !== undefined) {
          if (pt.elevationM < minEle) minEle = pt.elevationM;
          if (pt.elevationM > maxEle) maxEle = pt.elevationM;
        }
      }
    });

    if (gpsPoints.length < 2) {
      return null;
    }

    const indexToGpsPoint = new Map<number, GpsPoint>();
    const latLngs: L.LatLngExpression[] = [];
    for (const pt of gpsPoints) {
      indexToGpsPoint.set(pt.pointIndex, pt);
      latLngs.push([pt.lat, pt.lon]);
    }

    return {
      gpsPoints,
      indexToGpsPoint,
      bounds: L.latLngBounds(latLngs),
      minEle: Number.isFinite(minEle) ? minEle : 0,
      maxEle: Number.isFinite(maxEle) ? maxEle : 0,
    };
  }, [ride.points]);

  const hasGps = gpsData !== null;

  const gpsPointsRef = useRef<GpsPoint[]>([]);
  gpsPointsRef.current = gpsData?.gpsPoints ?? [];

  const boundsRef = useRef<L.LatLngBounds | null>(null);
  boundsRef.current = gpsData?.bounds ?? null;

  const onHoverIndexRef = useRef(onHoverIndex);
  onHoverIndexRef.current = onHoverIndex;

  const activePoint = useMemo(() => {
    if (!gpsData || hoveredIndex === null) return null;
    const direct = gpsData.indexToGpsPoint.get(hoveredIndex);
    if (direct) return direct;

    let closest = gpsData.gpsPoints[0];
    let bestDiff = Math.abs(closest.pointIndex - hoveredIndex);
    for (const p of gpsData.gpsPoints) {
      const diff = Math.abs(p.pointIndex - hoveredIndex);
      if (diff < bestDiff) {
        bestDiff = diff;
        closest = p;
      }
    }
    return closest;
  }, [gpsData, hoveredIndex]);

  // Initialize Leaflet map
  useEffect(() => {
    if (!hasGps || !mapContainerRef.current) return;

    const container = mapContainerRef.current;
    const map = L.map(container, {
      zoomControl: true,
      attributionControl: true,
    });

    map.attributionControl.setPrefix(false);

    mapRef.current = map;
    routeLayerRef.current = L.layerGroup().addTo(map);
    climbLayerRef.current = L.layerGroup().addTo(map);
    markerLayerRef.current = L.layerGroup().addTo(map);
    hoverLayerRef.current = L.layerGroup().addTo(map);

    const handleMouseMove = (e: L.LeafletMouseEvent) => {
      const points = gpsPointsRef.current;
      if (points.length === 0) return;

      const cursor = e.containerPoint;
      let nearestIdx = points[0].pointIndex;
      let minDistSq = Infinity;

      for (const pt of points) {
        const projected = map.latLngToContainerPoint([pt.lat, pt.lon]);
        const dx = projected.x - cursor.x;
        const dy = projected.y - cursor.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDistSq) {
          minDistSq = distSq;
          nearestIdx = pt.pointIndex;
        }
      }

      if (minDistSq <= 36 * 36) {
        onHoverIndexRef.current(nearestIdx);
      } else {
        onHoverIndexRef.current(null);
      }
    };

    const handleMouseOut = () => {
      onHoverIndexRef.current(null);
    };

    map.on('mousemove', handleMouseMove);
    map.on('mouseout', handleMouseOut);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize({ animate: false });
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      map.off('mousemove', handleMouseMove);
      map.off('mouseout', handleMouseOut);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      routeLayerRef.current = null;
      climbLayerRef.current = null;
      markerLayerRef.current = null;
      hoverLayerRef.current = null;
    };
  }, [hasGps]);

  // Swap open-source tile layer with automatic fallback
  useEffect(() => {
    const map = mapRef.current;
    if (!hasGps || !map) return;

    if (tileLayerRef.current && map.hasLayer(tileLayerRef.current)) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    const fallbackChain: Array<Omit<TileLayerConfig, 'label'>> = [
      OSMFR_FALLBACK_LAYER,
      ...(tileStyle !== 'osm' ? [TILE_LAYERS.osm] : [TILE_LAYERS.topo]),
    ];

    let cancelled = false;
    let activeLayer: L.TileLayer | null = null;
    let detachActiveListeners: (() => void) | null = null;

    const mountLayer = (layerCfg: Omit<TileLayerConfig, 'label'>, fallbackIdx: number) => {
      if (cancelled || mapRef.current !== map) return;

      detachActiveListeners?.();
      detachActiveListeners = null;

      if (activeLayer && map.hasLayer(activeLayer)) {
        map.removeLayer(activeLayer);
      }

      const layer = buildTileLayer(layerCfg).addTo(map);
      activeLayer = layer;
      tileLayerRef.current = layer;

      const currentZoom = map.getZoom();
      if (
        typeof currentZoom === 'number' &&
        Number.isFinite(currentZoom) &&
        currentZoom > layerCfg.maxZoom
      ) {
        map.setZoom(layerCfg.maxZoom, { animate: false });
      }

      if (fallbackIdx >= fallbackChain.length) {
        return;
      }

      let consecutiveErrors = 0;
      let transitioned = false;

      const handleTileLoad = () => {
        consecutiveErrors = 0;
      };

      const handleTileError = () => {
        if (cancelled || transitioned || mapRef.current !== map) return;
        consecutiveErrors += 1;
        if (consecutiveErrors >= TILE_ERROR_THRESHOLD) {
          transitioned = true;
          mountLayer(fallbackChain[fallbackIdx], fallbackIdx + 1);
        }
      };

      layer.on('tileload', handleTileLoad);
      layer.on('tileerror', handleTileError);
      detachActiveListeners = () => {
        layer.off('tileload', handleTileLoad);
        layer.off('tileerror', handleTileError);
      };
    };

    mountLayer(TILE_LAYERS[tileStyle], 0);

    return () => {
      cancelled = true;
      detachActiveListeners?.();
      detachActiveListeners = null;
      if (mapRef.current === map && tileLayerRef.current && map.hasLayer(tileLayerRef.current)) {
        map.removeLayer(tileLayerRef.current);
        tileLayerRef.current = null;
      }
    };
  }, [hasGps, tileStyle]);

  // Render route casing, line / colored segments, and start/finish markers
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const markerLayer = markerLayerRef.current;
    if (!hasGps || !gpsData || !routeLayer || !markerLayer) return;

    routeLayer.clearLayers();
    markerLayer.clearLayers();

    const { gpsPoints } = gpsData;
    const bg = palette['--bg'] || '#ffffff';
    const ink = palette['--ink'] || '#16181d';
    const step = gpsPoints.length > 500 ? Math.ceil(gpsPoints.length / 450) : 1;

    const sampledLatLngs: L.LatLngExpression[] = [];
    for (let i = 0; i < gpsPoints.length; i += step) {
      sampledLatLngs.push([gpsPoints[i].lat, gpsPoints[i].lon]);
    }
    const lastPt = gpsPoints[gpsPoints.length - 1];
    if ((gpsPoints.length - 1) % step !== 0) {
      sampledLatLngs.push([lastPt.lat, lastPt.lon]);
    }

    // Crisp casing matching active background
    L.polyline(sampledLatLngs, {
      color: bg,
      weight: 6.5,
      opacity: 0.92,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(routeLayer);

    if (activeMode === 'ink') {
      L.polyline(sampledLatLngs, {
        color: ink,
        weight: 2.6,
        opacity: 0.96,
        lineCap: 'round',
        lineJoin: 'round',
        interactive: false,
      }).addTo(routeLayer);
    } else {
      for (let i = 0; i < gpsPoints.length - 1; i += step) {
        const a = gpsPoints[i];
        const b = gpsPoints[Math.min(i + step, gpsPoints.length - 1)];
        const token =
          activeMode === 'power'
            ? getPowerBucketVar(a.powerW ?? b.powerW, ftpWatts)
            : getGradeBucketVar(b.gradePct ?? a.gradePct);
        const color = palette[token] || ink;

        L.polyline(
          [
            [a.lat, a.lon],
            [b.lat, b.lon],
          ],
          {
            color,
            weight: 3.4,
            opacity: 0.95,
            lineCap: 'round',
            interactive: false,
          },
        ).addTo(routeLayer);
      }
    }

    // Start (hollow ring) and Finish (solid ink) markers
    const startPt = gpsPoints[0];
    const startMarker = L.circleMarker([startPt.lat, startPt.lon], {
      radius: 5,
      color: ink,
      weight: 2,
      fillColor: bg,
      fillOpacity: 1,
      interactive: false,
    }).addTo(markerLayer);

    const finishMarker = L.circleMarker([lastPt.lat, lastPt.lon], {
      radius: 4.5,
      color: bg,
      weight: 1.5,
      fillColor: ink,
      fillOpacity: 1,
      interactive: false,
    }).addTo(markerLayer);

    startMarker.bringToFront();
    finishMarker.bringToFront();
  }, [hasGps, gpsData, activeMode, ftpWatts, palette]);

  // Highlight climb span synchronized from ClimbHighlights
  useEffect(() => {
    const climbLayer = climbLayerRef.current;
    if (!hasGps || !climbLayer) return;

    climbLayer.clearLayers();
    if (!highlightedClimb) return;

    const bg = palette['--bg'] || '#ffffff';
    const accent = palette['--accent'] || '#d43f2f';

    const slice = ride.points.slice(highlightedClimb.startIndex, highlightedClimb.endIndex + 1);
    const coords: L.LatLngExpression[] = [];
    for (const pt of slice) {
      if (pt.lat !== undefined && pt.lon !== undefined && Number.isFinite(pt.lat) && Number.isFinite(pt.lon)) {
        coords.push([pt.lat, pt.lon]);
      }
    }
    if (coords.length < 2) return;

    L.polyline(coords, {
      color: bg,
      weight: 8,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(climbLayer);

    L.polyline(coords, {
      color: accent,
      weight: 4.2,
      opacity: 1,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(climbLayer);

    const summit = coords[coords.length - 1];
    L.circleMarker(summit, {
      radius: 5.5,
      color: bg,
      weight: 2,
      fillColor: accent,
      fillOpacity: 1,
      interactive: false,
    }).addTo(climbLayer);
  }, [hasGps, highlightedClimb, ride.points, palette]);

  // Auto-fit bounds on ride change
  useEffect(() => {
    const map = mapRef.current;
    const bounds = boundsRef.current;
    if (!hasGps || !map || !bounds) return;

    map.invalidateSize({ animate: false });
    map.fitBounds(bounds, { padding: [28, 28], animate: false });
  }, [ride.id, hasGps]);

  // Synchronized hover cursor on map
  useEffect(() => {
    const hoverLayer = hoverLayerRef.current;
    if (!hasGps || !hoverLayer) return;

    hoverLayer.clearLayers();
    if (!activePoint) return;

    const bg = palette['--bg'] || '#ffffff';
    const accent = palette['--accent'] || '#d43f2f';
    const latLng: L.LatLngExpression = [activePoint.lat, activePoint.lon];

    const halo = L.circleMarker(latLng, {
      radius: 11,
      stroke: false,
      fillColor: accent,
      fillOpacity: 0.22,
      interactive: false,
    }).addTo(hoverLayer);

    const core = L.circleMarker(latLng, {
      radius: 5.5,
      color: bg,
      weight: 2.2,
      fillColor: accent,
      fillOpacity: 1,
      interactive: false,
    }).addTo(hoverLayer);

    halo.bringToFront();
    core.bringToFront();
  }, [hasGps, activePoint, palette]);

  const handleRecenter = useCallback(() => {
    if (mapRef.current && gpsData) {
      mapRef.current.fitBounds(gpsData.bounds, { padding: [28, 28] });
    }
  }, [gpsData]);

  if (!gpsData) {
    return (
      <section className="route-section" aria-label="Mapa del recorrido">
        <div className="sec-head">
          <h2>Ruta</h2>
          <span className="sec-note">Sesión sin señal GPS</span>
        </div>
        <div className="route-indoor">
          <Bike size={22} strokeWidth={1.6} aria-hidden="true" />
          <strong>Sesión en rodillo / sin coordenadas</strong>
          <p>
            {hasPowerMeter
              ? 'La telemetría de potencia, frecuencia cardíaca y cadencia está disponible en el panel contiguo.'
              : 'La telemetría de frecuencia cardíaca, velocidad y cadencia está disponible en el panel contiguo.'}
          </p>
          <div className="route-indoor-stats tabular-nums">
            <span>{formatDurationShort(ride.summary.movingTimeSec)}</span>
            <span>{formatEs(ride.summary.distanceKm, 1)} km</span>
            {hasPowerMeter && ride.summary.avgPowerW !== undefined && (
              <span>{formatEs(ride.summary.avgPowerW)} W medios</span>
            )}
          </div>
        </div>
      </section>
    );
  }

  const hoveredTrackPoint = hoveredIndex !== null ? ride.points[hoveredIndex] : null;

  return (
    <section className="route-section" aria-label="Mapa del recorrido">
      <div className="sec-head">
        <h2>Ruta</h2>

        <div className="route-mode-switch" role="group" aria-label="Codificación de la ruta">
          <button
            type="button"
            className={`route-mode-btn ${activeMode === 'ink' ? 'is-active' : ''}`}
            onClick={() => setColorMode('ink')}
          >
            Trazo
          </button>
          {hasElevation && (
            <button
              type="button"
              className={`route-mode-btn ${activeMode === 'grade' ? 'is-active' : ''}`}
              onClick={() => setColorMode('grade')}
            >
              Pendiente
            </button>
          )}
          {hasPowerMeter && hasPower && (
            <button
              type="button"
              className={`route-mode-btn ${activeMode === 'power' ? 'is-active' : ''}`}
              onClick={() => setColorMode('power')}
            >
              Potencia
            </button>
          )}
        </div>
      </div>

      <div className="route-frame">
        <div
          ref={mapContainerRef}
          className="route-leaflet"
          data-tile-style={tileStyle}
          role="region"
          aria-label={`Mapa interactivo de ${ride.name}`}
        />

        <div className="route-overlay-controls">
          <div className="route-tile-switch" role="group" aria-label="Estilo de mapa base">
            {TILE_STYLE_ORDER.map((styleKey) => (
              <button
                key={styleKey}
                type="button"
                className={`route-tile-btn ${tileStyle === styleKey ? 'is-active' : ''}`}
                aria-pressed={tileStyle === styleKey}
                onClick={() => setTileStyle(styleKey)}
              >
                {TILE_LAYERS[styleKey].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="route-recenter-btn"
            onClick={handleRecenter}
            title="Centrar recorrido en el mapa"
          >
            <LocateFixed size={13} aria-hidden="true" />
            <span>Centrar</span>
          </button>
        </div>

        {hoveredTrackPoint && (
          <div className="route-hover-pill tabular-nums">
            <span>{formatEs(hoveredTrackPoint.distanceM / 1000, 1)} km</span>
            {hoveredTrackPoint.elevationM !== undefined && (
              <span>{formatEs(hoveredTrackPoint.elevationM)} m</span>
            )}
            {hoveredTrackPoint.gradePct !== undefined && (
              <span>{formatEs(hoveredTrackPoint.gradePct, 1)} %</span>
            )}
            {hasPowerMeter && hoveredTrackPoint.powerW !== undefined && (
              <span>{formatEs(hoveredTrackPoint.powerW)} W</span>
            )}
          </div>
        )}
      </div>

      <div className="route-foot tabular-nums">
        <div className="route-endpoints">
          <span>
            <i className="route-mark is-start" />
            Inicio
          </span>
          <span>
            <i className="route-mark is-finish" />
            Meta
          </span>
          {highlightedClimb && (
            <span className="route-climb-tag">
              <i className="route-mark is-climb" />
              {highlightedClimb.label}
            </span>
          )}
        </div>

        {activeMode === 'grade' ? (
          <div className="route-scale">
            <span>&lt;3 %</span>
            <span className="route-scale-bars">
              <i style={{ background: 'var(--g1)' }} />
              <i style={{ background: 'var(--g2)' }} />
              <i style={{ background: 'var(--g3)' }} />
              <i style={{ background: 'var(--g4)' }} />
              <i style={{ background: 'var(--g5)' }} />
            </span>
            <span>&gt;12 %</span>
          </div>
        ) : activeMode === 'power' ? (
          <div className="route-scale">
            <span>Z1</span>
            <span className="route-scale-bars">
              <i style={{ background: 'var(--z1)' }} />
              <i style={{ background: 'var(--z2)' }} />
              <i style={{ background: 'var(--z3)' }} />
              <i style={{ background: 'var(--z4)' }} />
              <i style={{ background: 'var(--z5)' }} />
              <i style={{ background: 'var(--z6)' }} />
            </span>
            <span>Z6</span>
          </div>
        ) : (
          <span className="route-span-ele">
            {formatEs(gpsData.minEle)}–{formatEs(gpsData.maxEle)} m
          </span>
        )}
      </div>
    </section>
  );
}
