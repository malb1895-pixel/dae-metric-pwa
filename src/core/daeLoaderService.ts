import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import type {
  DaeAssetMetadata,
  LoadProgress,
  LocalFileEntry,
  ModelLevelGroup,
  SceneNodeInfo
} from '../types/model';
import {
  buildAssetMetadata,
  extractNodeTagsFromXml,
  parseDaeHeader,
  sanitizeDaeUnitXml
} from './daeMetadata';
import { partitionImportFiles } from './fileIntake';
import { classifyModelLevels, resolveObjectTag } from './levelClassifier';
import { buildSceneTree } from './sceneTree';
import { LocalTextureResolver } from './textureResolver';

export interface LoadedDaeModel {
  root: THREE.Object3D;
  metadata: DaeAssetMetadata;
  tree: SceneNodeInfo;
  levels: ModelLevelGroup[];
  dispose: () => void;
}

function disposeThreeHierarchy(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.geometry?.dispose();
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const mat of mats) {
        if (!mat) continue;
        const std = mat as THREE.MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        std.metalnessMap?.dispose();
        std.aoMap?.dispose();
        std.emissiveMap?.dispose();
        mat.dispose();
      }
    }
  });
}

function prepareReadOnlyScene(
  root: THREE.Object3D,
  nodeTagMap: Map<string, string>
): number {
  let meshCount = 0;
  let autoIndex = 0;

  root.traverse((obj) => {
    // Ensure every meaningful node has a readable identifier
    if (!obj.name?.trim() && obj !== root) {
      autoIndex += 1;
      obj.name = (obj as THREE.Mesh).isMesh
        ? `Malla_${autoIndex}`
        : `Grupo_${autoIndex}`;
    }

    const xmlTag = obj.name ? nodeTagMap.get(obj.name.trim()) : undefined;
    const parentTag =
      obj.parent && obj.parent !== root
        ? (obj.parent.userData?.sketchupTag as string | undefined)
        : undefined;
    if (xmlTag) {
      obj.userData.sketchupTag = xmlTag;
    } else if (parentTag) {
      obj.userData.sketchupTag = parentTag;
    } else if (obj !== root) {
      obj.userData.sketchupTag = resolveObjectTag(obj);
    }

    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      meshCount += 1;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      // Ensure bounding boxes/spheres are up to date for fast raycasting & framing
      mesh.geometry.computeBoundingBox();
      mesh.geometry.computeBoundingSphere();

      // SketchUp exports often use single-sided or double-sided surfaces; keep materials crisp
      const materials = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const mat of materials) {
        if (mat) {
          mat.side = THREE.DoubleSide;
        }
      }
    }
  });

  root.updateMatrixWorld(true);
  return meshCount;
}

async function parseDaeXml(
  xmlText: string,
  fileName: string,
  fileSizeBytes: number,
  textureFiles: LocalFileEntry[],
  isDemoModel: boolean,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedDaeModel> {
  onProgress?.({ stage: 'Validando cabecera y unidades COLLADA…', percent: 30 });
  const header = parseDaeHeader(xmlText);
  const nodeTagMap = extractNodeTagsFromXml(xmlText);
  const sanitizedXml = sanitizeDaeUnitXml(xmlText, header);

  onProgress?.({ stage: 'Indexando texturas locales…', percent: 45 });
  const resolver = new LocalTextureResolver(textureFiles);
  const manager = new THREE.LoadingManager();
  let pendingLoads = 0;
  let resolveLoads: (() => void) | null = null;

  manager.onStart = (_url, itemsLoaded, itemsTotal) => {
    pendingLoads = Math.max(0, itemsTotal - itemsLoaded);
  };
  manager.onProgress = (_url, itemsLoaded, itemsTotal) => {
    pendingLoads = Math.max(0, itemsTotal - itemsLoaded);
  };
  manager.onLoad = () => {
    pendingLoads = 0;
    resolveLoads?.();
  };
  manager.setURLModifier((url) => resolver.resolve(url));

  onProgress?.({ stage: 'Construyendo geometría 3D…', percent: 70 });
  const loader = new ColladaLoader(manager);
  const parsed = loader.parse(sanitizedXml, '');

  if (pendingLoads > 0) {
    await Promise.race([
      new Promise<void>((res) => {
        resolveLoads = res;
      }),
      new Promise<void>((res) => setTimeout(res, 1500))
    ]);
  }

  onProgress?.({ stage: 'Calculando jerarquía y límites métricos…', percent: 90 });
  const root = parsed.scene;
  root.name = root.name?.trim() || fileName.replace(/\.dae$/i, '');

  const meshCount = prepareReadOnlyScene(root, nodeTagMap);
  if (meshCount === 0) {
    resolver.dispose();
    disposeThreeHierarchy(root);
    throw new Error(
      'El archivo DAE se analizó pero no contiene ninguna malla 3D visible.'
    );
  }

  const tree = buildSceneTree(root);
  const levels = classifyModelLevels(root);
  const metadata = Object.freeze(
    buildAssetMetadata(header, {
      fileName,
      fileSizeBytes,
      resolvedTextureCount: resolver.resolvedCount,
      missingTextures: resolver.missingTextures,
      isDemoModel
    })
  );

  onProgress?.({ stage: 'Modelo listo (modo solo lectura)', percent: 100 });

  return {
    root,
    metadata,
    tree,
    levels,
    dispose: () => {
      resolver.dispose();
      disposeThreeHierarchy(root);
    }
  };
}

export interface ImportedFilesLoadResult {
  model: LoadedDaeModel;
  primaryFile: File;
  xmlText: string;
  textureFiles: LocalFileEntry[];
}

export async function loadDaeFromFilesDetailed(
  entries: LocalFileEntry[],
  onProgress?: (progress: LoadProgress) => void
): Promise<ImportedFilesLoadResult> {
  if (entries.length === 0) {
    throw new Error('No se seleccionaron archivos para importar.');
  }

  const { daeFiles, textureFiles } = partitionImportFiles(entries);
  if (daeFiles.length === 0) {
    throw new Error(
      'No se encontró ningún archivo .dae en la selección. Elige un archivo .dae de SketchUp o su carpeta exportada.'
    );
  }

  const primaryDae = daeFiles[0].file;
  onProgress?.({ stage: `Leyendo ${primaryDae.name}…`, percent: 15 });
  const xmlText = await primaryDae.text();

  const model = await parseDaeXml(
    xmlText,
    primaryDae.name,
    primaryDae.size,
    textureFiles,
    false,
    onProgress
  );

  return {
    model,
    primaryFile: primaryDae,
    xmlText,
    textureFiles
  };
}

export async function loadDaeFromFiles(
  entries: LocalFileEntry[],
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedDaeModel> {
  const { model } = await loadDaeFromFilesDetailed(entries, onProgress);
  return model;
}

export async function loadDaeFromXmlAndTextures(
  xmlText: string,
  fileName: string,
  fileSizeBytes: number,
  textureFiles: LocalFileEntry[],
  isDemoModel = false,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedDaeModel> {
  onProgress?.({ stage: `Abriendo ${fileName} desde historial…`, percent: 15 });
  return parseDaeXml(
    xmlText,
    fileName,
    fileSizeBytes,
    textureFiles,
    isDemoModel,
    onProgress
  );
}

export async function loadDaeFromXmlString(
  xmlText: string,
  fileName: string,
  isDemoModel = true,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedDaeModel> {
  onProgress?.({ stage: 'Cargando modelo desde caché local…', percent: 15 });
  return parseDaeXml(
    xmlText,
    fileName,
    new Blob([xmlText]).size,
    [],
    isDemoModel,
    onProgress
  );
}

export async function loadDaeFromUrl(
  url: string,
  fileName: string,
  onProgress?: (progress: LoadProgress) => void
): Promise<LoadedDaeModel> {
  onProgress?.({ stage: 'Cargando modelo demo desde caché local…', percent: 15 });
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(
      `No se pudo cargar el modelo demo local (${response.status}).`
    );
  }
  const xmlText = await response.text();
  return parseDaeXml(
    xmlText,
    fileName,
    new Blob([xmlText]).size,
    [],
    true,
    onProgress
  );
}
