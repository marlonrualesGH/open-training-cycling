import { useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import { formatEs } from '../lib/rideInsights';
import { Ride } from '../types/ride';
import { UploadDropzone } from './UploadDropzone';
import './RideSidebar.css';

interface RideSidebarProps {
  open: boolean;
  onClose: () => void;
  rides: Ride[];
  selectedRideId: string | null;
  onSelectRide: (id: string) => void;
  onDeleteRide: (id: string) => void;
  onRestoreSamples: () => void;
  onTriggerUpload: () => void;
  isUploading: boolean;
  uploadErrors: string[];
  onDismissUploadErrors: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
}

const SOURCE_LABELS: Record<Ride['source'], string> = {
  fit: 'FIT',
  gpx: 'GPX',
  strava: 'Strava',
  sample: 'Ejemplo',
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
  open,
  onClose,
  rides,
  selectedRideId,
  onSelectRide,
  onDeleteRide,
  onRestoreSamples,
  onTriggerUpload,
  isUploading,
  uploadErrors,
  onDismissUploadErrors,
  onFilesSelected,
}: RideSidebarProps) {
  const [query, setQuery] = useState('');
  const [isDrawerDragging, setIsDrawerDragging] = useState(false);
  const dragCounterRef = useRef(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 40);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, onClose]);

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

  if (!open) return null;

  const handleDragEnter = (e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer.types.includes('Files')) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    if (!isDrawerDragging) setIsDrawerDragging(true);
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
      setIsDrawerDragging(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLElement>) => {
    dragCounterRef.current = 0;
    setIsDrawerDragging(false);
    if (e.defaultPrevented) return;
    if (!e.dataTransfer.files || e.dataTransfer.files.length === 0) return;
    e.preventDefault();
    if (!isUploading) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  return (
    <div
      className="drawer-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={`rides-drawer ${isDrawerDragging ? 'is-dragging' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Historial de salidas"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="drawer-header">
          <div className="drawer-heading">
            <h2 className="drawer-title">Salidas</h2>
            <span className="drawer-count tabular-nums">{filteredRides.length}</span>
          </div>
          <div className="drawer-head-right">
            <span className="drawer-shortcut">⌘K</span>
            <button
              type="button"
              className="drawer-close"
              onClick={onClose}
              aria-label="Cerrar panel de salidas"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="drawer-upload">
          <UploadDropzone
            onTriggerSelect={onTriggerUpload}
            isLoading={isUploading}
            errorMessages={uploadErrors}
            onDismissError={onDismissUploadErrors}
            onFilesSelected={onFilesSelected}
          />
        </div>

        <div className="drawer-search-wrap">
          <Search size={13} className="drawer-search-icon" aria-hidden="true" />
          <input
            ref={searchInputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre, lugar o formato..."
            aria-label="Buscar salida"
            className="drawer-search-input"
          />
          {query && (
            <button
              type="button"
              className="drawer-search-clear"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="drawer-list" role="list">
          {filteredRides.length === 0 ? (
            <div className="drawer-empty">
              {rides.length === 0 ? (
                <p>No hay salidas guardadas. Sube un archivo .FIT o .GPX o restaura las de ejemplo.</p>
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
                  className={`drawer-ride ${isSelected ? 'is-selected' : ''}`}
                >
                  <button
                    type="button"
                    className="drawer-ride-select"
                    onClick={() => {
                      onSelectRide(ride.id);
                      onClose();
                    }}
                    aria-current={isSelected ? 'true' : undefined}
                  >
                    <div className="drawer-ride-top">
                      <span className="drawer-ride-name">{ride.name}</span>
                      <span className="drawer-ride-source">{SOURCE_LABELS[ride.source]}</span>
                    </div>

                    <div className="drawer-ride-meta">
                      <span>{formatShortDateEs(ride.dateIso)}</span>
                      {ride.location && <span>— {ride.location}</span>}
                    </div>

                    <div className="drawer-ride-nums tabular-nums">
                      <span>{formatEs(ride.summary.distanceKm, 1)} km</span>
                      <span>+{formatEs(ride.summary.elevationGainM)} m</span>
                      {ride.summary.tss !== undefined && (
                        <span>{formatEs(ride.summary.tss)} TSS</span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    className="drawer-ride-delete"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteRide(ride.id);
                    }}
                    aria-label={`Eliminar salida ${ride.name}`}
                    title="Eliminar salida"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn btn-ghost drawer-restore-btn"
            onClick={onRestoreSamples}
          >
            <RotateCcw size={13} aria-hidden="true" />
            <span>Restaurar salidas de ejemplo</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
