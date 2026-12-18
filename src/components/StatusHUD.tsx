import React from 'react';
import type { InteractionMode } from '../types/model';

interface StatusHUDProps {
  mode: InteractionMode;
  snapEnabled: boolean;
  hasPendingPointA: boolean;
}

export const StatusHUD: React.FC<StatusHUDProps> = ({
  mode,
  snapEnabled,
  hasPendingPointA
}) => {
  return (
    <div className="status-hud" aria-live="polite">
      {mode === 'select' ? (
        <span>
          <strong>Modo Selección:</strong> Toca o haz clic para inspeccionar · Arrastra para rotar · Pellizca o rueda para zoom
        </span>
      ) : hasPendingPointA ? (
        <span>
          <strong>Medición activa:</strong> Toca el segundo punto (B) para calcular la distancia · <kbd>Esc</kbd> cancela
        </span>
      ) : (
        <span>
          <strong>Modo Medición:</strong> Toca el primer punto (A) ·{' '}
          {snapEnabled
            ? 'Imán activo (Vértices, Aristas, Superficie)'
            : 'Imán desactivado (Superficie libre)'}
        </span>
      )}
    </div>
  );
};
