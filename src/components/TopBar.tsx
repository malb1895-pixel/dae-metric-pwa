import React from 'react';
import type { DaeAssetMetadata, DisplayUnit } from '../types/model';

interface TopBarProps {
  metadata: DaeAssetMetadata | null;
  unit: DisplayUnit;
  onUnitChange: (unit: DisplayUnit) => void;
  onOpenImport: () => void;
  historyCount: number;
  offlineReady: boolean;
  isOffline: boolean;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
}

const UNITS: DisplayUnit[] = ['m', 'cm', 'mm'];

export const TopBar: React.FC<TopBarProps> = ({
  metadata,
  unit,
  onUnitChange,
  onOpenImport,
  historyCount,
  offlineReady,
  isOffline,
  canInstallPwa,
  onInstallPwa
}) => {
  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="topbar__logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
            <path
              d="M12 2.5L20 7V17L12 21.5L4 17V7L12 2.5Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M4 7L12 11.5L20 7M12 11.5V21.5"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>
        </span>
        <div className="topbar__titles">
          <h1 className="topbar__title">DAE Metric Viewer</h1>
          <span className="topbar__subtitle">
            {metadata
              ? `${metadata.fileName}${metadata.isDemoModel ? ' (Demo)' : ''}`
              : 'Sin modelo cargado'}
          </span>
        </div>
      </div>

      <div className="topbar__badges">
        <span
          className="pill pill--readonly"
          title="Edición geométrica bloqueada: inspección y medición exclusivamente"
        >
          Solo lectura
        </span>

        <span
          className={`pill ${isOffline ? 'pill--offline' : offlineReady ? 'pill--ready' : 'pill--sync'}`}
          title={
            isOffline
              ? 'Sin conexión a internet: operando 100% desde caché local'
              : offlineReady
                ? 'Service Worker activo: aplicación lista para uso offline'
                : 'Preparando caché offline local…'
          }
        >
          {isOffline
            ? 'Sin red (Offline)'
            : offlineReady
              ? 'Offline listo'
              : 'Caché local'}
        </span>
      </div>

      <div className="topbar__actions">
        <div
          className="unit-switch"
          role="group"
          aria-label="Unidad de lectura métrica"
        >
          {UNITS.map((u) => (
            <button
              key={u}
              type="button"
              className={`unit-switch__btn ${unit === u ? 'is-active' : ''}`}
              aria-pressed={unit === u}
              onClick={() => onUnitChange(u)}
            >
              {u}
            </button>
          ))}
        </div>

        {canInstallPwa && (
          <button
            type="button"
            className="btn btn--secondary"
            onClick={onInstallPwa}
          >
            Instalar App
          </button>
        )}

        <button
          type="button"
          className="btn btn--primary"
          onClick={onOpenImport}
        >
          {historyCount > 0 ? `Importar / Historial (${historyCount})` : 'Importar DAE'}
        </button>
      </div>
    </header>
  );
};
