export type DisplayUnit = 'm' | 'cm' | 'mm';

export type InteractionMode = 'select' | 'measure';

export type CameraMode = 'orbit' | 'stationary';

export type CameraPreset = 'iso' | 'top' | 'front' | 'right';

export type DaeUnitStatus =
  | 'valid'
  | 'missing_default_meter'
  | 'invalid_fallback_meter';

export interface DaeAssetMetadata {
  unitName: string;
  meterFactor: number;
  unitStatus: DaeUnitStatus;
  unitMessage: string;
  upAxis: 'X_UP' | 'Y_UP' | 'Z_UP';
  authoringTool: string | null;
  colladaVersion: string | null;
  fileName: string;
  fileSizeBytes: number;
  resolvedTextureCount: number;
  missingTextures: string[];
  isDemoModel?: boolean;
}

export type VolumeMethod = 'closed_mesh' | 'bounding_box';

export interface GeometryMetrics {
  id: string;
  uuid: string;
  name: string;
  nodeType: 'mesh' | 'group';
  meshCount: number;
  triangleCount: number;
  vertexCount: number;
  widthMeters: number;
  heightMeters: number;
  depthMeters: number;
  surfaceAreaM2: number;
  volumeM3: number;
  volumeMethod: VolumeMethod;
  volumeMethodLabel: string;
  volumeMethodDetail: string;
  isWatertight: boolean;
  openEdgeCount: number;
  nonManifoldEdgeCount: number;
}

export type SnapType = 'vertex' | 'center' | 'edge' | 'axis' | 'surface';

export interface SnapResult {
  point: [number, number, number];
  type: SnapType;
  targetName: string;
  distanceToRay: number;
  axisLabel?: 'X' | 'Y' | 'Z';
  guideSegment?: [[number, number, number], [number, number, number]];
}

export interface MeasurementRecord {
  id: string;
  label: string;
  pointA: [number, number, number];
  pointB: [number, number, number];
  snapA: SnapType;
  snapB: SnapType;
  distanceMeters: number;
  deltaX: number;
  deltaY: number;
  deltaZ: number;
}

export interface ProjectedLabel {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface SceneNodeInfo {
  uuid: string;
  name: string;
  nodeType: 'root' | 'group' | 'mesh';
  meshCount: number;
  children: SceneNodeInfo[];
}

export interface LoadProgress {
  stage: string;
  percent: number;
}

export interface LocalFileEntry {
  file: File;
  relativePath: string;
}

export interface SavedModelSummary {
  id: string;
  fileName: string;
  importedAt: number;
  lastOpenedAt: number;
  fileSizeBytes: number;
  textureCount: number;
}

export interface MultiSelectionMetrics {
  count: number;
  names: string[];
  commonTag: string | null;
  widthMeters: number;
  heightMeters: number;
  depthMeters: number;
  totalVolumeM3: number;
  volumeMethodSummary: 'closed_mesh' | 'bounding_box' | 'mixed';
  closedCount: number;
  boundingBoxCount: number;
}

export interface LevelObjectItem {
  uuid: string;
  name: string;
  tag: string;
  levelId: string;
  minY: number;
}

export interface ModelLevelGroup {
  id: string;
  name: string;
  minY: number;
  maxY: number;
  objects: LevelObjectItem[];
}
