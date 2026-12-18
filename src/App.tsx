import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { ImportModal } from './components/ImportModal';
import { InspectorPanel, type InspectorTab } from './components/InspectorPanel';
import { StatusHUD } from './components/StatusHUD';
import { Toolbar } from './components/Toolbar';
import { TopBar } from './components/TopBar';
import {
  loadDaeFromFiles,
  loadDaeFromXmlString,
  type LoadedDaeModel
} from './core/daeLoaderService';
import demoDaeXml from './assets/pabellon-sketchup-demo.dae?raw';
import { analyzeObjectMetrics } from './core/geometryAnalyzer';
import { findObjectByUuid, getSelectionAncestors } from './core/sceneTree';
import type {
  CameraPreset,
  DisplayUnit,
  InteractionMode,
  LoadProgress,
  LocalFileEntry,
  MeasurementRecord,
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
  const [selectedObject, setSelectedObject] = useState<THREE.Object3D | null>(
    null
  );
  const [unit, setUnit] = useState<DisplayUnit>('m');
  const [mode, setMode] = useState<InteractionMode>('select');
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

  const [importOpen, setImportOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [loadProgress, setLoadProgress] = useState<LoadProgress | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [installPrompt, setInstallPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);

  const applyLoadedModel = useCallback((nextModel: LoadedDaeModel) => {
    loadedModelRef.current?.dispose();
    loadedModelRef.current = nextModel;
    setLoadedModel(nextModel);
    setSelectedObject(null);
    setMeasurements([]);
    setPendingPointA(null);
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

  const handleImportFiles = useCallback(
    async (entries: LocalFileEntry[]) => {
      setIsLoading(true);
      setLoadError(null);
      setLoadProgress({ stage: 'Preparando archivos locales…', percent: 5 });
      try {
        const model = await loadDaeFromFiles(entries, (prog) =>
          setLoadProgress(prog)
        );
        applyLoadedModel(model);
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
    [applyLoadedModel]
  );

  // Load offline demo model automatically on startup
  useEffect(() => {
    void handleLoadDemo();
    return () => {
      loadedModelRef.current?.dispose();
      loadedModelRef.current = null;
    };
  }, [handleLoadDemo]);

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
      } else if (key === 'g') {
        setGridVisible((v) => !v);
      } else if (key === 'f') {
        viewportRef.current?.frameModel();
      } else if (key === 'escape') {
        if (pendingPointA) {
          setPendingPointA(null);
        } else if (importOpen && !isLoading) {
          setImportOpen(false);
        } else {
          setSelectedObject(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingPointA, importOpen, isLoading]);

  const handleInstallPwa = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const res = await installPrompt.userChoice;
    if (res.outcome === 'accepted') {
      setInstallPrompt(null);
    }
  };

  const handleSelectObject = useCallback((obj: THREE.Object3D | null) => {
    setSelectedObject(obj);
    if (obj) {
      setActiveTab('properties');
      setMobileExpanded(true);
    }
  }, []);

  const handleSelectByUuid = useCallback(
    (uuid: string) => {
      if (!loadedModel) return;
      if (uuid === loadedModel.root.uuid) {
        setSelectedObject(loadedModel.root);
        setActiveTab('properties');
        return;
      }
      const found = findObjectByUuid(loadedModel.root, uuid);
      if (found) {
        setSelectedObject(found);
        setActiveTab('properties');
      }
    },
    [loadedModel]
  );

  const handleMeasureTap = useCallback(
    (snap: SnapResult | null) => {
      if (!snap) return;

      if (!pendingPointA) {
        setPendingPointA({ point: snap.point, snap: snap.type });
        setActiveTab('measurements');
        return;
      }

      const [ax, ay, az] = pendingPointA.point;
      const [bx, by, bz] = snap.point;
      const dx = Math.abs(bx - ax);
      const dy = Math.abs(by - ay);
      const dz = Math.abs(bz - az);
      const distanceMeters = Math.hypot(bx - ax, by - ay, bz - az);

      measureCounterRef.current += 1;
      const nextRecord: MeasurementRecord = {
        id: `m-${Date.now()}-${measureCounterRef.current}`,
        label: `M${measureCounterRef.current}`,
        pointA: pendingPointA.point,
        pointB: snap.point,
        snapA: pendingPointA.snap,
        snapB: snap.type,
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
    [pendingPointA, accumulateMeasurements]
  );

  const selectedMetrics = useMemo(() => {
    if (!selectedObject) return null;
    return analyzeObjectMetrics(selectedObject);
  }, [selectedObject]);

  const selectionAncestors = useMemo(() => {
    if (!selectedObject || !loadedModel) return [];
    return getSelectionAncestors(selectedObject, loadedModel.root);
  }, [selectedObject, loadedModel]);

  const handleCameraPreset = (preset: CameraPreset) => {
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
              if (nextMode !== 'measure') {
                setPendingPointA(null);
              }
            }}
            snapEnabled={snapEnabled}
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            gridVisible={gridVisible}
            onToggleGrid={() => setGridVisible((g) => !g)}
            shadowsEnabled={shadowsEnabled}
            onToggleShadows={() => setShadowsEnabled((s) => !s)}
            onFrameModel={() => viewportRef.current?.frameModel()}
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
            selectedObject={selectedObject}
            mode={mode}
            snapEnabled={snapEnabled}
            gridVisible={gridVisible}
            shadowsEnabled={shadowsEnabled}
            unit={unit}
            measurements={measurements}
            pendingPointA={pendingPointA?.point ?? null}
            onSelectObject={handleSelectObject}
            onMeasureTap={handleMeasureTap}
          />

          <StatusHUD
            mode={mode}
            snapEnabled={snapEnabled}
            hasPendingPointA={Boolean(pendingPointA)}
          />
        </div>

        <InspectorPanel
          activeTab={activeTab}
          onTabChange={setActiveTab}
          metadata={loadedModel?.metadata ?? null}
          unit={unit}
          selectedMetrics={selectedMetrics}
          selectionAncestors={selectionAncestors}
          onSelectByUuid={handleSelectByUuid}
          onClearSelection={() => setSelectedObject(null)}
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
          sceneTree={loadedModel?.tree ?? null}
          selectedUuid={selectedObject?.uuid ?? null}
          mobileExpanded={mobileExpanded}
          onToggleMobileExpanded={() => setMobileExpanded((v) => !v)}
        />
      </main>

      <ImportModal
        isOpen={importOpen}
        isLoading={isLoading}
        progress={loadProgress}
        errorMessage={loadError}
        onClose={() => setImportOpen(false)}
        onImportFiles={handleImportFiles}
        onLoadDemo={handleLoadDemo}
      />
    </div>
  );
};
