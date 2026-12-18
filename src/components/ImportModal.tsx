import React, { useRef, useState } from 'react';
import { extractDroppedFiles, normalizeFileList } from '../core/fileIntake';
import { formatFileSize } from '../core/units';
import type {
  LoadProgress,
  LocalFileEntry,
  SavedModelSummary
} from '../types/model';

interface ImportModalProps {
  isOpen: boolean;
  isLoading: boolean;
  progress: LoadProgress | null;
  errorMessage: string | null;
  history: SavedModelSummary[];
  activeHistoryId: string | null;
  onClose: () => void;
  onImportFiles: (entries: LocalFileEntry[]) => void;
  onOpenFromHistory: (id: string) => void;
  onDeleteFromHistory: (id: string) => void;
  onClearHistory: () => void;
  onLoadDemo: () => void;
}

function formatDateShort(ts: number): string {
  return new Intl.DateTimeFormat('es-ES', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(ts));
}

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  isLoading,
  progress,
  errorMessage,
  history,
  activeHistoryId,
  onClose,
  onImportFiles,
  onOpenFromHistory,
  onDeleteFromHistory,
  onClearHistory,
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
      <div className="modal-card modal-card--scrollable">
        <div className="modal-card__header">
          <div>
            <h2 id="import-modal-title">Importar e historial local (DAE)</h2>
            <p className="modal-card__subtitle">
              Los archivos importados se guardan en el historial offline del navegador para abrirlos sin volver a seleccionarlos.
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
            <svg viewBox="0 0 24 24" width="32" height="32" fill="none">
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
            Arrastra tu archivo <code>.dae</code> con sus texturas o carpeta completa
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

        {history.length > 0 && (
          <section className="history-section" aria-label="Historial local de modelos">
            <div className="history-section__header">
              <h3>Historial guardado ({history.length})</h3>
              <button
                type="button"
                className="btn-link btn-link--danger"
                disabled={isLoading}
                onClick={onClearHistory}
              >
                Limpiar historial
              </button>
            </div>

            <ul className="history-list">
              {history.map((item) => {
                const isActive = item.id === activeHistoryId;
                return (
                  <li
                    key={item.id}
                    className={`history-item ${isActive ? 'is-active' : ''}`}
                  >
                    <div className="history-item__info">
                      <strong title={item.fileName}>{item.fileName}</strong>
                      <span>
                        {formatFileSize(item.fileSizeBytes)} · {item.textureCount} texturas ·{' '}
                        {formatDateShort(item.lastOpenedAt)}
                      </span>
                    </div>
                    <div className="history-item__actions">
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        disabled={isLoading}
                        onClick={() => onOpenFromHistory(item.id)}
                      >
                        {isActive ? 'Recargar' : 'Abrir'}
                      </button>
                      <button
                        type="button"
                        className="btn-link btn-link--danger"
                        title="Eliminar del historial"
                        disabled={isLoading}
                        onClick={() => onDeleteFromHistory(item.id)}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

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
