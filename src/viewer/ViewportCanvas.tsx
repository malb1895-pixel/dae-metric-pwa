import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { formatLengthCompact } from '../core/units';
import type {
  CameraMode,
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
  setStationaryPosition: (point: [number, number, number]) => void;
  moveStationaryToInterior: () => void;
}

interface ViewportCanvasProps {
  modelRoot: THREE.Object3D | null;
  selectedObjects: THREE.Object3D[];
  hiddenUuids: Set<string>;
  mode: InteractionMode;
  cameraMode: CameraMode;
  placingStationaryPoint: boolean;
  multiSelectEnabled: boolean;
  measureDragEnabled: boolean;
  snapEnabled: boolean;
  gridVisible: boolean;
  shadowsEnabled: boolean;
  unit: DisplayUnit;
  measurements: MeasurementRecord[];
  pendingPointA: [number, number, number] | null;
  onSelectObject: (obj: THREE.Object3D | null, additive: boolean) => void;
  onMeasureTap: (snap: SnapResult | null) => void;
  onCompleteMeasurement: (start: SnapResult, end: SnapResult) => void;
  onPlaceStationaryPoint: (point: [number, number, number]) => void;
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
    selectedObjects,
    hiddenUuids,
    mode,
    cameraMode,
    placingStationaryPoint,
    multiSelectEnabled,
    measureDragEnabled,
    snapEnabled,
    gridVisible,
    shadowsEnabled,
    unit,
    measurements,
    pendingPointA,
    onSelectObject,
    onMeasureTap,
    onCompleteMeasurement,
    onPlaceStationaryPoint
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
  const [proposedStart, setProposedStart] = useState<SnapResult | null>(null);
  const [proposedEnd, setProposedEnd] = useState<SnapResult | null>(null);
  const [dragBadgeText, setDragBadgeText] = useState<string | null>(null);
  const [dragBadgePos, setDragBadgePos] = useState<{ x: number; y: number } | null>(
    null
  );
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef(mode);
  const cameraModeRef = useRef(cameraMode);
  const placingRef = useRef(placingStationaryPoint);
  const multiRef = useRef(multiSelectEnabled);
  const measureDragRef = useRef(measureDragEnabled);
  const snapRef = useRef(snapEnabled);
  const unitRef = useRef(unit);
  const onSelectRef = useRef(onSelectObject);
  const onMeasureTapRef = useRef(onMeasureTap);
  const onCompleteMeasurementRef = useRef(onCompleteMeasurement);
  const onPlaceStationaryRef = useRef(onPlaceStationaryPoint);

  modeRef.current = mode;
  cameraModeRef.current = cameraMode;
  placingRef.current = placingStationaryPoint;
  multiRef.current = multiSelectEnabled;
  measureDragRef.current = measureDragEnabled;
  snapRef.current = snapEnabled;
  unitRef.current = unit;
  onSelectRef.current = onSelectObject;
  onMeasureTapRef.current = onMeasureTap;
  onCompleteMeasurementRef.current = onCompleteMeasurement;
  onPlaceStationaryRef.current = onPlaceStationaryPoint;

  useImperativeHandle(ref, () => ({
    frameModel: () => engineRef.current?.frameModel(),
    setCameraPreset: (preset) => engineRef.current?.setCameraPreset(preset),
    focusOnPoint: (point) => engineRef.current?.focusOnPoint(point),
    setStationaryPosition: (point) =>
      engineRef.current?.setStationaryPosition(point),
    moveStationaryToInterior: () =>
      engineRef.current?.moveStationaryToInterior()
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
    engineRef.current?.setHiddenUuids(hiddenUuids);
    engineRef.current?.setSelectedObjects(selectedObjects);
  }, [hiddenUuids, selectedObjects]);

  useEffect(() => {
    engineRef.current?.setCameraMode(cameraMode);
  }, [cameraMode]);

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
      setProposedStart(null);
      setProposedEnd(null);
      setDragBadgeText(null);
      setDragBadgePos(null);
      engineRef.current?.setHoverSnap(null);
      engineRef.current?.setProposedMeasurement(null, null);
      engineRef.current?.setControlsEnabled(true);
    }
  }, [mode]);

  const activePointers = useRef(
    new Map<
      number,
      { startX: number; startY: number; lastX: number; lastY: number; moved: boolean }
    >()
  );
  const wasMultiTouch = useRef(false);
  const measureDragState = useRef<{
    active: boolean;
    pointerId: number;
    startSnap: SnapResult | null;
    endSnap: SnapResult | null;
    dragged: boolean;
  }>({
    active: false,
    pointerId: -1,
    startSnap: null,
    endSnap: null,
    dragged: false
  });
  const lastPinchDist = useRef<number | null>(null);

  const resetMeasureDrag = () => {
    measureDragState.current = {
      active: false,
      pointerId: -1,
      startSnap: null,
      endSnap: null,
      dragged: false
    };
    setProposedStart(null);
    setProposedEnd(null);
    setDragBadgeText(null);
    setDragBadgePos(null);
    engineRef.current?.setProposedMeasurement(null, null);
    engineRef.current?.setControlsEnabled(true);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.set(e.pointerId, {
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false
    });

    if (activePointers.current.size > 1) {
      wasMultiTouch.current = true;
      if (measureDragState.current.active) {
        resetMeasureDrag();
      }
      if (cameraModeRef.current === 'stationary' && activePointers.current.size === 2) {
        const pts = Array.from(activePointers.current.values());
        lastPinchDist.current = Math.hypot(
          pts[0].lastX - pts[1].lastX,
          pts[0].lastY - pts[1].lastY
        );
      }
      return;
    }

    const engine = engineRef.current;
    if (!engine) return;

    // Touch / pen drag-to-measure (or Shift+drag on mouse)
    const shouldStartDragMeasure =
      modeRef.current === 'measure' &&
      measureDragRef.current &&
      !placingRef.current &&
      (e.pointerType !== 'mouse' || (e.button === 0 && e.shiftKey));

    if (shouldStartDragMeasure) {
      const radius = e.pointerType === 'mouse' ? 16 : 28;
      const snap = engine.snapAtClientPos(
        e.clientX,
        e.clientY,
        snapRef.current,
        radius
      );
      if (snap) {
        engine.setControlsEnabled(false);
        measureDragState.current = {
          active: true,
          pointerId: e.pointerId,
          startSnap: snap,
          endSnap: null,
          dragged: false
        };
        setProposedStart(snap);
        setProposedEnd(null);
        engine.setProposedMeasurement(snap, null);

        if (containerRef.current) {
          const rect = containerRef.current.getBoundingClientRect();
          setDragBadgePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          setDragBadgeText(`Inicio propuesto: ${SNAP_LABELS[snap.type]}`);
        }
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const tracked = activePointers.current.get(e.pointerId);
    const engine = engineRef.current;

    if (tracked) {
      const dx = e.clientX - tracked.lastX;
      const dy = e.clientY - tracked.lastY;
      tracked.lastX = e.clientX;
      tracked.lastY = e.clientY;
      const totalDist = Math.hypot(
        e.clientX - tracked.startX,
        e.clientY - tracked.startY
      );
      if (totalDist > 7) tracked.moved = true;

      // Stationary camera pinch FOV zoom (2 fingers)
      if (
        cameraModeRef.current === 'stationary' &&
        activePointers.current.size === 2 &&
        engine
      ) {
        const pts = Array.from(activePointers.current.values());
        const dist = Math.hypot(
          pts[0].lastX - pts[1].lastX,
          pts[0].lastY - pts[1].lastY
        );
        if (lastPinchDist.current !== null) {
          const diff = lastPinchDist.current - dist;
          engine.zoomStationaryFov(diff * 0.08);
        }
        lastPinchDist.current = dist;
        return;
      }

      // Active finger-drag measurement proposal
      if (
        measureDragState.current.active &&
        measureDragState.current.pointerId === e.pointerId &&
        engine
      ) {
        if (totalDist > 10) {
          measureDragState.current.dragged = true;
          const radius = e.pointerType === 'mouse' ? 16 : 28;
          const snap = engine.snapAtClientPos(
            e.clientX,
            e.clientY,
            snapRef.current,
            radius
          );
          if (snap && measureDragState.current.startSnap) {
            measureDragState.current.endSnap = snap;
            setProposedEnd(snap);
            engine.setProposedMeasurement(measureDragState.current.startSnap, snap);
            const distM = Math.hypot(
              snap.point[0] - measureDragState.current.startSnap.point[0],
              snap.point[1] - measureDragState.current.startSnap.point[1],
              snap.point[2] - measureDragState.current.startSnap.point[2]
            );
            setDragBadgeText(
              `Fin propuesto: ${SNAP_LABELS[snap.type]} · ${formatLengthCompact(
                distM,
                unitRef.current
              )}`
            );
          } else {
            setDragBadgeText('Arrastra sobre el modelo para proponer fin…');
          }
          if (containerRef.current) {
            const rect = containerRef.current.getBoundingClientRect();
            setDragBadgePos({ x: e.clientX - rect.left, y: e.clientY - rect.top });
          }
        }
        return;
      }

      // Stationary camera look-around (1 pointer drag when not placing point or drag-measuring)
      if (
        cameraModeRef.current === 'stationary' &&
        !placingRef.current &&
        activePointers.current.size === 1 &&
        engine &&
        (e.pointerType !== 'mouse' || e.buttons === 1)
      ) {
        engine.rotateStationary(dx, dy);
        return;
      }
    }

    // Desktop hover snap preview in measure mode
    if (
      engine &&
      modeRef.current === 'measure' &&
      activePointers.current.size <= 1 &&
      e.pointerType === 'mouse' &&
      !measureDragState.current.active
    ) {
      const snap = engine.snapAtClientPos(e.clientX, e.clientY, snapRef.current, 16);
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
    if (remaining < 2) {
      lastPinchDist.current = null;
    }

    // Finish drag-to-measure if active
    if (
      measureDragState.current.active &&
      measureDragState.current.pointerId === e.pointerId
    ) {
      const { dragged, startSnap, endSnap } = measureDragState.current;
      resetMeasureDrag();

      if (dragged && startSnap && endSnap) {
        const dist = Math.hypot(
          endSnap.point[0] - startSnap.point[0],
          endSnap.point[1] - startSnap.point[1],
          endSnap.point[2] - startSnap.point[2]
        );
        if (dist > 0.0005) {
          onCompleteMeasurementRef.current(startSnap, endSnap);
          if (remaining === 0) wasMultiTouch.current = false;
          return;
        }
      }
      // Short tap on touch falls through cleanly to 2-tap measure below
    }

    const isSingleTap =
      tracked && !tracked.moved && !wasMultiTouch.current && remaining === 0;

    if (remaining === 0) {
      wasMultiTouch.current = false;
    }

    if (!isSingleTap || !engineRef.current) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    if (cameraModeRef.current === 'stationary' && placingRef.current) {
      const hit = engineRef.current.raycastMesh(e.clientX, e.clientY);
      if (hit) {
        onPlaceStationaryRef.current([hit.point.x, hit.point.y, hit.point.z]);
      }
      return;
    }

    if (modeRef.current === 'select') {
      const hit = engineRef.current.raycastMesh(e.clientX, e.clientY);
      const additive =
        multiRef.current || e.ctrlKey || e.metaKey || e.shiftKey;
      onSelectRef.current(hit ? hit.object : null, additive);
    } else {
      const radius = e.pointerType === 'mouse' ? 16 : 26;
      const snap = engineRef.current.snapAtClientPos(
        e.clientX,
        e.clientY,
        snapRef.current,
        radius
      );
      onMeasureTapRef.current(snap);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    if (measureDragState.current.pointerId === e.pointerId) {
      resetMeasureDrag();
    }
    if (activePointers.current.size < 2) {
      lastPinchDist.current = null;
    }
    if (activePointers.current.size === 0) {
      wasMultiTouch.current = false;
    }
  };

  const handlePointerLeave = () => {
    if (modeRef.current === 'measure' && !measureDragState.current.active) {
      setHoverSnap(null);
      setHoverScreen(null);
      engineRef.current?.setHoverSnap(null);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (cameraModeRef.current === 'stationary' && engineRef.current) {
      engineRef.current.zoomStationaryFov(e.deltaY * 0.03);
    }
  };

  const previewDistanceMeters =
    proposedStart && proposedEnd
      ? Math.hypot(
          proposedEnd.point[0] - proposedStart.point[0],
          proposedEnd.point[1] - proposedStart.point[1],
          proposedEnd.point[2] - proposedStart.point[2]
        )
      : pendingPointA && hoverSnap
        ? Math.hypot(
            hoverSnap.point[0] - pendingPointA[0],
            hoverSnap.point[1] - pendingPointA[1],
            hoverSnap.point[2] - pendingPointA[2]
          )
        : null;

  return (
    <div
      className={`viewport-wrapper ${
        placingStationaryPoint || mode === 'measure'
          ? 'cursor-crosshair'
          : 'cursor-grab'
      }`}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onPointerLeave={handlePointerLeave}
      onWheel={handleWheel}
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

        {mode === 'measure' &&
          dragBadgeText &&
          dragBadgePos && (
            <div
              className="snap-badge snap-badge--drag"
              style={{
                left: `${dragBadgePos.x}px`,
                top: `${Math.max(24, dragBadgePos.y - 36)}px`
              }}
            >
              {dragBadgeText}
            </div>
          )}

        {mode === 'measure' &&
          !dragBadgeText &&
          hoverSnap &&
          hoverScreen && (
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
