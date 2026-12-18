import React, { useRef, useState } from 'react';
import { extractDroppedFiles, normalizeFileList } from '../core/fileIntake';
import type { LoadProgress, LocalFileEntry } from '../types/model';

interface ImportModalProps {
  isOpen: boolean;
  isLoading: boolean;
  progress: LoadProgress | null;
  errorMessage: string | null;
  onClose: () => void;
  onImportFiles: (entries: LocalFileEntry[]) => void;
  onLoadDemo: () => void;
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  isLoading,
  progress,
  errorMessage,
  onClose,
  onImportFiles,
  onLoadDemo
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0) return;
    const entries = normalizeFileList(e.target.files);
    e.target.value = '';
    onImportFiles(entries);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isLoading) return;
    const entries = await extractDroppedFiles(e.dataTransfer);
    if (entries.length > 0) {
      onImportFiles(entries);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div className="modal-card">
        <div className="modal-card__header">
          <div>
            <h2 id="import-modal-title">Importar modelo DAE (COLLADA)</h2>
            <p className="modal-card__subtitle">
              Todo se procesa localmente en tu dispositivo, sin subir archivos ni usar internet.
            </p>
          </div>
          <button
            type="button"
            className="icon-close-btn"
            aria-label="Cerrar diálogo de importación"
            disabled={isLoading}
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div
          className={`dropzone ${isDragging ? 'is-dragging' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          <div className="dropzone__icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="36" height="36" fill="none">
              <path
                d="M12 16V4M12 4L7.5 8.5M12 4L16.5 8.5M4 16V18C4 19.1 4.9 20 6 20H18C19.1 20 20 19.1 20 18V16"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>
          <p className="dropzone__title">
            Arrastra aquí tu archivo <code>.dae</code> junto con sus texturas o carpeta completa
          </p>
          <p className="dropzone__hint">
            Compatible con exportaciones COLLADA de SketchUp (pulgadas, cm, mm o metros, Z_UP o Y_UP).
          </p>

          <div className="dropzone__actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={isLoading}
              onClick={() => fileInputRef.current?.click()}
            >
              Elegir archivos (.dae + texturas)
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              disabled={isLoading}
              onClick={() => folderInputRef.current?.click()}
            >
              Elegir carpeta exportada
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".dae,.png,.jpg,.jpeg,.webp,.gif,.bmp,.tga,.avif,.tif,.tiff"
            className="sr-only"
            onChange={handleFileChange}
          />

          <input
            ref={folderInputRef}
            type="file"
            multiple
            webkitdirectory=""
            className="sr-only"
            onChange={handleFileChange}
          />
        </div>

        {isLoading && progress && (
          <div className="load-progress" role="status" aria-live="polite">
            <div className="load-progress__row">
              <span>{progress.stage}</span>
              <strong>{progress.percent}%</strong>
            </div>
            <div className="load-progress__track">
              <div
                className="load-progress__bar"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="alert alert--error" role="alert">
            <strong>Error al importar:</strong> {errorMessage}
          </div>
        )}

        <div className="modal-card__footer">
          <button
            type="button"
            className="btn btn--ghost"
            disabled={isLoading}
            onClick={onLoadDemo}
          >
            Cargar modelo demo SketchUp offline
          </button>
          <span className="modal-card__note">
            Solo lectura: la geometría original nunca se modifica.
          </span>
        </div>
      </div>
    </div>
  );
};
