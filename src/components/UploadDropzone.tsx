import { useRef, useState } from 'react';
import { AlertCircle, FileUp, Loader2, X } from 'lucide-react';
import './UploadDropzone.css';

interface UploadDropzoneProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isLoading: boolean;
  errorMessages: string[];
  onDismissError: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
  compact?: boolean;
}

export function UploadDropzone({
  inputRef,
  isLoading,
  errorMessages,
  onDismissError,
  onFilesSelected,
  compact = false,
}: UploadDropzoneProps) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const resolvedRef = inputRef ?? internalRef;
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (!isLoading && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onFilesSelected(e.dataTransfer.files);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onFilesSelected(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className={`upload-dropzone-wrap ${compact ? 'is-compact' : ''}`}>
      <input
        ref={resolvedRef}
        type="file"
        accept=".fit,.gpx"
        multiple
        className="upload-input-hidden"
        onChange={handleInputChange}
      />

      <button
        type="button"
        className={`upload-bar ${compact ? 'is-compact' : ''} ${isDragging ? 'is-dragging' : ''} ${isLoading ? 'is-loading' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isLoading && resolvedRef.current?.click()}
        disabled={isLoading}
        aria-label="Subir archivos de entrenamiento .FIT o .GPX"
        title="Subir o arrastrar archivos .FIT / .GPX"
      >
        <span className="upload-bar-icon" aria-hidden="true">
          {isLoading ? (
            <Loader2 size={14} className="upload-spin" />
          ) : (
            <FileUp size={14} />
          )}
        </span>
        {!compact && (
          <span className="upload-bar-label">
            {isLoading ? 'Procesando...' : 'Subir .FIT / .GPX'}
          </span>
        )}
      </button>

      {!compact && errorMessages.length > 0 && (
        <div className="upload-error-alert" role="alert">
          <AlertCircle size={14} className="upload-error-icon" aria-hidden="true" />
          <div className="upload-error-list">
            {errorMessages.map((msg, idx) => (
              <p key={idx}>{msg}</p>
            ))}
          </div>
          <button
            type="button"
            className="upload-error-close"
            onClick={onDismissError}
            aria-label="Cerrar alerta de error"
          >
            <X size={13} />
          </button>
        </div>
      )}
    </div>
  );
}
