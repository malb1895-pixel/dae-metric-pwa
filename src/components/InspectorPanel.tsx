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
  activeMeasurement: MeasurementRecord | null;
  pendingPointA: [number, number, number] | null;
  onCancelPending: () => void;
  onClearMeasurement: () => void;
  onFocusMeasurement: (rec: MeasurementRecord) => void;
  expanded: boolean;
  onToggleExpanded: () => void;
}

const SNAP_TAG: Record<SnapType, string> = {
  vertex: 'Esquina',
  center: 'Centro',
  edge: 'Borde',
  axis: 'Eje',
  surface: 'Cara'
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
  activeMeasurement,
  pendingPointA,
  onCancelPending,
  onClearMeasurement,
  onFocusMeasurement,
  expanded,
  onToggleExpanded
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

  const collapsedSummary = titleSummary
    ? titleSummary
    : activeMeasurement
      ? `Medida: ${formatLength(activeMeasurement.distanceMeters, unit)}`
      : 'Información';

  return (
    <>
      {!expanded && (
        <button
          type="button"
          className="inspector-desktop-toggle"
          onClick={onToggleExpanded}
          aria-expanded={false}
          title="Expandir panel de información"
        >
          <span className="inspector-desktop-toggle__text">{collapsedSummary}</span>
          <span aria-hidden="true">◂</span>
        </button>
      )}

      <aside
        className={`inspector ${expanded ? 'is-expanded' : ''}`}
        aria-label="Panel de inspección, niveles y medición"
      >
        <div className="inspector__desktop-header">
          <span>Información</span>
          <button
            type="button"
            className="btn-link"
            onClick={onToggleExpanded}
            aria-expanded={expanded}
          >
            Contraer ▸
          </button>
        </div>

        <button
          type="button"
          className="inspector__mobile-handle"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
        >
          <span className="inspector__grabber" aria-hidden="true" />
          <span>
            {expanded
              ? 'Ocultar panel'
              : titleSummary
                ? titleSummary
                : activeMeasurement
                  ? `Medida: ${formatLength(activeMeasurement.distanceMeters, unit)}`
                  : 'Ver dimensiones y niveles'}
          </span>
          <span aria-hidden="true">{expanded ? '▾' : '▴'}</span>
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
          Medición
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
              <span className="measure-temp-note">
                Medida temporal (sin historial)
              </span>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                disabled={!activeMeasurement && !pendingPointA}
                onClick={onClearMeasurement}
              >
                Limpiar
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

            {!activeMeasurement ? (
              <div className="empty-card">
                <h3>Sin medición activa</h3>
                <p>
                  Activa <strong>Medir</strong> y arrastra el dedo (o haz clic en dos puntos) para obtener la distancia. Las medidas son temporales y no se guardan.
                </p>
              </div>
            ) : (
              <ul className="measure-list">
                <li key={activeMeasurement.id} className="measure-card">
                  <div className="measure-card__top">
                    <strong className="measure-card__value">
                      {formatLength(activeMeasurement.distanceMeters, unit)}
                    </strong>
                    <div className="measure-card__actions">
                      <button
                        type="button"
                        className="btn-link"
                        title="Centrar cámara en la medición"
                        onClick={() => onFocusMeasurement(activeMeasurement)}
                      >
                        Ver
                      </button>
                      <button
                        type="button"
                        className="btn-link btn-link--danger"
                        title="Limpiar medición"
                        onClick={onClearMeasurement}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  <div className="measure-card__meta">
                    <span>
                      Ajuste: {SNAP_TAG[activeMeasurement.snapA]} → {SNAP_TAG[activeMeasurement.snapB]}
                    </span>
                  </div>
                  <div className="measure-card__deltas">
                    <span>ΔX {formatLength(activeMeasurement.deltaX, unit)}</span>
                    <span>ΔY {formatLength(activeMeasurement.deltaY, unit)}</span>
                    <span>ΔZ {formatLength(activeMeasurement.deltaZ, unit)}</span>
                  </div>
                </li>
              </ul>
            )}
          </div>
        )}
      </div>
    </aside>
    </>
  );
};
