import React, { useState } from 'react';
import { formatLength, formatVolume } from '../core/units';
import type {
  DisplayUnit,
  MeasurementRecord,
  ModelLevelGroup,
  MultiSelectionMetrics,
  SnapType
} from '../types/model';

export type InspectorTab = 'properties' | 'levels' | 'measurements';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  unit: DisplayUnit;
  selectionMetrics: MultiSelectionMetrics | null;
  sameTagMatchCount: number;
  onSelectSameTag: (tag: string) => void;
  onHideSelected: () => void;
  onClearSelection: () => void;
  levels: ModelLevelGroup[];
  selectedUuids: Set<string>;
  hiddenUuids: Set<string>;
  multiSelectEnabled: boolean;
  onSelectByUuid: (uuid: string, additive: boolean) => void;
  onToggleHideUuid: (uuid: string) => void;
  onToggleLevelVisibility: (levelId: string) => void;
  onIsolateLevel: (levelId: string) => void;
  onIsolateSelected: () => void;
  onShowAll: () => void;
  measurements: MeasurementRecord[];
  accumulateMeasurements: boolean;
  onToggleAccumulate: (value: boolean) => void;
  pendingPointA: [number, number, number] | null;
  onCancelPending: () => void;
  onDeleteMeasurement: (id: string) => void;
  onClearMeasurements: () => void;
  onFocusMeasurement: (rec: MeasurementRecord) => void;
  mobileExpanded: boolean;
  onToggleMobileExpanded: () => void;
}

const SNAP_TAG: Record<SnapType, string> = {
  vertex: 'Vértice',
  edge: 'Arista',
  surface: 'Superficie'
};

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
  activeTab,
  onTabChange,
  unit,
  selectionMetrics,
  sameTagMatchCount,
  onSelectSameTag,
  onHideSelected,
  onClearSelection,
  levels,
  selectedUuids,
  hiddenUuids,
  multiSelectEnabled,
  onSelectByUuid,
  onToggleHideUuid,
  onToggleLevelVisibility,
  onIsolateLevel,
  onIsolateSelected,
  onShowAll,
  measurements,
  accumulateMeasurements,
  onToggleAccumulate,
  pendingPointA,
  onCancelPending,
  onDeleteMeasurement,
  onClearMeasurements,
  onFocusMeasurement,
  mobileExpanded,
  onToggleMobileExpanded
}) => {
  const [collapsedLevels, setCollapsedLevels] = useState<Set<string>>(
    () => new Set()
  );

  const toggleLevelCollapse = (levelId: string) => {
    setCollapsedLevels((prev) => {
      const next = new Set(prev);
      if (next.has(levelId)) next.delete(levelId);
      else next.add(levelId);
      return next;
    });
  };

  const titleSummary = selectionMetrics
    ? selectionMetrics.count === 1
      ? selectionMetrics.names[0]
      : `${selectionMetrics.count} elementos seleccionados`
    : null;

  return (
    <aside
      className={`inspector ${mobileExpanded ? 'is-mobile-expanded' : ''}`}
      aria-label="Panel de inspección, niveles y mediciones"
    >
      <button
        type="button"
        className="inspector__mobile-handle"
        onClick={onToggleMobileExpanded}
        aria-expanded={mobileExpanded}
      >
        <span className="inspector__grabber" aria-hidden="true" />
        <span>
          {mobileExpanded
            ? 'Ocultar panel'
            : titleSummary
              ? titleSummary
              : measurements.length > 0
                ? `Mediciones (${measurements.length})`
                : 'Ver dimensiones, niveles y medidas'}
        </span>
        <span aria-hidden="true">{mobileExpanded ? '▾' : '▴'}</span>
      </button>

      <div className="inspector__tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'properties'}
          className={`inspector__tab ${activeTab === 'properties' ? 'is-active' : ''}`}
          onClick={() => onTabChange('properties')}
        >
          Propiedades
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'levels'}
          className={`inspector__tab ${activeTab === 'levels' ? 'is-active' : ''}`}
          onClick={() => onTabChange('levels')}
        >
          Niveles ({levels.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'measurements'}
          className={`inspector__tab ${activeTab === 'measurements' ? 'is-active' : ''}`}
          onClick={() => onTabChange('measurements')}
        >
          Mediciones ({measurements.length})
        </button>
      </div>

      <div className="inspector__body">
        {activeTab === 'properties' && (
          <div className="panel-stack">
            {selectionMetrics ? (
              <section className="card" aria-label="Dimensiones y volumen">
                <div className="card__header">
                  <h3 title={titleSummary ?? ''}>{titleSummary}</h3>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={onClearSelection}
                  >
                    Deseleccionar
                  </button>
                </div>

                <div className="selection-actions">
                  {selectionMetrics.commonTag && (
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      onClick={() => onSelectSameTag(selectionMetrics.commonTag!)}
                    >
                      Misma etiqueta: {selectionMetrics.commonTag} ({sameTagMatchCount})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn--secondary btn--sm"
                    onClick={onHideSelected}
                  >
                    Ocultar
                  </button>
                </div>

                <div className="metric-block">
                  <h4>Dimensiones ({unit})</h4>
                  <div className="dims-grid">
                    <div className="dim-box">
                      <span>Ancho (X)</span>
                      <strong>{formatLength(selectionMetrics.widthMeters, unit)}</strong>
                    </div>
                    <div className="dim-box">
                      <span>Alto (Y)</span>
                      <strong>{formatLength(selectionMetrics.heightMeters, unit)}</strong>
                    </div>
                    <div className="dim-box">
                      <span>Fondo (Z)</span>
                      <strong>{formatLength(selectionMetrics.depthMeters, unit)}</strong>
                    </div>
                  </div>
                </div>

                <div className="metric-block">
                  <div className="metric-block__row">
                    <h4>
                      {selectionMetrics.count > 1 ? 'Volumen total' : 'Volumen'}
                    </h4>
                    <span
                      className={`method-badge method-badge--${selectionMetrics.volumeMethodSummary}`}
                    >
                      {selectionMetrics.volumeMethodSummary === 'closed_mesh'
                        ? 'Geometría cerrada'
                        : selectionMetrics.volumeMethodSummary === 'mixed'
                          ? 'Mixto'
                          : 'Caja envolvente'}
                    </span>
                  </div>
                  <div className="metric-highlight">
                    <strong>{formatVolume(selectionMetrics.totalVolumeM3, unit)}</strong>
                  </div>
                </div>
              </section>
            ) : (
              <section className="empty-card">
                <h3>Ningún elemento seleccionado</h3>
                <p>
                  Toca o haz clic en cualquier elemento del modelo (o activa <strong>Multi</strong> para seleccionar varios) y verás sus <strong>dimensiones</strong> y <strong>volumen</strong>.
                </p>
              </section>
            )}
          </div>
        )}

        {activeTab === 'levels' && (
          <div className="panel-stack">
            <div className="levels-toolbar">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={selectedUuids.size === 0}
                onClick={onIsolateSelected}
              >
                Ver solo seleccionados
              </button>
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={hiddenUuids.size === 0}
                onClick={onShowAll}
              >
                Mostrar todos
              </button>
            </div>

            {levels.length === 0 ? (
              <div className="empty-card">
                <h3>Sin niveles detectados</h3>
                <p>Importa un archivo .dae para listar sus niveles y objetos.</p>
              </div>
            ) : (
              <div className="levels-list">
                {levels.map((lvl) => {
                  const isCollapsed = collapsedLevels.has(lvl.id);
                  const visibleCount = lvl.objects.filter(
                    (o) => !hiddenUuids.has(o.uuid)
                  ).length;
                  const allHidden = visibleCount === 0;

                  return (
                    <section key={lvl.id} className="level-card">
                      <div className="level-card__header">
                        <button
                          type="button"
                          className="tree-item__toggle"
                          aria-label={
                            isCollapsed ? 'Expandir nivel' : 'Contraer nivel'
                          }
                          onClick={() => toggleLevelCollapse(lvl.id)}
                        >
                          {isCollapsed ? '▸' : '▾'}
                        </button>

                        <button
                          type="button"
                          className="level-card__title"
                          onClick={() => toggleLevelCollapse(lvl.id)}
                        >
                          <strong>{lvl.name}</strong>
                          <span>
                            {visibleCount}/{lvl.objects.length}
                          </span>
                        </button>

                        <div className="level-card__actions">
                          <button
                            type="button"
                            className="btn-link"
                            title="Ver únicamente este nivel"
                            onClick={() => onIsolateLevel(lvl.id)}
                          >
                            Solo
                          </button>
                          <button
                            type="button"
                            className={`eye-btn ${allHidden ? 'is-off' : ''}`}
                            title={
                              allHidden
                                ? 'Mostrar elementos del nivel'
                                : 'Ocultar elementos del nivel'
                            }
                            onClick={() => onToggleLevelVisibility(lvl.id)}
                          >
                            {allHidden ? 'Oculto' : 'Visible'}
                          </button>
                        </div>
                      </div>

                      {!isCollapsed && (
                        <ul className="level-objects">
                          {lvl.objects.map((obj) => {
                            const isHidden = hiddenUuids.has(obj.uuid);
                            const isSelected = selectedUuids.has(obj.uuid);
                            return (
                              <li
                                key={obj.uuid}
                                className={`level-object ${isSelected ? 'is-selected' : ''} ${isHidden ? 'is-hidden-item' : ''}`}
                              >
                                <button
                                  type="button"
                                  className="level-object__name"
                                  onClick={(e) =>
                                    onSelectByUuid(
                                      obj.uuid,
                                      multiSelectEnabled ||
                                        e.ctrlKey ||
                                        e.metaKey ||
                                        e.shiftKey
                                    )
                                  }
                                >
                                  {obj.name}
                                </button>

                                <button
                                  type="button"
                                  className="tag-chip"
                                  title={`Seleccionar todos con etiqueta ${obj.tag}`}
                                  onClick={() => onSelectSameTag(obj.tag)}
                                >
                                  {obj.tag}
                                </button>

                                <button
                                  type="button"
                                  className={`eye-btn ${isHidden ? 'is-off' : ''}`}
                                  title={
                                    isHidden
                                      ? 'Mostrar elemento'
                                      : 'Ocultar elemento'
                                  }
                                  onClick={() => onToggleHideUuid(obj.uuid)}
                                >
                                  {isHidden ? 'Ver' : 'Ocultar'}
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </section>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'measurements' && (
          <div className="panel-stack">
            <div className="measure-controls">
              <label className="toggle-row">
                <input
                  type="checkbox"
                  checked={accumulateMeasurements}
                  onChange={(e) => onToggleAccumulate(e.target.checked)}
                />
                <span>Acumular lecturas</span>
              </label>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={measurements.length === 0 && !pendingPointA}
                onClick={onClearMeasurements}
              >
                Limpiar todo
              </button>
            </div>

            {pendingPointA && (
              <div className="alert alert--info">
                <div>
                  <strong>Punto A fijado.</strong> Selecciona el Punto B sobre el modelo para completar la distancia.
                </div>
                <button
                  type="button"
                  className="btn-link"
                  onClick={onCancelPending}
                >
                  Cancelar
                </button>
              </div>
            )}

            {measurements.length === 0 ? (
              <div className="empty-card">
                <h3>Sin mediciones registradas</h3>
                <p>
                  Activa <strong>Medir</strong> y arrastra el dedo (o haz clic en dos puntos) sobre el modelo para obtener la distancia exacta.
                </p>
              </div>
            ) : (
              <ul className="measure-list">
                {measurements.map((m) => (
                  <li key={m.id} className="measure-card">
                    <div className="measure-card__top">
                      <span className="measure-card__badge">{m.label}</span>
                      <strong className="measure-card__value">
                        {formatLength(m.distanceMeters, unit)}
                      </strong>
                      <div className="measure-card__actions">
                        <button
                          type="button"
                          className="btn-link"
                          title="Centrar cámara en la medición"
                          onClick={() => onFocusMeasurement(m)}
                        >
                          Ver
                        </button>
                        <button
                          type="button"
                          className="btn-link btn-link--danger"
                          title="Eliminar esta lectura"
                          onClick={() => onDeleteMeasurement(m.id)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                    <div className="measure-card__meta">
                      <span>
                        Ajuste: {SNAP_TAG[m.snapA]} → {SNAP_TAG[m.snapB]}
                      </span>
                    </div>
                    <div className="measure-card__deltas">
                      <span>ΔX {formatLength(m.deltaX, unit)}</span>
                      <span>ΔY {formatLength(m.deltaY, unit)}</span>
                      <span>ΔZ {formatLength(m.deltaZ, unit)}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
