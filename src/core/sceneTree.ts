import * as THREE from 'three';
import type { SceneNodeInfo } from '../types/model';

function countDescendantMeshes(obj: THREE.Object3D): number {
  let count = 0;
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      count += 1;
    }
  });
  return count;
}

export function getDisplayName(obj: THREE.Object3D, fallbackIndex = 1): string {
  const trimmed = obj.name?.trim();
  if (trimmed) return trimmed;
  if ((obj as THREE.Mesh).isMesh) return `Malla #${fallbackIndex}`;
  return `Grupo #${fallbackIndex}`;
}

export function buildSceneTree(root: THREE.Object3D): SceneNodeInfo {
  let unnamedCounter = 0;

  function visit(obj: THREE.Object3D, isRoot: boolean): SceneNodeInfo | null {
    const meshCount = countDescendantMeshes(obj);
    if (!isRoot && meshCount === 0) {
      return null;
    }

    const isMesh = Boolean((obj as THREE.Mesh).isMesh);
    let name = obj.name?.trim();
    if (!name) {
      unnamedCounter += 1;
      name = isRoot
        ? 'Modelo DAE'
        : isMesh
          ? `Malla #${unnamedCounter}`
          : `Grupo #${unnamedCounter}`;
    }

    const children: SceneNodeInfo[] = [];
    for (const child of obj.children) {
      const childInfo = visit(child, false);
      if (childInfo) {
        children.push(childInfo);
      }
    }

    return {
      uuid: obj.uuid,
      name,
      nodeType: isRoot ? 'root' : isMesh ? 'mesh' : 'group',
      meshCount,
      children
    };
  }

  return (
    visit(root, true) ?? {
      uuid: root.uuid,
      name: 'Modelo DAE',
      nodeType: 'root',
      meshCount: 0,
      children: []
    }
  );
}

/**
 * Returns chain from the clicked/selected object up to the immediate child under modelRoot
 * so the user can easily switch selection between a mesh and its enclosing SketchUp group.
 */
export function getSelectionAncestors(
  selected: THREE.Object3D,
  modelRoot: THREE.Object3D
): Array<{ uuid: string; name: string; nodeType: 'mesh' | 'group' }> {
  const chain: Array<{ uuid: string; name: string; nodeType: 'mesh' | 'group' }> = [];
  let curr: THREE.Object3D | null = selected;

  while (curr && curr !== modelRoot) {
    const isMesh = Boolean((curr as THREE.Mesh).isMesh);
    chain.push({
      uuid: curr.uuid,
      name: curr.name?.trim() || (isMesh ? 'Malla sin nombre' : 'Grupo sin nombre'),
      nodeType: isMesh ? 'mesh' : 'group'
    });
    curr = curr.parent;
  }

  return chain;
}

export function findObjectByUuid(
  root: THREE.Object3D,
  uuid: string
): THREE.Object3D | null {
  let found: THREE.Object3D | null = null;
  root.traverse((obj) => {
    if (!found && obj.uuid === uuid) {
      found = obj;
    }
  });
  return found;
}
