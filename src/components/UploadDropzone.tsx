import { useState } from 'react';
import { AlertCircle, FileUp, Loader2, X } from 'lucide-react';
import './UploadDropzone.css';

interface UploadDropzoneProps {
  onTriggerSelect: () => void;
  isLoading: boolean;
  errorMessages: string[];
  onDismissError: () => void;
  onFilesSelected: (files: FileList | File[]) => void;
}

export function UploadDropzone({
  onTriggerSelect,
  isLoading,
  errorMessages,
  onDismissError,
  onFilesSelected,
}: UploadDropzoneProps) {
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

  return (
    <div className="upload-dropzone-wrap">
      <button
        type="button"
        className={`upload-bar ${isDragging ? 'is-dragging' : ''} ${isLoading ? 'is-loading' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isLoading && onTriggerSelect()}
        disabled={isLoading}
        aria-label="Subir archivos de entrenamiento .FIT o .GPX"
      >
        <span className="upload-bar-icon" aria-hidden="true">
          {isLoading ? <Loader2 size={14} className="upload-spin" /> : <FileUp size={14} />}
        </span>
        <span className="upload-bar-label">
          {isLoading ? 'Procesando archivo...' : 'Subir o arrastrar .FIT / .GPX'}
        </span>
      </button>

      {errorMessages.length > 0 && (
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
