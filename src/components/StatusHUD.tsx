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
          <strong>Medición activa:</strong> Toca el segundo punto (B) · <kbd>Esc</kbd> cancela
        </span>
      ) : (
        <span>
          <strong>Modo Medición:</strong>{' '}
          {measureDragEnabled
            ? 'Arrastra el dedo (o Shift+arrastra / 2 clics) para proponer inicio y fin'
            : 'Toca dos puntos sobre el modelo'}{' '}
          · {snapEnabled ? 'Imán: esquinas, bordes, centros, ejes y caras' : 'Superficie libre'}
        </span>
      )}
    </div>
  );
};
