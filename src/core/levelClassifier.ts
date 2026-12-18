import * as THREE from 'three';
import type { LevelObjectItem, ModelLevelGroup } from '../types/model';

const EXPLICIT_LEVEL_PATTERN =
  /^(nivel|planta|piso|level|floor|sotano|sótano|cubierta|techo|azotea|roof|pb|entreplanta|mezzanine|n\d+)/i;

const STORY_BAND_METERS = 2.8;

function cleanTagCandidate(raw: string): string {
  return raw
    .trim()
    .replace(/^(Mat_|Material_|Geo_)/i, '')
    .replace(/(_\d+|#\d+)$/, '')
    .trim();
}

export function resolveObjectTag(obj: THREE.Object3D): string {
  const cached = obj.userData?.sketchupTag;
  if (typeof cached === 'string' && cached.trim().length > 0) {
    return cached.trim();
  }

  // Fallback from material name if meaningful
  let matName = '';
  obj.traverse((node) => {
    if (matName) return;
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    if (mat?.name && !/^default/i.test(mat.name)) {
      matName = cleanTagCandidate(mat.name);
    }
  });
  if (matName) return matName;

  // Fallback from normalized object base name (e.g. Columna_Norte -> Columna)
  const rawName = obj.name?.trim() || 'Elemento';
  const base = rawName.split(/[_\s#-]+/)[0];
  return base || rawName;
}

/**
 * Collects inspectable objects in the scene:
 * If a non-root Group wraps a single Mesh with no other children (common in ColladaLoader),
 * treat the named wrapper Group as the object so names stay clean and non-duplicated.
 */
export function collectInspectableObjects(root: THREE.Object3D): THREE.Object3D[] {
  const items: THREE.Object3D[] = [];

  function visit(node: THREE.Object3D, isRoot: boolean): void {
    const mesh = node as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry) {
      items.push(node);
      return;
    }

    const nodeName = node.name?.trim() || '';
    const isExplicitLevel = EXPLICIT_LEVEL_PATTERN.test(nodeName);
    const singleChild = node.children.length === 1 ? node.children[0] : null;
    const singleChildName = singleChild?.name?.trim() || '';

    if (
      !isRoot &&
      !isExplicitLevel &&
      singleChild &&
      (singleChild as THREE.Mesh).isMesh &&
      nodeName &&
      (!singleChildName || singleChildName === nodeName)
    ) {
      items.push(node);
      return;
    }

    for (const child of node.children) {
      visit(child, false);
    }
  }

  visit(root, true);
  return items;
}

function findExplicitLevelAncestor(
  obj: THREE.Object3D,
  root: THREE.Object3D
): THREE.Object3D | null {
  let curr: THREE.Object3D | null = obj.parent;
  while (curr && curr !== root) {
    if (curr.name && EXPLICIT_LEVEL_PATTERN.test(curr.name.trim())) {
      return curr;
    }
    curr = curr.parent;
  }
  return null;
}

export function classifyModelLevels(root: THREE.Object3D): ModelLevelGroup[] {
  root.updateMatrixWorld(true);
  const objects = collectInspectableObjects(root);
  if (objects.length === 0) return [];

  const globalBox = new THREE.Box3().setFromObject(root);
  const modelMinY = Number.isFinite(globalBox.min.y) ? globalBox.min.y : 0;

  interface Entry {
    obj: THREE.Object3D;
    name: string;
    tag: string;
    minY: number;
    maxY: number;
    explicitLevel: THREE.Object3D | null;
  }

  const entries: Entry[] = objects.map((obj) => {
    const box = new THREE.Box3().setFromObject(obj);
    const minY = Number.isFinite(box.min.y) ? box.min.y : modelMinY;
    const maxY = Number.isFinite(box.max.y) ? box.max.y : minY;
    return {
      obj,
      name: obj.name?.trim() || 'Elemento',
      tag: resolveObjectTag(obj),
      minY,
      maxY,
      explicitLevel: findExplicitLevelAncestor(obj, root)
    };
  });

  const hasExplicitLevels = entries.some((e) => e.explicitLevel !== null);
  const groupsMap = new Map<
    string,
    { id: string; name: string; minY: number; maxY: number; objects: LevelObjectItem[] }
  >();

  if (hasExplicitLevels) {
    for (const entry of entries) {
      const lvlId = entry.explicitLevel ? entry.explicitLevel.uuid : '__general__';
      const lvlName = entry.explicitLevel?.name?.trim() || 'Nivel general';
      let grp = groupsMap.get(lvlId);
      if (!grp) {
        grp = {
          id: lvlId,
          name: lvlName,
          minY: entry.minY,
          maxY: entry.maxY,
          objects: []
        };
        groupsMap.set(lvlId, grp);
      } else {
        grp.minY = Math.min(grp.minY, entry.minY);
        grp.maxY = Math.max(grp.maxY, entry.maxY);
      }
      grp.objects.push({
        uuid: entry.obj.uuid,
        name: entry.name,
        tag: entry.tag,
        levelId: lvlId,
        minY: entry.minY
      });
    }
  } else {
    // Cluster automatically by base elevation relative to modelMinY
    for (const entry of entries) {
      const bandIndex = Math.max(
        0,
        Math.floor((entry.minY - modelMinY + 0.15) / STORY_BAND_METERS)
      );
      const lvlId = `auto-level-${bandIndex}`;
      const lvlName = `Nivel ${bandIndex + 1}`;
      let grp = groupsMap.get(lvlId);
      if (!grp) {
        grp = {
          id: lvlId,
          name: lvlName,
          minY: entry.minY,
          maxY: entry.maxY,
          objects: []
        };
        groupsMap.set(lvlId, grp);
      } else {
        grp.minY = Math.min(grp.minY, entry.minY);
        grp.maxY = Math.max(grp.maxY, entry.maxY);
      }
      grp.objects.push({
        uuid: entry.obj.uuid,
        name: entry.name,
        tag: entry.tag,
        levelId: lvlId,
        minY: entry.minY
      });
    }
  }

  const result = Array.from(groupsMap.values()).sort((a, b) => a.minY - b.minY);
  for (const grp of result) {
    grp.objects.sort((a, b) => a.name.localeCompare(b.name, 'es'));
  }
  return result;
}

export function findObjectsWithSameTag(
  root: THREE.Object3D,
  tag: string,
  hiddenUuids?: Set<string>
): THREE.Object3D[] {
  const target = tag.trim().toLowerCase();
  if (!target) return [];
  const inspectables = collectInspectableObjects(root);
  return inspectables.filter((obj) => {
    if (hiddenUuids?.has(obj.uuid)) return false;
    return resolveObjectTag(obj).trim().toLowerCase() === target;
  });
}
