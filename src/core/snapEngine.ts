import * as THREE from 'three';
import type { SnapResult } from '../types/model';

const QUANT_SCALE = 1e5;
const SHARP_DIHEDRAL_COS = Math.cos((5 * Math.PI) / 180); // ~5 degrees

export interface MeshSnapData {
  /** Welded unique vertices in world space [x0, y0, z0, ...] */
  vertices: Float32Array;
  /** Feature edges in world space [ax0, ay0, az0, bx0, by0, bz0, ...] */
  featureEdges: Float32Array;
}

const snapCache = new WeakMap<THREE.Mesh, { version: number; data: MeshSnapData }>();

function quantKey(x: number, y: number, z: number): string {
  const qx = Math.round(x * QUANT_SCALE) || 0;
  const qy = Math.round(y * QUANT_SCALE) || 0;
  const qz = Math.round(z * QUANT_SCALE) || 0;
  return `${qx},${qy},${qz}`;
}

export function buildMeshSnapData(mesh: THREE.Mesh): MeshSnapData {
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry;
  const posAttr = geometry.getAttribute('position');
  if (!posAttr || posAttr.count === 0) {
    return {
      vertices: new Float32Array(0),
      featureEdges: new Float32Array(0)
    };
  }

  const indexAttr = geometry.getIndex();
  const totalIndices = indexAttr ? indexAttr.count : posAttr.count;
  const rawTriCount = Math.floor(totalIndices / 3);

  const vertexMap = new Map<string, number>();
  const uniqueVerts: number[] = [];

  const getWelded = (v: THREE.Vector3): number => {
    const key = quantKey(v.x, v.y, v.z);
    const existing = vertexMap.get(key);
    if (existing !== undefined) return existing;
    const idx = uniqueVerts.length / 3;
    vertexMap.set(key, idx);
    uniqueVerts.push(v.x, v.y, v.z);
    return idx;
  };

  interface EdgeIncidence {
    u: number;
    v: number;
    normals: THREE.Vector3[];
  }
  const edgeMap = new Map<string, EdgeIncidence>();

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();

  for (let t = 0; t < rawTriCount; t++) {
    const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
    const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;

    vA.fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
    vB.fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
    vC.fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);

    e1.subVectors(vB, vA);
    e2.subVectors(vC, vA);
    const normal = new THREE.Vector3().crossVectors(e1, e2);
    const len = normal.length();
    if (len < 1e-10) continue;
    normal.divideScalar(len);

    const wa = getWelded(vA);
    const wb = getWelded(vB);
    const wc = getWelded(vC);
    if (wa === wb || wb === wc || wc === wa) continue;

    const pairs: [number, number][] = [
      [wa, wb],
      [wb, wc],
      [wc, wa]
    ];
    for (const [a, b] of pairs) {
      const u = Math.min(a, b);
      const v = Math.max(a, b);
      const key = `${u}|${v}`;
      let entry = edgeMap.get(key);
      if (!entry) {
        entry = { u, v, normals: [] };
        edgeMap.set(key, entry);
      }
      entry.normals.push(normal);
    }
  }

  const featureEdges: number[] = [];
  for (const edge of edgeMap.values()) {
    let isFeature = false;
    if (edge.normals.length !== 2) {
      // Boundary edge (1) or non-manifold (>2)
      isFeature = true;
    } else {
      const dot = Math.abs(edge.normals[0].dot(edge.normals[1]));
      if (dot < SHARP_DIHEDRAL_COS) {
        isFeature = true;
      }
    }
    if (isFeature) {
      featureEdges.push(
        uniqueVerts[edge.u * 3],
        uniqueVerts[edge.u * 3 + 1],
        uniqueVerts[edge.u * 3 + 2],
        uniqueVerts[edge.v * 3],
        uniqueVerts[edge.v * 3 + 1],
        uniqueVerts[edge.v * 3 + 2]
      );
    }
  }

  return {
    vertices: new Float32Array(uniqueVerts),
    featureEdges: new Float32Array(featureEdges)
  };
}

export function getMeshSnapData(mesh: THREE.Mesh): MeshSnapData {
  const posAttr = mesh.geometry.getAttribute('position');
  const version = posAttr
    ? 'version' in posAttr
      ? posAttr.version
      : posAttr.data.version
    : 0;
  const cached = snapCache.get(mesh);
  if (cached && cached.version === version) {
    return cached.data;
  }
  const data = buildMeshSnapData(mesh);
  snapCache.set(mesh, { version, data });
  return data;
}

function projectToScreen(
  point: THREE.Vector3,
  camera: THREE.Camera,
  width: number,
  height: number,
  out: THREE.Vector2
): boolean {
  const proj = _projVec.copy(point).project(camera);
  if (proj.z < -1 || proj.z > 1) return false;
  out.set((proj.x * 0.5 + 0.5) * width, (-proj.y * 0.5 + 0.5) * height);
  return true;
}

const _projVec = new THREE.Vector3();
const _hitScreen = new THREE.Vector2();
const _candScreen = new THREE.Vector2();
const _candPoint = new THREE.Vector3();
const _segA = new THREE.Vector3();
const _segB = new THREE.Vector3();
const _segClosest = new THREE.Vector3();
const _line = new THREE.Line3();

export function findBestSnapPoint(
  hit: THREE.Intersection,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  snapEnabled: boolean,
  snapRadiusPx = 14
): SnapResult {
  const targetName = hit.object?.name?.trim() || 'Superficie';
  const fallback: SnapResult = {
    point: [hit.point.x, hit.point.y, hit.point.z],
    type: 'surface',
    targetName,
    distanceToRay: 0
  };

  if (!snapEnabled || !(hit.object as THREE.Mesh).isMesh) {
    return fallback;
  }

  const mesh = hit.object as THREE.Mesh;
  if (!projectToScreen(hit.point, camera, viewportWidth, viewportHeight, _hitScreen)) {
    return fallback;
  }

  const data = getMeshSnapData(mesh);

  // 1. Priority: Nearest vertex within snapRadiusPx
  let bestVertexDistPx = snapRadiusPx;
  let bestVertexPoint: [number, number, number] | null = null;

  const verts = data.vertices;
  for (let i = 0; i < verts.length; i += 3) {
    _candPoint.set(verts[i], verts[i + 1], verts[i + 2]);
    if (!projectToScreen(_candPoint, camera, viewportWidth, viewportHeight, _candScreen)) {
      continue;
    }
    const distPx = _candScreen.distanceTo(_hitScreen);
    if (distPx <= bestVertexDistPx) {
      bestVertexDistPx = distPx;
      bestVertexPoint = [_candPoint.x, _candPoint.y, _candPoint.z];
    }
  }

  if (bestVertexPoint) {
    return {
      point: bestVertexPoint,
      type: 'vertex',
      targetName,
      distanceToRay: bestVertexDistPx
    };
  }

  // 2. Priority: Nearest point on a feature edge within snapRadiusPx
  let bestEdgeDistPx = snapRadiusPx;
  let bestEdgePoint: [number, number, number] | null = null;

  const edges = data.featureEdges;
  for (let i = 0; i < edges.length; i += 6) {
    _segA.set(edges[i], edges[i + 1], edges[i + 2]);
    _segB.set(edges[i + 3], edges[i + 4], edges[i + 5]);
    _line.set(_segA, _segB);
    _line.closestPointToPoint(hit.point, true, _segClosest);

    if (!projectToScreen(_segClosest, camera, viewportWidth, viewportHeight, _candScreen)) {
      continue;
    }
    const distPx = _candScreen.distanceTo(_hitScreen);
    if (distPx <= bestEdgeDistPx) {
      bestEdgeDistPx = distPx;
      bestEdgePoint = [_segClosest.x, _segClosest.y, _segClosest.z];
    }
  }

  if (bestEdgePoint) {
    return {
      point: bestEdgePoint,
      type: 'edge',
      targetName,
      distanceToRay: bestEdgeDistPx
    };
  }

  // 3. Fallback: exact surface raycast hit point
  return fallback;
}
