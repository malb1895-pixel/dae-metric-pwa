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
  onStartMeasurementDrag?: () => void;
  onCompleteMeasurement: (start: SnapResult, end: SnapResult) => void;
  onPlaceStationaryPoint: (point: [number, number, number]) => void;
}

const SNAP_LABELS: Record<SnapType, string> = {
  vertex: 'Esquina',
  center: 'Centro',
  edge: 'Borde',
  axis: 'Eje',
  surface: 'Cara'
};

const SNAP_HEX: Record<SnapType, string> = {
  vertex: '#10b981',
  center: '#ec4899',
  edge: '#0284c7',
  axis: '#f59e0b',
  surface: '#6366f1'
};

const TOUCH_MEASURE_OFFSET_Y = 84;

function formatSnapLabel(snap: SnapResult): string {
  if (snap.type === 'axis' && snap.axisLabel) {
    return `Eje ${snap.axisLabel}`;
  }
  return SNAP_LABELS[snap.type];
}

function getMeasureSamplePos(
  clientX: number,
  clientY: number,
  pointerType: string,
  rect: DOMRect
): { sampleX: number; sampleY: number; isTouchOffset: boolean } {
  if (pointerType !== 'touch') {
    return { sampleX: clientX, sampleY: clientY, isTouchOffset: false };
  }
  const sampleY = Math.max(rect.top + 10, clientY - TOUCH_MEASURE_OFFSET_Y);
  return { sampleX: clientX, sampleY, isTouchOffset: true };
}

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
    onStartMeasurementDrag,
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
  const [touchGuide, setTouchGuide] = useState<{
    fingerX: number;
    fingerY: number;
    targetX: number;
    targetY: number;
    snapType: SnapType;
  } | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const modeRef = useRef(mode);
  const cameraModeRef = useRef(cameraMode);
  const placingRef = useRef(placingStationaryPoint);
  const multiRef = useRef(multiSelectEnabled);
  const measureDragRef = useRef(measureDragEnabled);
  const snapRef = useRef(snapEnabled);
  const unitRef = useRef(unit);
  const pendingPointARef = useRef(pendingPointA);
  const onSelectRef = useRef(onSelectObject);
  const onMeasureTapRef = useRef(onMeasureTap);
  const onStartMeasurementDragRef = useRef(onStartMeasurementDrag);
  const onCompleteMeasurementRef = useRef(onCompleteMeasurement);
  const onPlaceStationaryRef = useRef(onPlaceStationaryPoint);

  modeRef.current = mode;
  cameraModeRef.current = cameraMode;
  placingRef.current = placingStationaryPoint;
  multiRef.current = multiSelectEnabled;
  measureDragRef.current = measureDragEnabled;
  snapRef.current = snapEnabled;
  unitRef.current = unit;
  pendingPointARef.current = pendingPointA;
  onSelectRef.current = onSelectObject;
  onMeasureTapRef.current = onMeasureTap;
  onStartMeasurementDragRef.current = onStartMeasurementDrag;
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
    engineRef.current?.setTouchSingleFingerOrbit(
      !(mode === 'measure' && measureDragEnabled)
    );
  }, [mode, measureDragEnabled]);

  useEffect(() => {
    if (mode !== 'measure') {
      setHoverSnap(null);
      setHoverScreen(null);
      setProposedStart(null);
      setProposedEnd(null);
      setDragBadgeText(null);
      setDragBadgePos(null);
      setTouchGuide(null);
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
  const touchAimState = useRef<{
    active: boolean;
    pointerId: number;
    stage: 'start' | 'end';
    currentSnap: SnapResult | null;
  }>({
    active: false,
    pointerId: -1,
    stage: 'start',
    currentSnap: null
  });
  const lastPinchDist = useRef<number | null>(null);

  const resetTouchAim = () => {
    touchAimState.current = {
      active: false,
      pointerId: -1,
      stage: 'start',
      currentSnap: null
    };
    setProposedStart(null);
    setProposedEnd(null);
    setHoverSnap(null);
    setDragBadgeText(null);
    setDragBadgePos(null);
    setTouchGuide(null);
    engineRef.current?.setProposedMeasurement(null, null);
    engineRef.current?.setHoverSnap(null);
    engineRef.current?.setControlsEnabled(true);
  };

  const updateAimSample = (
    e: React.PointerEvent<HTMLDivElement>,
    stage: 'start' | 'end'
  ) => {
    const engine = engineRef.current;
    const container = containerRef.current;
    if (!engine || !container) return;

    const rect = container.getBoundingClientRect();
    const { sampleX, sampleY, isTouchOffset } = getMeasureSamplePos(
      e.clientX,
      e.clientY,
      e.pointerType,
      rect
    );
    const radius = e.pointerType === 'mouse' ? 16 : 30;
    const refPoint = stage === 'end' ? pendingPointARef.current : null;
    const snap = engine.snapAtClientPos(
      sampleX,
      sampleY,
      snapRef.current,
      radius,
      refPoint
    );
    touchAimState.current.currentSnap = snap;
    if (!snap) return;

    if (stage === 'start') {
      setProposedStart(snap);
      setProposedEnd(null);
      setHoverSnap(null);
      engine.setProposedMeasurement(snap, null);
      engine.setHoverSnap(null);
      setDragBadgeText(`Punto inicial: ${formatSnapLabel(snap)}`);
    } else {
      setProposedStart(null);
      setProposedEnd(null);
      engine.setProposedMeasurement(null, null);
      setHoverSnap(snap);
      engine.setHoverSnap(snap);
      if (pendingPointARef.current) {
        const distM = Math.hypot(
          snap.point[0] - pendingPointARef.current[0],
          snap.point[1] - pendingPointARef.current[1],
          snap.point[2] - pendingPointARef.current[2]
        );
        setDragBadgeText(
          `Punto final: ${formatSnapLabel(snap)} · ${formatLengthCompact(
            distM,
            unitRef.current
          )}`
        );
      } else {
        setDragBadgeText(`Punto final: ${formatSnapLabel(snap)}`);
      }
    }

    const proj = engine.projectWorldPoint(snap.point);
    const targetX = proj.visible ? proj.x : sampleX - rect.left;
    const targetY = proj.visible ? proj.y : sampleY - rect.top;
    setDragBadgePos({ x: targetX, y: targetY });
    if (isTouchOffset) {
      setTouchGuide({
        fingerX: e.clientX - rect.left,
        fingerY: e.clientY - rect.top,
        targetX,
        targetY,
        snapType: snap.type
      });
    } else {
      setTouchGuide(null);
    }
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
      if (touchAimState.current.active) {
        resetTouchAim();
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

    // Touch / pen 2-step aim-to-measure (or Shift+drag on mouse)
    const shouldStartAimMeasure =
      modeRef.current === 'measure' &&
      measureDragRef.current &&
      !placingRef.current &&
      (e.pointerType !== 'mouse' || (e.button === 0 && e.shiftKey));

    if (shouldStartAimMeasure && containerRef.current) {
      const stage: 'start' | 'end' = pendingPointARef.current ? 'end' : 'start';
      if (stage === 'start') {
        onStartMeasurementDragRef.current?.();
      }
      if (e.pointerType === 'mouse') {
        engine.setControlsEnabled(false);
      }
      touchAimState.current = {
        active: true,
        pointerId: e.pointerId,
        stage,
        currentSnap: null
      };
      updateAimSample(e, stage);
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
      if (totalDist > 8) tracked.moved = true;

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

      // Active 2-step touch/pen offset aiming
      if (
        touchAimState.current.active &&
        touchAimState.current.pointerId === e.pointerId &&
        engine
      ) {
        updateAimSample(e, touchAimState.current.stage);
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
      !touchAimState.current.active
    ) {
      const snap = engine.snapAtClientPos(
        e.clientX,
        e.clientY,
        snapRef.current,
        16,
        pendingPointARef.current
      );
      setHoverSnap(snap);
      engine.setHoverSnap(snap);
      if (snap && containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        const proj = engine.projectWorldPoint(snap.point);
        setHoverScreen({
          x: proj.visible ? proj.x : e.clientX - rect.left,
          y: proj.visible ? proj.y : e.clientY - rect.top
        });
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

    // Finish 2-step touch/pen offset aiming
    if (
      touchAimState.current.active &&
      touchAimState.current.pointerId === e.pointerId
    ) {
      const { stage, currentSnap } = touchAimState.current;
      resetTouchAim();
      if (remaining === 0) wasMultiTouch.current = false;

      if (currentSnap) {
        if (stage === 'start') {
          onMeasureTapRef.current(currentSnap);
        } else if (pendingPointARef.current) {
          const dist = Math.hypot(
            currentSnap.point[0] - pendingPointARef.current[0],
            currentSnap.point[1] - pendingPointARef.current[1],
            currentSnap.point[2] - pendingPointARef.current[2]
          );
          if (dist > 0.0005) {
            onMeasureTapRef.current(currentSnap);
          }
        }
      }
      return;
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
        radius,
        pendingPointARef.current
      );
      onMeasureTapRef.current(snap);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointers.current.delete(e.pointerId);
    if (touchAimState.current.pointerId === e.pointerId) {
      resetTouchAim();
    }
    if (activePointers.current.size < 2) {
      lastPinchDist.current = null;
    }
    if (activePointers.current.size === 0) {
      wasMultiTouch.current = false;
    }
  };

  const handlePointerLeave = () => {
    if (modeRef.current === 'measure' && !touchAimState.current.active) {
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
              {rec.label && <span className="measure-pill__tag">{rec.label}</span>}
              <span>{formatLengthCompact(rec.distanceMeters, unit)}</span>
            </div>
          );
        })}

        {mode === 'measure' && touchGuide && (
          <svg className="touch-measure-guide" viewBox={undefined}>
            <circle
              cx={touchGuide.fingerX}
              cy={touchGuide.fingerY}
              r={13}
              fill="rgba(15, 23, 42, 0.2)"
              stroke="rgba(15, 23, 42, 0.72)"
              strokeWidth={2}
            />
            <circle
              cx={touchGuide.fingerX}
              cy={touchGuide.fingerY}
              r={11.5}
              fill="none"
              stroke="rgba(255, 255, 255, 0.9)"
              strokeWidth={1.2}
            />
            <line
              x1={touchGuide.fingerX}
              y1={touchGuide.fingerY}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY}
              stroke="rgba(15, 23, 42, 0.72)"
              strokeWidth={3}
              strokeDasharray="4 4"
            />
            <line
              x1={touchGuide.fingerX}
              y1={touchGuide.fingerY}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY}
              stroke="#ffffff"
              strokeWidth={1.5}
              strokeDasharray="4 4"
            />
            <circle
              cx={touchGuide.targetX}
              cy={touchGuide.targetY}
              r={10}
              fill="none"
              stroke="#ffffff"
              strokeWidth={4}
            />
            <line
              x1={touchGuide.targetX - 16}
              y1={touchGuide.targetY}
              x2={touchGuide.targetX - 5}
              y2={touchGuide.targetY}
              stroke="#ffffff"
              strokeWidth={3.8}
            />
            <line
              x1={touchGuide.targetX + 5}
              y1={touchGuide.targetY}
              x2={touchGuide.targetX + 16}
              y2={touchGuide.targetY}
              stroke="#ffffff"
              strokeWidth={3.8}
            />
            <line
              x1={touchGuide.targetX}
              y1={touchGuide.targetY - 16}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY - 5}
              stroke="#ffffff"
              strokeWidth={3.8}
            />
            <line
              x1={touchGuide.targetX}
              y1={touchGuide.targetY + 5}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY + 16}
              stroke="#ffffff"
              strokeWidth={3.8}
            />
            <circle
              cx={touchGuide.targetX}
              cy={touchGuide.targetY}
              r={10}
              fill="none"
              stroke={SNAP_HEX[touchGuide.snapType]}
              strokeWidth={2.2}
            />
            <line
              x1={touchGuide.targetX - 15}
              y1={touchGuide.targetY}
              x2={touchGuide.targetX - 5}
              y2={touchGuide.targetY}
              stroke={SNAP_HEX[touchGuide.snapType]}
              strokeWidth={2}
            />
            <line
              x1={touchGuide.targetX + 5}
              y1={touchGuide.targetY}
              x2={touchGuide.targetX + 15}
              y2={touchGuide.targetY}
              stroke={SNAP_HEX[touchGuide.snapType]}
              strokeWidth={2}
            />
            <line
              x1={touchGuide.targetX}
              y1={touchGuide.targetY - 15}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY - 5}
              stroke={SNAP_HEX[touchGuide.snapType]}
              strokeWidth={2}
            />
            <line
              x1={touchGuide.targetX}
              y1={touchGuide.targetY + 5}
              x2={touchGuide.targetX}
              y2={touchGuide.targetY + 15}
              stroke={SNAP_HEX[touchGuide.snapType]}
              strokeWidth={2}
            />
          </svg>
        )}

        {mode === 'measure' &&
          dragBadgeText &&
          dragBadgePos && (
            <div
              className="snap-badge snap-badge--drag"
              style={{
                left: `${dragBadgePos.x}px`,
                top: `${Math.max(24, dragBadgePos.y - 26)}px`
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
              style={{
                left: `${hoverScreen.x}px`,
                top: `${Math.max(24, hoverScreen.y - 26)}px`
              }}
            >
              {formatSnapLabel(hoverSnap)}
            </div>
          )}
      </div>
    </div>
  );
});
