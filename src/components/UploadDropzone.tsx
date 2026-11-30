import { useRef, useState } from 'react';
import { AlertCircle, FileUp, Loader2, X } from 'lucide-react';
import './UploadDropzone.css';

interface UploadDropzoneProps {
  inputRef?: React.RefObject<HTMLInputElement | null>;
  isLoading: boolean;
  errorMessages: string[];
  onDismissError: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
}

export function UploadDropzone({
  inputRef,
  isLoading,
  errorMessages,
  onDismissError,
  onFilesSelected,
}: UploadDropzoneProps) {
  const internalRef = useRef<HTMLInputElement | null>(null);
  const resolvedRef = inputRef ?? internalRef;
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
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
    <div className="upload-dropzone-wrap">
      <div
        className={`upload-dropzone ${isDragging ? 'is-dragging' : ''} ${isLoading ? 'is-loading' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isLoading && resolvedRef.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !isLoading) {
            e.preventDefault();
            resolvedRef.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
        aria-label="Subir archivos de entrenamiento .FIT o .GPX"
      >
        <input
          ref={resolvedRef}
          type="file"
          accept=".fit,.gpx"
          multiple
          className="upload-input-hidden"
          onChange={handleInputChange}
        />
        <div className="upload-dropzone-icon" aria-hidden="true">
          {isLoading ? (
            <Loader2 size={18} className="upload-spin" />
          ) : (
            <FileUp size={18} />
          )}
        </div>
        <div className="upload-dropzone-copy">
          <span className="upload-dropzone-title">
            {isLoading ? 'Procesando archivo...' : 'Arrastra archivos .FIT o .GPX'}
          </span>
          <span className="upload-dropzone-sub">
            o haz clic para seleccionar varios
          </span>
        </div>
      </div>

      {errorMessages.length > 0 && (
        <div className="upload-error-alert" role="alert">
          <AlertCircle size={15} className="upload-error-icon" aria-hidden="true" />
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
            <X size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
