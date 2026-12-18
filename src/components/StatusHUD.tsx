import React from 'react';
import type { CameraMode, InteractionMode } from '../types/model';

interface StatusHUDProps {
  mode: InteractionMode;
  cameraMode: CameraMode;
  placingStationaryPoint: boolean;
  multiSelectEnabled: boolean;
  measureDragEnabled: boolean;
  snapEnabled: boolean;
  hasPendingPointA: boolean;
}

export const StatusHUD: React.FC<StatusHUDProps> = ({
  mode,
  cameraMode,
  placingStationaryPoint,
  multiSelectEnabled,
  measureDragEnabled,
  snapEnabled,
  hasPendingPointA
}) => {
  return (
    <div className="status-hud" aria-live="polite">
      {placingStationaryPoint ? (
        <span>
          <strong>Fijar vista estacionaria:</strong> Toca cualquier piso o superficie para ubicar el punto fijo
        </span>
      ) : cameraMode === 'stationary' && mode === 'select' ? (
        <span>
          <strong>Vista estacionaria:</strong> Arrastra para girar 360° desde este punto · Pellizca/rueda para zoom
        </span>
      ) : mode === 'select' ? (
        <span>
          <strong>Modo Selección{multiSelectEnabled ? ' múltiple' : ''}:</strong> Toca para elegir · Ctrl/Multi para sumar elementos
        </span>
      ) : hasPendingPointA ? (
        <span>
          <strong>Medición (Paso 2/2):</strong> Arrastra el dedo (o toca) para ubicar el punto final · <kbd>Esc</kbd> cancela
        </span>
      ) : (
        <span>
          <strong>Medición (Paso 1/2):</strong>{' '}
          {measureDragEnabled
            ? 'Arrastra el dedo para ubicar el punto inicial y suelta; luego arrastra al punto final'
            : 'Toca dos puntos sobre el modelo'}{' '}
          · {snapEnabled ? 'Imán: esquinas, bordes, centros, ejes y caras' : 'Superficie libre'}
        </span>
      )}
    </div>
  );
};
