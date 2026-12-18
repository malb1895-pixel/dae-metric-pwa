import * as THREE from 'three';
import type {
  GeometryMetrics,
  MultiSelectionMetrics,
  VolumeMethod
} from '../types/model';
import { resolveObjectTag } from './levelClassifier';

const QUANT_SCALE = 1e5; // 0.01 mm precision for vertex welding
const AREA_EPSILON = 1e-12;

interface TriangleRecord {
  a: number;
  b: number;
  c: number;
}

interface MeshClosedCheckResult {
  triangleCount: number;
  uniqueVertexCount: number;
  surfaceAreaM2: number;
  isWatertight: boolean;
  openEdgeCount: number;
  nonManifoldEdgeCount: number;
  closedVolumeM3: number;
}

function quantKey(x: number, y: number, z: number): string {
  const qx = Math.round(x * QUANT_SCALE) || 0;
  const qy = Math.round(y * QUANT_SCALE) || 0;
  const qz = Math.round(z * QUANT_SCALE) || 0;
  return `${qx},${qy},${qz}`;
}

function undirectedEdgeKey(u: number, v: number): string {
  return u < v ? `${u}|${v}` : `${v}|${u}`;
}

function analyzeSingleMesh(
  mesh: THREE.Mesh,
  globalMin: THREE.Vector3,
  globalMax: THREE.Vector3
): MeshClosedCheckResult {
  const geometry = mesh.geometry;
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return {
      triangleCount: 0,
      uniqueVertexCount: 0,
      surfaceAreaM2: 0,
      isWatertight: false,
      openEdgeCount: 0,
      nonManifoldEdgeCount: 0,
      closedVolumeM3: 0
    };
  }

  const indexAttr = geometry.getIndex();
  const totalIndices = indexAttr ? indexAttr.count : posAttr.count;
  const rawTriCount = Math.floor(totalIndices / 3);

  const vertexMap = new Map<string, number>();
  const uniquePositions: number[] = []; // flat [x, y, z, ...]
  const triangles: TriangleRecord[] = [];

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const cross = new THREE.Vector3();

  let surfaceAreaM2 = 0;

  const getOrCreateWeldedIndex = (v: THREE.Vector3): number => {
    const key = quantKey(v.x, v.y, v.z);
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const idx = uniquePositions.length / 3;
    vertexMap.set(key, idx);
    uniquePositions.push(v.x, v.y, v.z);
    return idx;
  };

  for (let t = 0; t < rawTriCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    vA.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
    vB.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
    vC.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);

    globalMin.min(vA).min(vB).min(vC);
    globalMax.max(vA).max(vB).max(vC);

    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    cross.crossVectors(e1, e2);
    const area = 0.5 * cross.length();

    if (area <= AREA_EPSILON) {
      continue;
    }
    surfaceAreaM2 += area;

    const wa = getOrCreateWeldedIndex(vA);
    const wb = getOrCreateWeldedIndex(vB);
    const wc = getOrCreateWeldedIndex(vC);
    if (wa === wb || wb === wc || wc === wa) {
      continue;
    }

    triangles.push({ a: wa, b: wb, c: wc });
  }

  const validTriCount = triangles.length;
  const uniqueVertexCount = uniquePositions.length / 3;

  if (validTriCount < 4) {
    return {
      triangleCount: validTriCount,
      uniqueVertexCount,
      surfaceAreaM2,
      isWatertight: false,
      openEdgeCount: validTriCount * 3,
      nonManifoldEdgeCount: 0,
      closedVolumeM3: 0
    };
  }

  // Build undirected edge -> triangle incidence list
  const edgeToTris = new Map<string, number[]>();
  for (let ti = 0; ti < validTriCount; ti++) {
    const tri = triangles[ti];
    const pairs: [number, number][] = [
      [tri.a, tri.b],
      [tri.b, tri.c],
      [tri.c, tri.a]
    ];
    for (const [u, v] of pairs) {
      const ek = undirectedEdgeKey(u, v);
      let list = edgeToTris.get(ek);
      if (!list) {
        list = [];
        edgeToTris.set(ek, list);
      }
      list.push(ti);
    }
  }

  let openEdgeCount = 0;
  let nonManifoldEdgeCount = 0;
  for (const tris of edgeToTris.values()) {
    if (tris.length === 1) openEdgeCount += 1;
    else if (tris.length > 2) nonManifoldEdgeCount += 1;
  }

  const isWatertight = openEdgeCount === 0 && nonManifoldEdgeCount === 0;
  if (!isWatertight) {
    return {
      triangleCount: validTriCount,
      uniqueVertexCount,
      surfaceAreaM2,
      isWatertight: false,
      openEdgeCount,
      nonManifoldEdgeCount,
      closedVolumeM3: 0
    };
  }

  // Build adjacency for connected components & consistent winding alignment
  const triNeighbors: number[][] = Array.from({ length: validTriCount }, () => []);
  for (const tris of edgeToTris.values()) {
    const t0 = tris[0];
    const t1 = tris[1];
    triNeighbors[t0].push(t1);
    triNeighbors[t1].push(t0);
  }

  const visited = new Uint8Array(validTriCount);
  let totalClosedVolumeM3 = 0;

  const sharesEdgeSameDirection = (t1: TriangleRecord, t2: TriangleRecord): boolean => {
    const e1s: [number, number][] = [
      [t1.a, t1.b],
      [t1.b, t1.c],
      [t1.c, t1.a]
    ];
    const e2s: [number, number][] = [
      [t2.a, t2.b],
      [t2.b, t2.c],
      [t2.c, t2.a]
    ];
    for (const [u1, v1] of e1s) {
      for (const [u2, v2] of e2s) {
        if (u1 === u2 && v1 === v2) return true;
      }
    }
    return false;
  };

  for (let start = 0; start < validTriCount; start++) {
    if (visited[start]) continue;

    // BFS this connected component and harmonize triangle winding
    const componentTris: number[] = [];
    const queue: number[] = [start];
    visited[start] = 1;

    while (queue.length > 0) {
      const currIdx = queue.shift()!;
      componentTris.push(currIdx);
      const currTri = triangles[currIdx];

      for (const nbrIdx of triNeighbors[currIdx]) {
        if (visited[nbrIdx]) continue;
        visited[nbrIdx] = 1;
        const nbrTri = triangles[nbrIdx];
        // Adjacent manifold triangles should traverse their shared edge in opposite directions
        if (sharesEdgeSameDirection(currTri, nbrTri)) {
          const tmp = nbrTri.b;
          nbrTri.b = nbrTri.c;
          nbrTri.c = tmp;
        }
        queue.push(nbrIdx);
      }
    }

    // Compute component centroid for numerical stability on distant coordinates
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let count = 0;
    for (const ti of componentTris) {
      const tri = triangles[ti];
      for (const vi of [tri.a, tri.b, tri.c]) {
        cx += uniquePositions[vi * 3];
        cy += uniquePositions[vi * 3 + 1];
        cz += uniquePositions[vi * 3 + 2];
        count += 1;
      }
    }
    cx /= count;
    cy /= count;
    cz /= count;

    let signedVol = 0;
    for (const ti of componentTris) {
      const tri = triangles[ti];
      const ax = uniquePositions[tri.a * 3] - cx;
      const ay = uniquePositions[tri.a * 3 + 1] - cy;
      const az = uniquePositions[tri.a * 3 + 2] - cz;

      const bx = uniquePositions[tri.b * 3] - cx;
      const by = uniquePositions[tri.b * 3 + 1] - cy;
      const bz = uniquePositions[tri.b * 3 + 2] - cz;

      const cxx = uniquePositions[tri.c * 3] - cx;
      const cyy = uniquePositions[tri.c * 3 + 1] - cy;
      const czz = uniquePositions[tri.c * 3 + 2] - cz;

      // (a x b) . c / 6
      const det =
        ax * (by * czz - bz * cyy) -
        ay * (bx * czz - bz * cxx) +
        az * (bx * cyy - by * cxx);
      signedVol += det / 6;
    }

    totalClosedVolumeM3 += Math.abs(signedVol);
  }

  return {
    triangleCount: validTriCount,
    uniqueVertexCount,
    surfaceAreaM2,
    isWatertight: true,
    openEdgeCount: 0,
    nonManifoldEdgeCount: 0,
    closedVolumeM3: totalClosedVolumeM3
  };
}

export function analyzeObjectMetrics(object: THREE.Object3D): GeometryMetrics {
  object.updateWorldMatrix(true, true);

  const meshes: THREE.Mesh[] = [];
  object.traverse((child) => {
    const m = child as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      meshes.push(m);
    }
  });

  const globalMin = new THREE.Vector3(Infinity, Infinity, Infinity);
  const globalMax = new THREE.Vector3(-Infinity, -Infinity, -Infinity);

  let totalTriangles = 0;
  let totalVertices = 0;
  let totalAreaM2 = 0;
  let totalClosedVolumeM3 = 0;
  let totalOpenEdges = 0;
  let totalNonManifoldEdges = 0;
  let allWatertight = meshes.length > 0;

  for (const mesh of meshes) {
    const res = analyzeSingleMesh(mesh, globalMin, globalMax);
    totalTriangles += res.triangleCount;
    totalVertices += res.uniqueVertexCount;
    totalAreaM2 += res.surfaceAreaM2;
    totalOpenEdges += res.openEdgeCount;
    totalNonManifoldEdges += res.nonManifoldEdgeCount;
    if (res.isWatertight) {
      totalClosedVolumeM3 += res.closedVolumeM3;
    } else {
      allWatertight = false;
    }
  }

  const hasValidBounds =
    Number.isFinite(globalMin.x) && Number.isFinite(globalMax.x);
  const widthMeters = hasValidBounds ? Math.max(0, globalMax.x - globalMin.x) : 0;
  const heightMeters = hasValidBounds ? Math.max(0, globalMax.y - globalMin.y) : 0;
  const depthMeters = hasValidBounds ? Math.max(0, globalMax.z - globalMin.z) : 0;

  const bboxVolume = widthMeters * heightMeters * depthMeters;
  const volumeMethod: VolumeMethod = allWatertight ? 'closed_mesh' : 'bounding_box';
  const volumeM3 = allWatertight ? totalClosedVolumeM3 : bboxVolume;

  const volumeMethodLabel =
    volumeMethod === 'closed_mesh'
      ? 'Geometría cerrada (malla hermética)'
      : 'Caja envolvente (AABB)';

  let volumeMethodDetail: string;
  if (volumeMethod === 'closed_mesh') {
    volumeMethodDetail =
      meshes.length > 1
        ? `Calculado mediante integración tetraédrica exacta sobre ${meshes.length} mallas cerradas sin aristas abiertas.`
        : 'Calculado mediante integración tetraédrica exacta sobre sólido cerrado sin aristas abiertas.';
  } else {
    const issues: string[] = [];
    if (totalOpenEdges > 0) {
      issues.push(`${totalOpenEdges} aristas abiertas`);
    }
    if (totalNonManifoldEdges > 0) {
      issues.push(`${totalNonManifoldEdges} aristas no-manifold`);
    }
    const reason =
      issues.length > 0
        ? `La geometría seleccionada no es un sólido cerrado (${issues.join(', ')}).`
        : 'La geometría seleccionada no conforma un sólido cerrado.';
    volumeMethodDetail = `${reason} Se muestra el volumen de su caja envolvente ortogonal (Ancho × Alto × Fondo).`;
  }

  const isMesh = Boolean((object as THREE.Mesh).isMesh);

  return {
    id: object.name?.trim() || object.uuid.slice(0, 8),
    uuid: object.uuid,
    name: object.name?.trim() || (isMesh ? 'Malla sin nombre' : 'Grupo sin nombre'),
    nodeType: isMesh ? 'mesh' : 'group',
    meshCount: meshes.length,
    triangleCount: totalTriangles,
    vertexCount: totalVertices,
    widthMeters,
    heightMeters,
    depthMeters,
    surfaceAreaM2: totalAreaM2,
    volumeM3,
    volumeMethod,
    volumeMethodLabel,
    volumeMethodDetail,
    isWatertight: allWatertight,
    openEdgeCount: totalOpenEdges,
    nonManifoldEdgeCount: totalNonManifoldEdges
  };
}

function isDescendantOfAny(
  candidate: THREE.Object3D,
  selectedSet: Set<THREE.Object3D>
): boolean {
  let curr = candidate.parent;
  while (curr) {
    if (selectedSet.has(curr)) return true;
    curr = curr.parent;
  }
  return false;
}

export function analyzeMultiObjectMetrics(
  objects: THREE.Object3D[]
): MultiSelectionMetrics | null {
  if (objects.length === 0) return null;

  const uniqueSet = new Set(objects);
  const topObjects = Array.from(uniqueSet).filter(
    (obj) => !isDescendantOfAny(obj, uniqueSet)
  );
  if (topObjects.length === 0) return null;

  const combinedBox = new THREE.Box3();
  const objBox = new THREE.Box3();
  let totalVolumeM3 = 0;
  let closedCount = 0;
  let boundingBoxCount = 0;
  const names: string[] = [];
  const tags = new Set<string>();

  for (const obj of topObjects) {
    obj.updateWorldMatrix(true, true);
    objBox.setFromObject(obj);
    if (!objBox.isEmpty()) {
      combinedBox.union(objBox);
    }

    const m = analyzeObjectMetrics(obj);
    totalVolumeM3 += m.volumeM3;
    if (m.volumeMethod === 'closed_mesh') closedCount += 1;
    else boundingBoxCount += 1;

    names.push(m.name);
    tags.add(resolveObjectTag(obj));
  }

  const widthMeters = combinedBox.isEmpty()
    ? 0
    : Math.max(0, combinedBox.max.x - combinedBox.min.x);
  const heightMeters = combinedBox.isEmpty()
    ? 0
    : Math.max(0, combinedBox.max.y - combinedBox.min.y);
  const depthMeters = combinedBox.isEmpty()
    ? 0
    : Math.max(0, combinedBox.max.z - combinedBox.min.z);

  const volumeMethodSummary: MultiSelectionMetrics['volumeMethodSummary'] =
    closedCount > 0 && boundingBoxCount > 0
      ? 'mixed'
      : closedCount > 0
        ? 'closed_mesh'
        : 'bounding_box';

  const commonTag =
    tags.size === 1 ? Array.from(tags)[0] : resolveObjectTag(topObjects[0]);

  return {
    count: topObjects.length,
    names,
    commonTag,
    widthMeters,
    heightMeters,
    depthMeters,
    totalVolumeM3,
    volumeMethodSummary,
    closedCount,
    boundingBoxCount
  };
}
