import { useMemo, useRef, useState } from 'react';
import { Calendar, PanelLeftClose, PanelLeftOpen, Search, Trash2, X } from 'lucide-react';
import { Ride } from '../types/ride';
import { UploadDropzone } from './UploadDropzone';
import './RideSidebar.css';

interface RideSidebarProps {
  rides: Ride[];
  selectedRideId: string | null;
  onSelectRide: (id: string) => void;
  onDeleteRide: (id: string) => void;
  uploadInputRef: React.RefObject<HTMLInputElement | null>;
  isUploading: boolean;
  uploadErrors: string[];
  onDismissUploadErrors: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  isCollapsed: boolean;
  onToggleCollapse: () => void;
}

const SOURCE_LABELS: Record<Ride['source'], string> = {
  fit: '.FIT',
  gpx: '.GPX',
  strava: 'Strava',
  sample: 'Ej.',
};

function formatShortDateEs(dateIso: string): string {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

export function RideSidebar({
  rides,
  selectedRideId,
  onSelectRide,
  onDeleteRide,
  uploadInputRef,
  isUploading,
  uploadErrors,
  onDismissUploadErrors,
  onFilesSelected,
  isCollapsed,
  onToggleCollapse,
}: RideSidebarProps) {
  const [query, setQuery] = useState('');
  const [isSidebarDragging, setIsSidebarDragging] = useState(false);
  const dragCounterRef = useRef(0);

  const filteredRides = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rides;
    return rides.filter(
      (ride) =>
        ride.name.toLowerCase().includes(q) ||
        (ride.location?.toLowerCase().includes(q) ?? false) ||
        SOURCE_LABELS[ride.source].toLowerCase().includes(q) ||
        ride.source.toLowerCase().includes(q),
    );
  }, [rides, query]);

  const handleDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    if (!isSidebarDragging) setIsSidebarDragging(true);
  };

  const handleDragOver = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsSidebarDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    dragCounterRef.current = 0;
    setIsSidebarDragging(false);
    if (e.defaultPrevented) return;
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    if (!isUploading) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <aside
      className={`ride-sidebar panel ${isCollapsed ? 'is-collapsed' : ''} ${
        isSidebarDragging ? 'is-dragging' : ''
      }`}
      aria-label="Lista de salidas"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="ride-sidebar-header">
        <div className="ride-sidebar-heading">
          <span className="ride-sidebar-title">Salidas</span>
          <span className="ride-sidebar-count mono">{filteredRides.length}</span>
        </div>
        <button
          type="button"
          className="ride-sidebar-toggle"
          onClick={onToggleCollapse}
          aria-label={isCollapsed ? 'Expandir panel de salidas' : 'Contraer panel de salidas'}
          aria-expanded={!isCollapsed}
          title={isCollapsed ? 'Expandir panel de salidas' : 'Contraer panel de salidas'}
        >
          {isCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
        </button>
      </div>

      <div className="ride-sidebar-upload">
        <UploadDropzone
          inputRef={uploadInputRef}
          isLoading={isUploading}
          errorMessages={uploadErrors}
          onDismissError={onDismissUploadErrors}
          onFilesSelected={onFilesSelected}
          compact={isCollapsed}
        />
      </div>

      {isCollapsed ? (
        <div className="ride-sidebar-rail-meta" title={`${rides.length} salidas registradas`}>
          <span className="ride-sidebar-rail-count mono">{rides.length}</span>
        </div>
      ) : (
        <>
          <div className="ride-sidebar-search-wrap">
            <Search size={13} className="ride-sidebar-search-icon" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar salida..."
              aria-label="Buscar salida"
              className="ride-sidebar-search-input"
            />
            {query && (
              <button
                type="button"
                className="ride-sidebar-search-clear"
                onClick={() => setQuery('')}
                aria-label="Limpiar búsqueda"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="ride-sidebar-list" role="list">
            {filteredRides.length === 0 ? (
              <div className="ride-sidebar-empty">
                {rides.length === 0 ? (
                  <p>Sin salidas. Sube un .FIT o .GPX para empezar.</p>
                ) : (
                  <p>Sin coincidencias para &ldquo;{query}&rdquo;.</p>
                )}
              </div>
            ) : (
              filteredRides.map((ride) => {
                const isSelected = ride.id === selectedRideId;
                return (
                  <div
                    key={ride.id}
                    role="listitem"
                    className={`ride-card ${isSelected ? 'is-selected' : ''}`}
                  >
                    <button
                      type="button"
                      className="ride-card-select"
                      onClick={() => onSelectRide(ride.id)}
                      aria-current={isSelected ? 'true' : undefined}
                      title={ride.name}
                    >
                      <div className="ride-card-top">
                        <span className="ride-card-name">{ride.name}</span>
                        <span className={`ride-source-tag is-${ride.source}`}>
                          {SOURCE_LABELS[ride.source]}
                        </span>
                      </div>

                      <div className="ride-card-date">
                        <Calendar size={11} className="ride-card-date-icon" aria-hidden="true" />
                        <span className="ride-card-date-text">
                          {formatShortDateEs(ride.dateIso)}
                        </span>
                        {ride.location && (
                          <>
                            <span className="ride-card-date-sep" aria-hidden="true">
                              ·
                            </span>
                            <span className="ride-card-location">{ride.location}</span>
                          </>
                        )}
                      </div>

                      <div className="ride-card-metrics tabular-nums">
                        <span>
                          <strong>{ride.summary.distanceKm.toFixed(1)}</strong> km
                        </span>
                        <span className="ride-card-dot" aria-hidden="true">
                          ·
                        </span>
                        <span>
                          <strong>+{Math.round(ride.summary.elevationGainM)}</strong> m
                        </span>
                        {ride.summary.tss !== undefined && (
                          <>
                            <span className="ride-card-dot" aria-hidden="true">
                              ·
                            </span>
                            <span>
                              TSS <strong>{Math.round(ride.summary.tss)}</strong>
                            </span>
                          </>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      className="ride-card-delete"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteRide(ride.id);
                      }}
                      aria-label={`Eliminar salida ${ride.name}`}
                      title="Eliminar salida"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}
    </aside>
  );
}
