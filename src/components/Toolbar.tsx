import React from 'react';
import type { CameraMode, CameraPreset, InteractionMode } from '../types/model';

interface ToolbarProps {
  mode: InteractionMode;
  onModeChange: (mode: InteractionMode) => void;
  multiSelectEnabled: boolean;
  onToggleMultiSelect: () => void;
  measureDragEnabled: boolean;
  onToggleMeasureDrag: () => void;
  snapEnabled: boolean;
  onToggleSnap: () => void;
  cameraMode: CameraMode;
  onToggleCameraMode: () => void;
  placingStationaryPoint: boolean;
  onTogglePlacingStationaryPoint: () => void;
  onMoveStationaryToInterior: () => void;
  hiddenCount: number;
  onShowAll: () => void;
  gridVisible: boolean;
  onToggleGrid: () => void;
  shadowsEnabled: boolean;
  onToggleShadows: () => void;
  onFrameModel: () => void;
  onCameraPreset: (preset: CameraPreset) => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  mode,
  onModeChange,
  multiSelectEnabled,
  onToggleMultiSelect,
  measureDragEnabled,
  onToggleMeasureDrag,
  snapEnabled,
  onToggleSnap,
  cameraMode,
  onToggleCameraMode,
  placingStationaryPoint,
  onTogglePlacingStationaryPoint,
  onMoveStationaryToInterior,
  hiddenCount,
  onShowAll,
  gridVisible,
  onToggleGrid,
  shadowsEnabled,
  onToggleShadows,
  onFrameModel,
  onCameraPreset
}) => {
  return (
    <nav className="toolbar" aria-label="Herramientas del visor 3D">
      <div className="toolbar__group">
        <button
          type="button"
          className={`tool-btn ${mode === 'select' ? 'is-active' : ''}`}
          aria-pressed={mode === 'select'}
          title="Seleccionar objeto o grupo (S)"
          onClick={() => onModeChange('select')}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <path
              d="M5 3L19 10.5L12.5 12.8L10 19.5L5 3Z"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinejoin="round"
            />
          </svg>
          <span>Seleccionar</span>
        </button>

        {mode === 'select' && (
          <button
            type="button"
            className={`tool-btn ${multiSelectEnabled ? 'is-active-subtle' : ''}`}
            aria-pressed={multiSelectEnabled}
            title="Activar selección múltiple con toque o clic"
            onClick={onToggleMultiSelect}
          >
            <span>Multi</span>
          </button>
        )}

        <button
          type="button"
          className={`tool-btn ${mode === 'measure' ? 'is-active' : ''}`}
          aria-pressed={mode === 'measure'}
          title="Medición punto a punto con ajuste automático (M)"
          onClick={() => onModeChange('measure')}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <path
              d="M4 16L16 4L20 8L8 20L4 16Z"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
            <path
              d="M13 7L15 9M10 10L12 12M7 13L9 15"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>Medir</span>
        </button>

        {mode === 'measure' && (
          <button
            type="button"
            className={`tool-btn ${measureDragEnabled ? 'is-active-subtle' : ''}`}
            aria-pressed={measureDragEnabled}
            title="Arrastrar el dedo para proponer inicio y fin de medida"
            onClick={onToggleMeasureDrag}
          >
            <span>Arrastrar</span>
          </button>
        )}

        <button
          type="button"
          className={`tool-btn ${snapEnabled ? 'is-snap-on' : ''}`}
          aria-pressed={snapEnabled}
          title="Ajuste automático a esquinas, bordes, centros, ejes y caras"
          onClick={onToggleSnap}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.9" />
            <path
              d="M12 3V7M12 17V21M3 12H7M17 12H21"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
            />
          </svg>
          <span>Imán</span>
        </button>
      </div>

      <span className="toolbar__divider" aria-hidden="true" />

      <div className="toolbar__group">
        <button
          type="button"
          className={`tool-btn ${cameraMode === 'stationary' ? 'is-active' : ''}`}
          aria-pressed={cameraMode === 'stationary'}
          title="Vista estacionaria: girar desde un punto fijo hacia cualquier lado (V)"
          onClick={onToggleCameraMode}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M3 12C5.5 7.5 8.5 5.5 12 5.5C15.5 5.5 18.5 7.5 21 12C18.5 16.5 15.5 18.5 12 18.5C8.5 18.5 5.5 16.5 3 12Z"
              stroke="currentColor"
              strokeWidth="1.8"
            />
          </svg>
          <span>Estacionaria</span>
        </button>

        {cameraMode === 'stationary' && (
          <>
            <button
              type="button"
              className={`tool-btn ${placingStationaryPoint ? 'is-snap-on' : ''}`}
              aria-pressed={placingStationaryPoint}
              title="Toca una superficie para fijar el punto de cámara estacionaria"
              onClick={onTogglePlacingStationaryPoint}
            >
              <span>Fijar punto</span>
            </button>
            <button
              type="button"
              className="tool-btn tool-btn--compact"
              title="Ubicar cámara estacionaria en el centro del modelo"
              onClick={onMoveStationaryToInterior}
            >
              <span>Centro</span>
            </button>
          </>
        )}
      </div>

      {hiddenCount > 0 && (
        <>
          <span className="toolbar__divider" aria-hidden="true" />
          <button
            type="button"
            className="tool-btn is-warn-pill"
            title="Mostrar todos los elementos ocultos (Shift+H)"
            onClick={onShowAll}
          >
            <span>Mostrar ({hiddenCount})</span>
          </button>
        </>
      )}

      <span className="toolbar__divider" aria-hidden="true" />

      <div className="toolbar__group">
        <button
          type="button"
          className={`tool-btn ${gridVisible ? 'is-active-subtle' : ''}`}
          aria-pressed={gridVisible}
          title="Mostrar u ocultar cuadrícula de referencia (G)"
          onClick={onToggleGrid}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <path
              d="M4 9H20M4 15H20M9 4V20M15 4V20M4 4H20V20H4V4Z"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinejoin="round"
            />
          </svg>
          <span>Cuadrícula</span>
        </button>

        <button
          type="button"
          className={`tool-btn ${shadowsEnabled ? 'is-active-subtle' : ''}`}
          aria-pressed={shadowsEnabled}
          title="Activar o desactivar sombras suaves"
          onClick={onToggleShadows}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <circle cx="10" cy="10" r="5" stroke="currentColor" strokeWidth="1.8" />
            <path
              d="M14.5 14.5L20 20M12 17.5L17.5 12"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
          </svg>
          <span>Sombras</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          title="Encuadrar modelo completo (F)"
          onClick={onFrameModel}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
            <path
              d="M4 8V4H8M16 4H20V8M20 16V20H16M8 20H4V16"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
          <span>Encuadrar</span>
        </button>
      </div>

      <span className="toolbar__divider hide-mobile" aria-hidden="true" />

      <div className="toolbar__group hide-mobile" aria-label="Vistas rápidas">
        <button
          type="button"
          className="tool-btn tool-btn--compact"
          onClick={() => onCameraPreset('iso')}
        >
          Iso
        </button>
        <button
          type="button"
          className="tool-btn tool-btn--compact"
          onClick={() => onCameraPreset('top')}
        >
          Planta
        </button>
        <button
          type="button"
          className="tool-btn tool-btn--compact"
          onClick={() => onCameraPreset('front')}
        >
          Frente
        </button>
        <button
          type="button"
          className="tool-btn tool-btn--compact"
          onClick={() => onCameraPreset('right')}
        >
          Perfil
        </button>
      </div>
    </nav>
  );
};
