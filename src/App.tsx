import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import demoDaeXml from './assets/pabellon-sketchup-demo.dae?raw';
import { ImportModal } from './components/ImportModal';
import { InspectorPanel, type InspectorTab } from './components/InspectorPanel';
import { StatusHUD } from './components/StatusHUD';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import {
  loadDaeFromFilesDetailed,
  loadDaeFromXmlAndTextures,
  loadDaeFromXmlString,
  type LoadedDaeModel
} from './core/daeLoaderService';
import { analyzeMultiObjectMetrics } from './core/geometryAnalyzer';
import {
  collectInspectableObjects,
  findObjectsWithSameTag
} from './core/levelClassifier';
import {
  clearModelHistory,
  deleteModelFromHistory,
  getModelFromHistory,
  getMostRecentHistoryId,
  listModelHistory,
  saveModelToHistory
} from './core/modelHistoryDb';
import { findObjectByUuid } from './core/sceneTree';
import type {
  CameraMode,
  CameraPreset,
  DisplayUnit,
  InteractionMode,
  LoadProgress,
  LocalFileEntry,
  MeasurementRecord,
  SavedModelSummary,
  SnapResult,
  SnapType
} from './types/model';
import {
  ViewportCanvas,
  type ViewportCanvasHandle
} from './viewer/ViewportCanvas';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppProps {
  offlineReady: boolean;
}

export const App: React.FC<AppProps> = ({ offlineReady }) => {
  const viewportRef = useRef<ViewportCanvasHandle>(null);
  const loadedModelRef = useRef<LoadedDaeModel | null>(null);

  const [loadedModel, setLoadedModel] = useState<LoadedDaeModel | null>(null);
  const [selectedObjects, setSelectedObjects] = useState<THREE.Object3D[]>([]);
  const [hiddenUuids, setHiddenUuids] = useState<Set<string>>(() => new Set());
  const [multiSelectEnabled, setMultiSelectEnabled] = useState(false);

  const [unit, setUnit] = useState<DisplayUnit>('m');
  const [mode, setMode] = useState<InteractionMode>('select');
  const [cameraMode, setCameraMode] = useState<CameraMode>('orbit');
  const [placingStationaryPoint, setPlacingStationaryPoint] = useState(false);
  const [measureDragEnabled, setMeasureDragEnabled] = useState(true);
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [gridVisible, setGridVisible] = useState(true);
  const [shadowsEnabled, setShadowsEnabled] = useState(true);

  const [activeTab, setActiveTab] = useState<InspectorTab>('properties');
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);
  const [accumulateMeasurements, setAccumulateMeasurements] = useState(true);
  const [pendingPointA, setPendingPointA] = useState<{
    point: [number, number, number];
    snap: SnapType;
  } | null>(null);
  const measureCounterRef = useRef(0);

  const [history, setHistory] = useState<SavedModelSummary[]>([]);
  const [activeHistoryId, setActiveHistoryId] = useState<string | null>(null);

  const [importOpen, setImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const refreshHistoryList = useCallback(async () => {
    const items = await listModelHistory();
    setHistory(items);
    return items;
  }, []);

  const applyLoadedModel = useCallback((nextModel: LoadedDaeModel) => {
    loadedModelRef.current?.dispose();
    loadedModelRef.current = nextModel;
    setLoadedModel(nextModel);
    setSelectedObjects([]);
    setHiddenUuids(new Set());
    setMeasurements([]);
    setPendingPointA(null);
    setPlacingStationaryPoint(false);
    measureCounterRef.current = 0;
    setActiveTab('properties');
  }, []);

  const handleLoadDemo = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    setLoadProgress({ stage: 'Cargando modelo demo local…', percent: 10 });
    try {
      const model = await loadDaeFromXmlString(
        demoDaeXml,
        'pabellon-sketchup-demo.dae',
        true,
        (prog) => setLoadProgress(prog)
      );
      applyLoadedModel(model);
      setActiveHistoryId(null);
      setImportOpen(false);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'No se pudo cargar el modelo de demostración.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [applyLoadedModel]);

  const handleOpenFromHistory = useCallback(
    async (id: string) => {
      setIsLoading(true);
      setLoadError(null);
      setLoadProgress({ stage: 'Abriendo desde historial offline…', percent: 10 });
      try {
        const stored = await getModelFromHistory(id);
        if (!stored) {
          throw new Error('El modelo ya no se encuentra en el historial local.');
        }
        const model = await loadDaeFromXmlAndTextures(
          stored.xmlText,
          stored.summary.fileName,
          stored.summary.fileSizeBytes,
          stored.textureEntries,
          false,
          (prog) => setLoadProgress(prog)
        );
        applyLoadedModel(model);
        setActiveHistoryId(stored.summary.id);
        await refreshHistoryList();
        setImportOpen(false);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'No se pudo abrir el modelo desde el historial.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [applyLoadedModel, refreshHistoryList]
  );

  const handleImportFiles = useCallback(
    async (entries: LocalFileEntry[]) => {
      setIsLoading(true);
      setLoadError(null);
      setLoadProgress({ stage: 'Preparando archivos locales…', percent: 5 });
      try {
        const { model, primaryFile, xmlText, textureFiles } =
          await loadDaeFromFilesDetailed(entries, (prog) => setLoadProgress(prog));
        applyLoadedModel(model);

        const saved = await saveModelToHistory(primaryFile, xmlText, textureFiles);
        if (saved) {
          setActiveHistoryId(saved.id);
          await refreshHistoryList();
        } else {
          setActiveHistoryId(null);
        }
        setImportOpen(false);
      } catch (err) {
        setLoadError(
          err instanceof Error
            ? err.message
            : 'No se pudo importar el modelo DAE seleccionado.'
        );
      } finally {
        setIsLoading(false);
      }
    },
    [applyLoadedModel, refreshHistoryList]
  );

  const handleDeleteFromHistory = useCallback(
    async (id: string) => {
      await deleteModelFromHistory(id);
      if (activeHistoryId === id) {
        setActiveHistoryId(null);
      }
      await refreshHistoryList();
    },
    [activeHistoryId, refreshHistoryList]
  );

  const handleClearHistory = useCallback(async () => {
    await clearModelHistory();
    setActiveHistoryId(null);
    await refreshHistoryList();
  }, [refreshHistoryList]);

  // Startup: reopen most recent model from IndexedDB history, or demo if empty
  useEffect(() => {
    let active = true;
    const init = async () => {
      await refreshHistoryList();
      const recentId = await getMostRecentHistoryId();
      if (!active) return;
      if (recentId) {
        await handleOpenFromHistory(recentId);
      } else {
        await handleLoadDemo();
      }
    };
    void init();
    return () => {
      active = false;
      loadedModelRef.current?.dispose();
      loadedModelRef.current = null;
    };
  }, [handleLoadDemo, handleOpenFromHistory, refreshHistoryList]);

  // Network & PWA install listeners
  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, []);

  const hideObjects = useCallback((objsToHide: THREE.Object3D[]) => {
    if (objsToHide.length === 0) return;
    const uuidsToHide = new Set(objsToHide.map((o) => o.uuid));
    setHiddenUuids((prev) => {
      const next = new Set(prev);
      for (const id of uuidsToHide) next.add(id);
      return next;
    });
    setSelectedObjects((prev) => prev.filter((o) => !uuidsToHide.has(o.uuid)));
  }, []);

  const handleHideSelected = useCallback(() => {
    hideObjects(selectedObjects);
  }, [hideObjects, selectedObjects]);

  const handleShowAll = useCallback(() => {
    setHiddenUuids(new Set());
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 's') {
        setMode('select');
      } else if (key === 'm') {
        setMode('measure');
      } else if (key === 'v') {
        setCameraMode((prev) => (prev === 'orbit' ? 'stationary' : 'orbit'));
        setPlacingStationaryPoint(false);
      } else if (key === 'h' && e.shiftKey) {
        handleShowAll();
      } else if (key === 'h') {
        handleHideSelected();
      } else if (key === 'g') {
        setGridVisible((v) => !v);
      } else if (key === 'f') {
        viewportRef.current?.frameModel();
      } else if (key === 'escape') {
        if (placingStationaryPoint) {
          setPlacingStationaryPoint(false);
        } else if (pendingPointA) {
          setPendingPointA(null);
        } else if (importOpen && !isLoading) {
          setImportOpen(false);
        } else {
          setSelectedObjects([]);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    pendingPointA,
    placingStationaryPoint,
    importOpen,
    isLoading,
    handleHideSelected,
    handleShowAll
  ]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const resolveCanonicalSelectable = useCallback(
    (rawObj: THREE.Object3D): THREE.Object3D => {
      if (!loadedModel) return rawObj;
      // Only promote to parent wrapper Group if the child mesh is unnamed or shares the same name
      const parent = rawObj.parent;
      const rawName = rawObj.name?.trim() || '';
      const parentName = parent?.name?.trim() || '';
      if (
        (rawObj as THREE.Mesh).isMesh &&
        parent &&
        parent !== loadedModel.root &&
        parent.children.length === 1 &&
        parentName &&
        (!rawName || rawName === parentName)
      ) {
        return parent;
      }
      return rawObj;
    },
    [loadedModel]
  );

  const handleSelectObject = useCallback(
    (rawObj: THREE.Object3D | null, additive: boolean) => {
      if (!rawObj) {
        if (!additive) setSelectedObjects([]);
        return;
      }
      const obj = resolveCanonicalSelectable(rawObj);
      setSelectedObjects((prev) => {
        if (!additive) return [obj];
        const exists = prev.some((item) => item.uuid === obj.uuid);
        return exists
          ? prev.filter((item) => item.uuid !== obj.uuid)
          : [...prev, obj];
      });
      setActiveTab('properties');
      setMobileExpanded(true);
    },
    [resolveCanonicalSelectable]
  );

  const handleSelectByUuid = useCallback(
    (uuid: string, additive: boolean) => {
      if (!loadedModel) return;
      const found = findObjectByUuid(loadedModel.root, uuid);
      if (!found) return;
      if (hiddenUuids.has(found.uuid)) {
        setHiddenUuids((prev) => {
          const next = new Set(prev);
          next.delete(found.uuid);
          return next;
        });
      }
      setSelectedObjects((prev) => {
        if (!additive) return [found];
        const exists = prev.some((o) => o.uuid === found.uuid);
        return exists ? prev.filter((o) => o.uuid !== found.uuid) : [...prev, found];
      });
      setActiveTab('properties');
    },
    [loadedModel, hiddenUuids]
  );

  const handleSelectSameTag = useCallback(
    (tag: string) => {
      if (!loadedModel) return;
      const matches = findObjectsWithSameTag(loadedModel.root, tag, hiddenUuids);
      if (matches.length > 0) {
        setSelectedObjects(matches);
        setActiveTab('properties');
        setMobileExpanded(true);
      }
    },
    [loadedModel, hiddenUuids]
  );

  const handleToggleHideUuid = useCallback((uuid: string) => {
    setHiddenUuids((prev) => {
      const next = new Set(prev);
      if (next.has(uuid)) {
        next.delete(uuid);
      } else {
        next.add(uuid);
      }
      return next;
    });
    setSelectedObjects((prev) => prev.filter((o) => o.uuid !== uuid));
  }, []);

  const handleToggleLevelVisibility = useCallback(
    (levelId: string) => {
      if (!loadedModel) return;
      const lvl = loadedModel.levels.find((l) => l.id === levelId);
      if (!lvl) return;
      const objUuids = lvl.objects.map((o) => o.uuid);
      const anyVisible = objUuids.some((id) => !hiddenUuids.has(id));

      setHiddenUuids((prev) => {
        const next = new Set(prev);
        for (const id of objUuids) {
          if (anyVisible) next.add(id);
          else next.delete(id);
        }
        return next;
      });
      if (anyVisible) {
        const hideSet = new Set(objUuids);
        setSelectedObjects((prev) => prev.filter((o) => !hideSet.has(o.uuid)));
      }
    },
    [loadedModel, hiddenUuids]
  );

  const handleIsolateLevel = useCallback(
    (levelId: string) => {
      if (!loadedModel) return;
      const lvl = loadedModel.levels.find((l) => l.id === levelId);
      if (!lvl) return;
      const keepUuids = new Set(lvl.objects.map((o) => o.uuid));
      const allObjs = collectInspectableObjects(loadedModel.root);
      const nextHidden = new Set<string>();
      for (const obj of allObjs) {
        if (!keepUuids.has(obj.uuid)) {
          nextHidden.add(obj.uuid);
        }
      }
      setHiddenUuids(nextHidden);
      setSelectedObjects((prev) => prev.filter((o) => !nextHidden.has(o.uuid)));
    },
    [loadedModel]
  );

  const handleIsolateSelected = useCallback(() => {
    if (!loadedModel || selectedObjects.length === 0) return;
    const keepUuids = new Set(selectedObjects.map((o) => o.uuid));
    const allObjs = collectInspectableObjects(loadedModel.root);
    const nextHidden = new Set<string>();
    for (const obj of allObjs) {
      if (!keepUuids.has(obj.uuid)) {
        nextHidden.add(obj.uuid);
      }
    }
    setHiddenUuids(nextHidden);
  }, [loadedModel, selectedObjects]);

  const recordMeasurement = useCallback(
    (startPoint: [number, number, number], startSnap: SnapType, endSnap: SnapResult) => {
      const [ax, ay, az] = startPoint;
      const [bx, by, bz] = endSnap.point;
      const dx = Math.abs(bx - ax);
      const dy = Math.abs(by - ay);
      const dz = Math.abs(bz - az);
      const distanceMeters = Math.hypot(bx - ax, by - ay, bz - az);

      measureCounterRef.current += 1;
      const nextRecord: MeasurementRecord = {
        id: `m-${Date.now()}-${measureCounterRef.current}`,
        label: `M${measureCounterRef.current}`,
        pointA: startPoint,
        pointB: endSnap.point,
        snapA: startSnap,
        snapB: endSnap.type,
        distanceMeters,
        deltaX: dx,
        deltaY: dy,
        deltaZ: dz
      };

      setMeasurements((prev) =>
        accumulateMeasurements ? [nextRecord, ...prev] : [nextRecord]
      );
      setPendingPointA(null);
      setActiveTab('measurements');
      setMobileExpanded(true);
    },
    [accumulateMeasurements]
  );

  const handleMeasureTap = useCallback(
    (snap: SnapResult | null) => {
      if (!snap) return;
      if (!pendingPointA) {
        setPendingPointA({ point: snap.point, snap: snap.type });
        setActiveTab('measurements');
        return;
      }
      recordMeasurement(pendingPointA.point, pendingPointA.snap, snap);
    },
    [pendingPointA, recordMeasurement]
  );

  const handleCompleteMeasurement = useCallback(
    (start: SnapResult, end: SnapResult) => {
      recordMeasurement(start.point, start.type, end);
    },
    [recordMeasurement]
  );

  const selectionMetrics = useMemo(() => {
    return analyzeMultiObjectMetrics(selectedObjects);
  }, [selectedObjects]);

  const sameTagMatchCount = useMemo(() => {
    if (!loadedModel || !selectionMetrics?.commonTag) return 0;
    return findObjectsWithSameTag(
      loadedModel.root,
      selectionMetrics.commonTag,
      hiddenUuids
    ).length;
  }, [loadedModel, selectionMetrics, hiddenUuids]);

  const selectedUuids = useMemo(
    () => new Set(selectedObjects.map((o) => o.uuid)),
    [selectedObjects]
  );

  const handleCameraPreset = (preset: CameraPreset) => {
    setCameraMode('orbit');
    setPlacingStationaryPoint(false);
    viewportRef.current?.setCameraPreset(preset);
  };

  const handleFocusMeasurement = (rec: MeasurementRecord) => {
    const mid: [number, number, number] = [
      (rec.pointA[0] + rec.pointB[0]) * 0.5,
      (rec.pointA[1] + rec.pointB[1]) * 0.5,
      (rec.pointA[2] + rec.pointB[2]) * 0.5
    ];
    viewportRef.current?.focusOnPoint(mid);
  };

  return (
    <div className="app-shell">
      <TopBar
        metadata={loadedModel?.metadata ?? null}
        unit={unit}
        onUnitChange={setUnit}
        onOpenImport={() => {
          setLoadError(null);
          setImportOpen(true);
        }}
        historyCount={history.length}
        offlineReady={offlineReady}
        isOffline={isOffline}
        canInstallPwa={Boolean(installPrompt)}
        onInstallPwa={handleInstallPwa}
      />

      <main className="workspace">
        <div className="stage">
          <Toolbar
            mode={mode}
            onModeChange={(nextMode) => {
              setMode(nextMode);
              setPlacingStationaryPoint(false);
              if (nextMode !== 'measure') {
                setPendingPointA(null);
              }
            }}
            multiSelectEnabled={multiSelectEnabled}
            onToggleMultiSelect={() => setMultiSelectEnabled((v) => !v)}
            measureDragEnabled={measureDragEnabled}
            onToggleMeasureDrag={() => setMeasureDragEnabled((v) => !v)}
            snapEnabled={snapEnabled}
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            cameraMode={cameraMode}
            onToggleCameraMode={() => {
              setCameraMode((prev) => (prev === 'orbit' ? 'stationary' : 'orbit'));
              setPlacingStationaryPoint(false);
            }}
            placingStationaryPoint={placingStationaryPoint}
            onTogglePlacingStationaryPoint={() =>
              setPlacingStationaryPoint((v) => !v)
            }
            onMoveStationaryToInterior={() => {
              setPlacingStationaryPoint(false);
              viewportRef.current?.moveStationaryToInterior();
            }}
            hiddenCount={hiddenUuids.size}
            onShowAll={handleShowAll}
            gridVisible={gridVisible}
            onToggleGrid={() => setGridVisible((g) => !g)}
            shadowsEnabled={shadowsEnabled}
            onToggleShadows={() => setShadowsEnabled((s) => !s)}
            onFrameModel={() => {
              setCameraMode('orbit');
              setPlacingStationaryPoint(false);
              viewportRef.current?.frameModel();
            }}
            onCameraPreset={handleCameraPreset}
          />

          {isLoading && loadProgress && !importOpen && (
            <div className="stage-loading-badge" role="status">
              {loadProgress.stage} ({loadProgress.percent}%)
            </div>
          )}

          <ViewportCanvas
            ref={viewportRef}
            modelRoot={loadedModel?.root ?? null}
            selectedObjects={selectedObjects}
            hiddenUuids={hiddenUuids}
            mode={mode}
            cameraMode={cameraMode}
            placingStationaryPoint={placingStationaryPoint}
            multiSelectEnabled={multiSelectEnabled}
            measureDragEnabled={measureDragEnabled}
            snapEnabled={snapEnabled}
            gridVisible={gridVisible}
            shadowsEnabled={shadowsEnabled}
            unit={unit}
            measurements={measurements}
            pendingPointA={pendingPointA?.point ?? null}
            onSelectObject={handleSelectObject}
            onMeasureTap={handleMeasureTap}
            onCompleteMeasurement={handleCompleteMeasurement}
            onPlaceStationaryPoint={(pt) => {
              viewportRef.current?.setStationaryPosition(pt);
              setPlacingStationaryPoint(false);
            }}
          />

          <StatusHUD
            mode={mode}
            cameraMode={cameraMode}
            placingStationaryPoint={placingStationaryPoint}
            multiSelectEnabled={multiSelectEnabled}
            measureDragEnabled={measureDragEnabled}
            snapEnabled={snapEnabled}
            hasPendingPointA={Boolean(pendingPointA)}
          />
        </div>

        <InspectorPanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          unit={unit}
          selectionMetrics={selectionMetrics}
          sameTagMatchCount={sameTagMatchCount}
          onSelectSameTag={handleSelectSameTag}
          onHideSelected={handleHideSelected}
          onClearSelection={() => setSelectedObjects([])}
          levels={loadedModel?.levels ?? []}
          selectedUuids={selectedUuids}
          hiddenUuids={hiddenUuids}
          multiSelectEnabled={multiSelectEnabled}
          onSelectByUuid={handleSelectByUuid}
          onToggleHideUuid={handleToggleHideUuid}
          onToggleLevelVisibility={handleToggleLevelVisibility}
          onIsolateLevel={handleIsolateLevel}
          onIsolateSelected={handleIsolateSelected}
          onShowAll={handleShowAll}
          measurements={measurements}
          accumulateMeasurements={accumulateMeasurements}
          onToggleAccumulate={setAccumulateMeasurements}
          pendingPointA={pendingPointA?.point ?? null}
          onCancelPending={() => setPendingPointA(null)}
          onDeleteMeasurement={(id) =>
            setMeasurements((prev) => prev.filter((m) => m.id !== id))
          }
          onClearMeasurements={() => {
            setMeasurements([]);
            setPendingPointA(null);
          }}
          onFocusMeasurement={handleFocusMeasurement}
          mobileExpanded={mobileExpanded}
          onToggleMobileExpanded={() => setMobileExpanded((v) => !v)}
        />
      </main>

      <ImportModal
        isOpen={importOpen}
        isLoading={isLoading}
        progress={loadProgress}
        errorMessage={loadError}
        history={history}
        activeHistoryId={activeHistoryId}
        onClose={() => setImportOpen(false)}
        onImportFiles={handleImportFiles}
        onOpenFromHistory={handleOpenFromHistory}
        onDeleteFromHistory={handleDeleteFromHistory}
        onClearHistory={handleClearHistory}
        onLoadDemo={handleLoadDemo}
      />
    </div>
  );
};
