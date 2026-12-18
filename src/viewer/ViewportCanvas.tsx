import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { formatLengthCompact } from '../core/units';
import type {
  CameraPreset,
  DisplayUnit,
  InteractionMode,
  MeasurementRecord,
  ProjectedLabel,
  SnapResult,
  SnapType
} from '../types/model';
import { ViewerEngine } from './ViewerEngine';

export interface ViewportCanvasHandle {
  frameModel: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  focusOnPoint: (point: [number, number, number]) => void;
}

interface ViewportCanvasProps {
  modelRoot: THREE.Object3D | null;
  selectedObject: THREE.Object3D | null;
  mode: InteractionMode;
  snapEnabled: boolean;
  gridVisible: boolean;
  shadowsEnabled: boolean;
  unit: DisplayUnit;
  measurements: MeasurementRecord[];
  pendingPointA: [number, number, number] | null;
  onSelectObject: (obj: THREE.Object3D | null) => void;
  onMeasureTap: (snap: SnapResult | null) => void;
}

const SNAP_LABELS: Record<SnapType, string> = {
  vertex: 'Vértice',
  edge: 'Arista',
  surface: 'Superficie'
};

export const ViewportCanvas = React.forwardRef<
  ViewportCanvasHandle,
  ViewportCanvasProps
>(function ViewportCanvas(
  {
    modelRoot,
    selectedObject,
    mode,
    snapEnabled,
    gridVisible,
    shadowsEnabled,
    unit,
    measurements,
    pendingPointA,
    onSelectObject,
    onMeasureTap
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ViewerEngine | null>(null);
  const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);
  const [hoverSnap, setHoverSnap] = useState<SnapResult | null>(null);
  const [hoverScreen, setHoverScreen] = useState<{ x: number; y: number } | null>(
    null
  );
  const [webglError, setWebglError] = useState<string | null>(null);

  // Latest callbacks/props in refs for event handlers
  const modeRef = useRef(mode);
  const snapRef = useRef(snapEnabled);
  const onSelectRef = useRef(onSelectObject);
  const onMeasureTapRef = useRef(onMeasureTap);

  modeRef.current = mode;
  snapRef.current = snapEnabled;
  onSelectRef.current = onSelectObject;
  onMeasureTapRef.current = onMeasureTap;

  useImperativeHandle(ref, () => ({
    frameModel: () => engineRef.current?.frameModel(),
    setCameraPreset: (preset) => engineRef.current?.setCameraPreset(preset),
    focusOnPoint: (point) => engineRef.current?.focusOnPoint(point)
  }));

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    try {
      const engine = new ViewerEngine(el, {
        onProjectedLabels: (labels) => setProjectedLabels(labels)
      });
      engineRef.current = engine;
      setWebglError(null);
      return () => {
        engine.dispose();
        engineRef.current = null;
      };
    } catch (err) {
      setWebglError(
        err instanceof Error
          ? err.message
          : 'No se pudo inicializar el contexto gráfico WebGL.'
      );
      return undefined;
    }
  }, []);

  useEffect(() => {
    engineRef.current?.setModel(modelRoot);
  }, [modelRoot]);

  useEffect(() => {
    engineRef.current?.setSelectedObject(selectedObject);
  }, [selectedObject]);

  useEffect(() => {
    engineRef.current?.setGridVisible(gridVisible);
  }, [gridVisible]);

  useEffect(() => {
    engineRef.current?.setShadowsEnabled(shadowsEnabled);
  }, [shadowsEnabled]);

  useEffect(() => {
    engineRef.current?.setMeasurements(measurements);
  }, [measurements]);

  useEffect(() => {
    engineRef.current?.setPendingPointA(pendingPointA);
  }, [pendingPointA]);

  useEffect(() => {
    if (mode !== 'measure') {
      setHoverSnap(null);
      setHoverScreen(null);
      engineRef.current?.setHoverSnap(null);
    }
  }, [mode]);

  // Pointer tracking for clean distinction between orbit/pinch and tap/click
  const activePointers = useRef(
    new Map<number, { startX: number; startY: number; moved: boolean }>()
  );
  const wasMultiTouch = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      moved: false
    });
    if (activePointers.current.size > 1) {
      wasMultiTouch.current = true;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const tracked = activePointers.current.get(e.pointerId);
    if (tracked) {
      const dist = Math.hypot(
        e.clientX - tracked.startX,
        e.clientY - tracked.startY
      );
      if (dist > 7) tracked.moved = true;
    }

    const engine = engineRef.current;
    if (!engine || modeRef.current !== 'measure' || activePointers.current.size > 1) {
      return;
    }

    if (e.pointerType === 'mouse') {
      const snap = engine.snapAtClientPos(e.clientX, e.clientY, snapRef.current);
      setHoverSnap(snap);
      engine.setHoverSnap(snap);
      if (snap && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setHoverScreen({ x: e.clientX - rect.left, y: e.clientY - rect.top });
      } else {
        setHoverScreen(null);
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const tracked = activePointers.current.get(e.pointerId);
    activePointers.current.delete(e.pointerId);

    const remaining = activePointers.current.size;
    const isSingleTap =
      tracked && !tracked.moved && !wasMultiTouch.current && remaining === 0;

    if (remaining === 0) {
      wasMultiTouch.current = false;
    }

    if (!isSingleTap || !engineRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (modeRef.current === 'select') {
      const hit = engineRef.current.raycastMesh(e.clientX, e.clientY);
      onSelectRef.current(hit ? hit.object : null);
    } else {
      const snap = engineRef.current.snapAtClientPos(
        e.clientX,
        e.clientY,
        snapRef.current
      );
      onMeasureTapRef.current(snap);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    if (activePointers.current.size === 0) {
      wasMultiTouch.current = false;
    }
  };

  const handlePointerLeave = () => {
    if (modeRef.current === 'measure') {
      setHoverSnap(null);
      setHoverScreen(null);
      engineRef.current?.setHoverSnap(null);
    }
  };

  const previewDistanceMeters =
    pendingPointA && hoverSnap
      ? Math.hypot(
          hoverSnap.point[0] - pendingPointA[0],
          hoverSnap.point[1] - pendingPointA[1],
          hoverSnap.point[2] - pendingPointA[2]
        )
      : null;

  return (
    <div
      className={`viewport-wrapper ${mode === 'measure' ? 'cursor-crosshair' : 'cursor-grab'}`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
    >
      <div
        ref={containerRef}
        className="viewport-canvas-host"
        aria-label="Visor 3D interactivo de solo lectura"
      />

      {webglError && (
        <div className="viewport-error" role="alert">
          <strong>Error gráfico 3D</strong>
          <p>{webglError}</p>
        </div>
      )}

      {/* Projected 3D measurement badges */}
      <div className="viewport-labels-layer" aria-hidden="true">
        {projectedLabels.map((lbl) => {
          if (!lbl.visible) return null;
          if (lbl.id === '__preview__' && previewDistanceMeters !== null) {
            return (
              <div
                key="__preview__"
                className="measure-pill measure-pill--preview"
                style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
              >
                {formatLengthCompact(previewDistanceMeters, unit)}
              </div>
            );
          }
          const rec = measurements.find((m) => m.id === lbl.id);
          if (!rec) return null;
          return (
            <div
              key={rec.id}
              className="measure-pill"
              style={{ left: `${lbl.x}px`, top: `${lbl.y}px` }}
            >
              <span className="measure-pill__tag">{rec.label}</span>
              <span>{formatLengthCompact(rec.distanceMeters, unit)}</span>
            </div>
          );
        })}

        {mode === 'measure' && hoverSnap && hoverScreen && (
          <div
            className={`snap-badge snap-badge--${hoverSnap.type}`}
            style={{ left: `${hoverScreen.x}px`, top: `${hoverScreen.y - 26}px` }}
          >
            {SNAP_LABELS[hoverSnap.type]}
          </div>
        )}
      </div>
    </div>
  );
});
