import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Bike, LocateFixed, MapPin } from 'lucide-react';
import { Ride } from '../types/ride';
import './RouteMap.css';

interface RouteMapProps {
  ride: Ride;
  hoveredIndex: number | null;
  onHoverIndex: (idx: number | null) => void;
  ftpWatts: number;
  hasPowerMeter?: boolean;
}

type ColorMode = 'elevation' | 'power';
type TileStyle = 'osm' | 'cyclosm' | 'topo';

interface GpsPoint {
  pointIndex: number;
  lat: number;
  lon: number;
  elevationM?: number;
  powerW?: number;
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
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    maxZoom: 19,
  },
  cyclosm: {
    label: 'Ciclismo',
    url: 'https://{s}.tile-cyclosm.openstreetmap.fr/cyclosm/{z}/{x}/{y}.png',
    attribution:
      '&copy; OpenStreetMap contributors · <a href="https://www.cyclosm.org" target="_blank" rel="noreferrer">CyclOSM</a>',
    subdomains: 'abc',
    maxZoom: 20,
  },
  topo: {
    label: 'Topo',
    url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
    attribution:
      '&copy; OpenStreetMap contributors, SRTM | &copy; <a href="https://opentopomap.org" target="_blank" rel="noreferrer">OpenTopoMap</a> (CC-BY-SA)',
    subdomains: 'abc',
    maxZoom: 17,
  },
};

const OSMFR_FALLBACK_LAYER: Omit<TileLayerConfig, 'label'> = {
  url: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · <a href="https://www.openstreetmap.fr" target="_blank" rel="noreferrer">OSM France</a>',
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

function lerpColor(a: [number, number, number], b: [number, number, number], t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(a[0] + (b[0] - a[0]) * clamped);
  const g = Math.round(a[1] + (b[1] - a[1]) * clamped);
  const bl = Math.round(a[2] + (b[2] - a[2]) * clamped);
  return `rgb(${r}, ${g}, ${bl})`;
}

function getElevationColor(t: number): string {
  const pine: [number, number, number] = [45, 125, 95];
  const ochre: [number, number, number] = [201, 122, 22];
  const crimson: [number, number, number] = [200, 62, 59];
  if (t < 0.5) return lerpColor(pine, ochre, t * 2);
  return lerpColor(ochre, crimson, (t - 0.5) * 2);
}

function getPowerColor(powerW: number | undefined, ftp: number): string {
  if (powerW === undefined || ftp <= 0) return '#5A646E';
  const ratio = powerW / ftp;
  if (ratio < 0.56) return '#86909A';
  if (ratio < 0.76) return '#1B5E9E';
  if (ratio < 0.91) return '#2D7D5F';
  if (ratio < 1.06) return '#C97A16';
  if (ratio < 1.21) return '#E05A2B';
  return '#C83E3B';
}

function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h > 0 ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
}

export function RouteMap({
  ride,
  hoveredIndex,
  onHoverIndex,
  ftpWatts,
  hasPowerMeter = true,
}: RouteMapProps) {
  const hasPower = useMemo(
    () => hasPowerMeter && ride.points.some((p) => p.powerW !== undefined && p.powerW > 0),
    [ride.points, hasPowerMeter],
  );
  const [colorMode, setColorMode] = useState<ColorMode>('elevation');
  const [tileStyle, setTileStyle] = useState<TileStyle>('osm');
  const activeMode: ColorMode = !hasPowerMeter || (colorMode === 'power' && !hasPower) ? 'elevation' : colorMode;

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const markerLayerRef = useRef<L.LayerGroup | null>(null);
  const hoverLayerRef = useRef<L.LayerGroup | null>(null);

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

  // Initialize Leaflet map when GPS container mounts, tear down cleanly on unmount or indoor switch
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
      markerLayerRef.current = null;
      hoverLayerRef.current = null;
    };
  }, [hasGps]);

  // Swap open-source tile layer when toggled, with automatic 2-step fallback on repeated tile errors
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
      if (typeof currentZoom === 'number' && Number.isFinite(currentZoom) && currentZoom > layerCfg.maxZoom) {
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

  // Render route casing, colored segments, and start/finish markers
  useEffect(() => {
    const routeLayer = routeLayerRef.current;
    const markerLayer = markerLayerRef.current;
    if (!hasGps || !gpsData || !routeLayer || !markerLayer) return;

    routeLayer.clearLayers();
    markerLayer.clearLayers();

    const { gpsPoints, minEle, maxEle } = gpsData;
    const eleSpan = Math.max(1, maxEle - minEle);
    const step = gpsPoints.length > 500 ? Math.ceil(gpsPoints.length / 450) : 1;

    const sampledLatLngs: L.LatLngExpression[] = [];
    for (let i = 0; i < gpsPoints.length; i += step) {
      sampledLatLngs.push([gpsPoints[i].lat, gpsPoints[i].lon]);
    }
    const lastPt = gpsPoints[gpsPoints.length - 1];
    if ((gpsPoints.length - 1) % step !== 0) {
      sampledLatLngs.push([lastPt.lat, lastPt.lon]);
    }

    // White casing for Alpine legibility
    L.polyline(sampledLatLngs, {
      color: '#FFFFFF',
      weight: 7,
      opacity: 0.9,
      lineCap: 'round',
      lineJoin: 'round',
      interactive: false,
    }).addTo(routeLayer);

    // Colored telemetry segments
    for (let i = 0; i < gpsPoints.length - 1; i += step) {
      const a = gpsPoints[i];
      const b = gpsPoints[Math.min(i + step, gpsPoints.length - 1)];
      let color = '#1B5E9E';
      if (activeMode === 'power') {
        color = getPowerColor(a.powerW ?? b.powerW, ftpWatts);
      } else if (a.elevationM !== undefined) {
        color = getElevationColor((a.elevationM - minEle) / eleSpan);
      }

      L.polyline(
        [
          [a.lat, a.lon],
          [b.lat, b.lon],
        ],
        {
          color,
          weight: 3.8,
          opacity: 0.95,
          lineCap: 'round',
          interactive: false,
        },
      ).addTo(routeLayer);
    }

    // Start and Finish markers
    const startPt = gpsPoints[0];
    const startMarker = L.circleMarker([startPt.lat, startPt.lon], {
      radius: 6,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#2D7D5F',
      fillOpacity: 1,
      interactive: false,
    }).addTo(markerLayer);

    const finishMarker = L.circleMarker([lastPt.lat, lastPt.lon], {
      radius: 6,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#14191F',
      fillOpacity: 1,
      interactive: false,
    }).addTo(markerLayer);

    startMarker.bringToFront();
    finishMarker.bringToFront();
  }, [hasGps, gpsData, activeMode, ftpWatts]);

  // Auto-fit bounds whenever ride changes or map initializes for a GPS ride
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

    const latLng: L.LatLngExpression = [activePoint.lat, activePoint.lon];
    const halo = L.circleMarker(latLng, {
      radius: 11,
      stroke: false,
      fillColor: '#1B5E9E',
      fillOpacity: 0.22,
      interactive: false,
    }).addTo(hoverLayer);

    const core = L.circleMarker(latLng, {
      radius: 5.5,
      color: '#FFFFFF',
      weight: 2,
      fillColor: '#1B5E9E',
      fillOpacity: 1,
      interactive: false,
    }).addTo(hoverLayer);

    halo.bringToFront();
    core.bringToFront();
  }, [hasGps, activePoint, gpsData, activeMode, ftpWatts]);

  const handleRecenter = useCallback(() => {
    if (mapRef.current && gpsData) {
      mapRef.current.fitBounds(gpsData.bounds, { padding: [28, 28] });
    }
  }, [gpsData]);

  if (!gpsData) {
    return (
      <section className="route-map panel" aria-label="Mapa del recorrido">
        <div className="route-map-header">
          <div className="route-map-title-group">
            <MapPin size={15} className="route-map-icon" aria-hidden="true" />
            <h2 className="route-map-title">Trazado de etapa</h2>
          </div>
        </div>
        <div className="route-map-indoor">
          <div className="route-map-indoor-badge" aria-hidden="true">
            <Bike size={24} />
          </div>
          <h3>Sesión en rodillo / sin señal GPS</h3>
          <p>
            {hasPowerMeter
              ? 'Esta salida no contiene coordenadas geográficas. La telemetría de potencia, frecuencia cardíaca y cadencia se muestra en el perfil sincronizado.'
              : 'Esta salida no contiene coordenadas geográficas. La telemetría de frecuencia cardíaca, velocidad y cadencia se muestra en el perfil sincronizado.'}
          </p>
          <div className="route-map-indoor-stats tabular-nums">
            <span>{formatDuration(ride.summary.movingTimeSec)}</span>
            <span>·</span>
            <span>{ride.summary.distanceKm.toFixed(1)} km</span>
            {hasPowerMeter && ride.summary.avgPowerW !== undefined && (
              <>
                <span>·</span>
                <span>{Math.round(ride.summary.avgPowerW)} W medios</span>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }

  const hoveredTrackPoint = hoveredIndex !== null ? ride.points[hoveredIndex] : null;

  return (
    <section className="route-map panel" aria-label="Mapa del recorrido">
      <div className="route-map-header">
        <div className="route-map-title-group">
          <MapPin size={15} className="route-map-icon" aria-hidden="true" />
          <h2 className="route-map-title">Trazado topográfico</h2>
        </div>

        <div className="route-map-mode-switch" role="group" aria-label="Color del trazado">
          <button
            type="button"
            className={`route-mode-btn ${activeMode === 'elevation' ? 'is-active' : ''}`}
            onClick={() => setColorMode('elevation')}
          >
            Altitud
          </button>
          {hasPowerMeter && (
            <button
              type="button"
              className={`route-mode-btn ${activeMode === 'power' ? 'is-active' : ''}`}
              disabled={!hasPower}
              title={hasPower ? 'Colorear por zonas de potencia' : 'Sin datos de potencia'}
              onClick={() => setColorMode('power')}
            >
              Potencia
            </button>
          )}
        </div>
      </div>

      <div className="route-map-canvas-wrap">
        <div
          ref={mapContainerRef}
          className="route-map-leaflet"
          data-tile-style={tileStyle}
          role="region"
          aria-label={`Mapa interactivo del recorrido GPS de ${ride.name}`}
        />

        <div className="route-map-controls">
          <div className="route-map-tile-switch" role="group" aria-label="Estilo de mapa base">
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
          <div className="route-map-hover-pill mono">
            <span>{(hoveredTrackPoint.distanceM / 1000).toFixed(1)} km</span>
            {hoveredTrackPoint.elevationM !== undefined && (
              <span>{Math.round(hoveredTrackPoint.elevationM)} m</span>
            )}
            {hasPowerMeter && hoveredTrackPoint.powerW !== undefined && (
              <span>{Math.round(hoveredTrackPoint.powerW)} W</span>
            )}
          </div>
        )}
      </div>

      <div className="route-map-footer">
        <div className="route-map-endpoints">
          <span className="route-legend-item">
            <span className="route-dot is-start" />
            Inicio
          </span>
          <span className="route-legend-item">
            <span className="route-dot is-finish" />
            Meta
          </span>
        </div>

        {activeMode === 'elevation' ? (
          <div className="route-map-scale mono">
            <span>{Math.round(gpsData.minEle)} m</span>
            <span className="route-gradient-bar" />
            <span>{Math.round(gpsData.maxEle)} m</span>
          </div>
        ) : (
          <div className="route-map-scale mono">
            <span>Z1</span>
            <span className="route-power-bar" />
            <span>Z6+</span>
          </div>
        )}
      </div>
    </section>
  );
}
