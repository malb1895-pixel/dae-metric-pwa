import React, { useState } from 'react';
import {
  formatArea,
  formatFileSize,
  formatLength,
  formatVolume
} from '../core/units';
import type {
  DaeAssetMetadata,
  DisplayUnit,
  GeometryMetrics,
  MeasurementRecord,
  SceneNodeInfo,
  SnapType
} from '../types/model';

export type InspectorTab = 'properties' | 'measurements' | 'tree';

interface InspectorPanelProps {
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  metadata: DaeAssetMetadata | null;
  unit: DisplayUnit;
  selectedMetrics: GeometryMetrics | null;
  selectionAncestors: Array<{ uuid: string; name: string; nodeType: 'mesh' | 'group' }>;
  onSelectByUuid: (uuid: string) => void;
  onClearSelection: () => void;
  measurements: MeasurementRecord[];
  accumulateMeasurements: boolean;
  onToggleAccumulate: (value: boolean) => void;
  pendingPointA: [number, number, number] | null;
  onCancelPending: () => void;
  onDeleteMeasurement: (id: string) => void;
  onClearMeasurements: () => void;
  onFocusMeasurement: (rec: MeasurementRecord) => void;
  sceneTree: SceneNodeInfo | null;
  selectedUuid: string | null;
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
  metadata,
  unit,
  selectedMetrics,
  selectionAncestors,
  onSelectByUuid,
  onClearSelection,
  measurements,
  accumulateMeasurements,
  onToggleAccumulate,
  pendingPointA,
  onCancelPending,
  onDeleteMeasurement,
  onClearMeasurements,
  onFocusMeasurement,
  sceneTree,
  selectedUuid,
  mobileExpanded,
  onToggleMobileExpanded
}) => {
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(() => new Set());

  const toggleNode = (uuid: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) next.delete(uuid);
      else next.add(uuid);
      return next;
    });
  };

  const renderTree = (node: SceneNodeInfo, depth = 0): React.ReactNode => {
    const hasChildren = node.children.length > 0;
    const isCollapsed = collapsedNodes.has(node.uuid);
    const isSelected = selectedUuid === node.uuid;

    return (
      <div key={node.uuid} className="tree-branch">
        <div
          className={`tree-item ${isSelected ? 'is-selected' : ''}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              className="tree-item__toggle"
              aria-label={isCollapsed ? 'Expandir grupo' : 'Contraer grupo'}
              onClick={() => toggleNode(node.uuid)}
            >
              {isCollapsed ? '▸' : '▾'}
            </button>
          ) : (
            <span className="tree-item__spacer" aria-hidden="true">
              •
            </span>
          )}

          <button
            type="button"
            className="tree-item__select"
            onClick={() => onSelectByUuid(node.uuid)}
          >
            <span className={`node-badge node-badge--${node.nodeType}`}>
              {node.nodeType === 'root'
                ? 'DAE'
                : node.nodeType === 'group'
                  ? 'Grp'
                  : 'Malla'}
            </span>
            <span className="tree-item__name">{node.name}</span>
          </button>
        </div>

        {hasChildren &&
          !isCollapsed &&
          node.children.map((child) => renderTree(child, depth + 1))}
      </div>
    );
  };

  return (
    <aside
      className={`inspector ${mobileExpanded ? 'is-mobile-expanded' : ''}`}
      aria-label="Panel de inspección y mediciones"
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
            ? 'Ocultar panel de características'
            : selectedMetrics
              ? `Inspección: ${selectedMetrics.name}`
              : measurements.length > 0
                ? `Mediciones (${measurements.length})`
                : 'Ver propiedades y mediciones'}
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
          aria-selected={activeTab === 'measurements'}
          className={`inspector__tab ${activeTab === 'measurements' ? 'is-active' : ''}`}
          onClick={() => onTabChange('measurements')}
        >
          Mediciones ({measurements.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tree'}
          className={`inspector__tab ${activeTab === 'tree' ? 'is-active' : ''}`}
          onClick={() => onTabChange('tree')}
        >
          Árbol
        </button>
      </div>

      <div className="inspector__body">
        {activeTab === 'properties' && (
          <div className="panel-stack">
            {metadata && (
              <section className="card" aria-label="Validación de escala DAE">
                <div className="card__header">
                  <h3>Archivo y escala DAE</h3>
                  <span
                    className={`status-dot status-dot--${
                      metadata.unitStatus === 'valid' ? 'ok' : 'warn'
                    }`}
                  >
                    {metadata.unitStatus === 'valid' ? 'Validada' : 'Predeterminada'}
                  </span>
                </div>
                <p className="meta-note">{metadata.unitMessage}</p>
                <dl className="kv-grid">
                  <div>
                    <dt>Eje vertical</dt>
                    <dd>{metadata.upAxis}</dd>
                  </div>
                  <div>
                    <dt>Tamaño</dt>
                    <dd>{formatFileSize(metadata.fileSizeBytes)}</dd>
                  </div>
                  <div>
                    <dt>Texturas</dt>
                    <dd>{metadata.resolvedTextureCount} cargadas</dd>
                  </div>
                  <div>
                    <dt>Origen</dt>
                    <dd>{metadata.authoringTool || 'COLLADA'}</dd>
                  </div>
                </dl>

                {metadata.missingTextures.length > 0 && (
                  <div className="alert alert--warn">
                    <strong>Texturas no adjuntadas ({metadata.missingTextures.length}):</strong>{' '}
                    {metadata.missingTextures.slice(0, 4).join(', ')}
                    {metadata.missingTextures.length > 4 ? '…' : ''}. Se aplicó material neutro offline.
                  </div>
                )}
              </section>
            )}

            {selectedMetrics ? (
              <section className="card" aria-label="Características del elemento seleccionado">
                <div className="card__header">
                  <div className="selected-heading">
                    <span className={`node-badge node-badge--${selectedMetrics.nodeType}`}>
                      {selectedMetrics.nodeType === 'group' ? 'Grupo' : 'Malla'}
                    </span>
                    <h3 title={selectedMetrics.name}>{selectedMetrics.name}</h3>
                  </div>
                  <button
                    type="button"
                    className="btn-link"
                    onClick={onClearSelection}
                  >
                    Deseleccionar
                  </button>
                </div>

                {selectionAncestors.length > 1 && (
                  <div className="ancestors-bar" aria-label="Jerarquía del elemento">
                    <span className="ancestors-bar__label">Nivel:</span>
                    {selectionAncestors.map((anc) => (
                      <button
                        key={anc.uuid}
                        type="button"
                        className={`ancestor-chip ${anc.uuid === selectedMetrics.uuid ? 'is-current' : ''}`}
                        onClick={() => onSelectByUuid(anc.uuid)}
                      >
                        {anc.name}
                      </button>
                    ))}
                  </div>
                )}

                <div className="metric-block">
                  <h4>Dimensiones ({unit})</h4>
                  <div className="dims-grid">
                    <div className="dim-box">
                      <span>Ancho (X)</span>
                      <strong>{formatLength(selectedMetrics.widthMeters, unit)}</strong>
                    </div>
                    <div className="dim-box">
                      <span>Alto (Y)</span>
                      <strong>{formatLength(selectedMetrics.heightMeters, unit)}</strong>
                    </div>
                    <div className="dim-box">
                      <span>Fondo (Z)</span>
                      <strong>{formatLength(selectedMetrics.depthMeters, unit)}</strong>
                    </div>
                  </div>
                </div>

                <div className="metric-block">
                  <h4>Área superficial aproximada</h4>
                  <div className="metric-highlight">
                    <strong>{formatArea(selectedMetrics.surfaceAreaM2, unit)}</strong>
                    <span>
                      {selectedMetrics.triangleCount.toLocaleString('es-ES')} triángulos ·{' '}
                      {selectedMetrics.meshCount}{' '}
                      {selectedMetrics.meshCount === 1 ? 'malla' : 'mallas'}
                    </span>
                  </div>
                </div>

                <div className="metric-block">
                  <div className="metric-block__row">
                    <h4>Volumen calculado</h4>
                    <span
                      className={`method-badge method-badge--${selectedMetrics.volumeMethod}`}
                    >
                      {selectedMetrics.volumeMethod === 'closed_mesh'
                        ? 'Geometría cerrada'
                        : 'Caja envolvente'}
                    </span>
                  </div>
                  <div className="metric-highlight">
                    <strong>{formatVolume(selectedMetrics.volumeM3, unit)}</strong>
                    <span className="method-label">{selectedMetrics.volumeMethodLabel}</span>
                  </div>
                  <p className="method-detail">{selectedMetrics.volumeMethodDetail}</p>
                </div>

                <dl className="kv-grid kv-grid--compact">
                  <div>
                    <dt>Identificador</dt>
                    <dd>{selectedMetrics.id}</dd>
                  </div>
                  <div>
                    <dt>Vértices únicos</dt>
                    <dd>{selectedMetrics.vertexCount.toLocaleString('es-ES')}</dd>
                  </div>
                </dl>
              </section>
            ) : (
              <section className="empty-card">
                <h3>Ningún objeto seleccionado</h3>
                <p>
                  Toca o haz clic sobre cualquier objeto, muro o grupo del modelo 3D (o elígelo en la pestaña <strong>Árbol</strong>) para inspeccionar sus dimensiones, área superficial y volumen sin modificar el modelo.
                </p>
              </section>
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
                  Activa la herramienta <strong>Medir</strong> y selecciona dos puntos sobre esquinas, aristas o superficies del modelo para obtener la distancia exacta.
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

        {activeTab === 'tree' && (
          <div className="panel-stack">
            {sceneTree ? (
              <div className="tree-container" role="tree">
                {renderTree(sceneTree)}
              </div>
            ) : (
              <div className="empty-card">
                <h3>Árbol vacío</h3>
                <p>Importa un archivo .dae para explorar sus grupos y mallas.</p>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
