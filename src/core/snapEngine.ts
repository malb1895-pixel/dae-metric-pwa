import * as THREE from 'three';
import type { SnapResult } from '../types/model';

const QUANT_SCALE = 1e5;
const SHARP_DIHEDRAL_COS = Math.cos((5 * Math.PI) / 180); // ~5 degrees

export interface MeshSnapData {
  /** Welded unique vertices in world space [x0, y0, z0, ...] */
  vertices: Float32Array;
  /** Feature edges in world space [ax0, ay0, az0, bx0, by0, bz0, ...] */
  featureEdges: Float32Array;
  /** Deduplicated centers in world space (edge midpoints, coplanar face centroids, bbox center) */
  centers: Float32Array;
  /** Principal centerline axis segments [ax0, ay0, az0, bx0, by0, bz0, ...] */
  axes: Float32Array;
  /** Axis labels matching each segment in axes */
  axisLabels: ('X' | 'Y' | 'Z')[];
  /** World-space bounding box for fast 2D cursor culling */
  boundingBox: THREE.Box3;
}

const snapCache = new WeakMap<THREE.Mesh, { version: number; data: MeshSnapData }>();

function quantKey(x: number, y: number, z: number): string {
  const qx = Math.round(x * QUANT_SCALE) || 0;
  const qy = Math.round(y * QUANT_SCALE) || 0;
  const qz = Math.round(z * QUANT_SCALE) || 0;
  return `${qx},${qy},${qz}`;
}

function findRoot(parent: Int32Array, x: number): number {
  let root = x;
  while (parent[root] !== root) {
    root = parent[root];
  }
  let curr = x;
  while (curr !== root) {
    const next = parent[curr];
    parent[curr] = root;
    curr = next;
  }
  return root;
}

function unionTris(parent: Int32Array, a: number, b: number): void {
  const ra = findRoot(parent, a);
  const rb = findRoot(parent, b);
  if (ra !== rb) {
    parent[rb] = ra;
  }
}

export function buildMeshSnapData(mesh: THREE.Mesh): MeshSnapData {
  mesh.updateWorldMatrix(true, false);
  const geometry = mesh.geometry;
  const posAttr = geometry.getAttribute('position');
  const boundingBox = new THREE.Box3();

  if (!posAttr || posAttr.count === 0) {
    return {
      vertices: new Float32Array(0),
      featureEdges: new Float32Array(0),
      centers: new Float32Array(0),
      axes: new Float32Array(0),
      axisLabels: [],
      boundingBox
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
    boundingBox.expandByPoint(v);
    return idx;
  };

  interface EdgeIncidence {
    u: number;
    v: number;
    normals: THREE.Vector3[];
    tris: number[];
  }
  const edgeMap = new Map<string, EdgeIncidence>();

  const triValid = new Uint8Array(rawTriCount);
  const triNormals = new Float32Array(rawTriCount * 3);
  const triAreas = new Float32Array(rawTriCount);
  const triCentroids = new Float32Array(rawTriCount * 3);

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

    triValid[t] = 1;
    triNormals[t * 3] = normal.x;
    triNormals[t * 3 + 1] = normal.y;
    triNormals[t * 3 + 2] = normal.z;
    triAreas[t] = 0.5 * len;
    triCentroids[t * 3] = (vA.x + vB.x + vC.x) / 3;
    triCentroids[t * 3 + 1] = (vA.y + vB.y + vC.y) / 3;
    triCentroids[t * 3 + 2] = (vA.z + vB.z + vC.z) / 3;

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
        entry = { u, v, normals: [], tris: [] };
        edgeMap.set(key, entry);
      }
      entry.normals.push(normal);
      entry.tris.push(t);
    }
  }

  const parent = new Int32Array(rawTriCount);
  for (let t = 0; t < rawTriCount; t++) {
    parent[t] = t;
  }

  const centerKeys = new Set<string>();
  const centers: number[] = [];
  const addCenter = (x: number, y: number, z: number) => {
    const key = quantKey(x, y, z);
    if (centerKeys.has(key)) return;
    centerKeys.add(key);
    centers.push(x, y, z);
  };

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
      } else if (edge.tris.length === 2) {
        unionTris(parent, edge.tris[0], edge.tris[1]);
      }
    }
    if (isFeature) {
      const ax = uniqueVerts[edge.u * 3];
      const ay = uniqueVerts[edge.u * 3 + 1];
      const az = uniqueVerts[edge.u * 3 + 2];
      const bx = uniqueVerts[edge.v * 3];
      const by = uniqueVerts[edge.v * 3 + 1];
      const bz = uniqueVerts[edge.v * 3 + 2];
      featureEdges.push(ax, ay, az, bx, by, bz);
      // Edge midpoint center
      addCenter((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
    }
  }

  // Coplanar face group centroids
  const faceGroups = new Map<
    number,
    { sx: number; sy: number; sz: number; area: number }
  >();
  for (let t = 0; t < rawTriCount; t++) {
    if (!triValid[t]) continue;
    const root = findRoot(parent, t);
    const area = triAreas[t];
    let acc = faceGroups.get(root);
    if (!acc) {
      acc = { sx: 0, sy: 0, sz: 0, area: 0 };
      faceGroups.set(root, acc);
    }
    acc.sx += triCentroids[t * 3] * area;
    acc.sy += triCentroids[t * 3 + 1] * area;
    acc.sz += triCentroids[t * 3 + 2] * area;
    acc.area += area;
  }
  for (const grp of faceGroups.values()) {
    if (grp.area > 0) {
      addCenter(grp.sx / grp.area, grp.sy / grp.area, grp.sz / grp.area);
    }
  }

  const axes: number[] = [];
  const axisLabels: ('X' | 'Y' | 'Z')[] = [];

  if (!boundingBox.isEmpty()) {
    const cx = (boundingBox.min.x + boundingBox.max.x) * 0.5;
    const cy = (boundingBox.min.y + boundingBox.max.y) * 0.5;
    const cz = (boundingBox.min.z + boundingBox.max.z) * 0.5;
    addCenter(cx, cy, cz);

    const spanX = boundingBox.max.x - boundingBox.min.x;
    const spanY = boundingBox.max.y - boundingBox.min.y;
    const spanZ = boundingBox.max.z - boundingBox.min.z;

    if (spanX > 1e-4) {
      axes.push(boundingBox.min.x, cy, cz, boundingBox.max.x, cy, cz);
      axisLabels.push('X');
    }
    if (spanY > 1e-4) {
      axes.push(cx, boundingBox.min.y, cz, cx, boundingBox.max.y, cz);
      axisLabels.push('Y');
    }
    if (spanZ > 1e-4) {
      axes.push(cx, cy, boundingBox.min.z, cx, cy, boundingBox.max.z);
      axisLabels.push('Z');
    }
  }

  return {
    vertices: new Float32Array(uniqueVerts),
    featureEdges: new Float32Array(featureEdges),
    centers: new Float32Array(centers),
    axes: new Float32Array(axes),
    axisLabels,
    boundingBox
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

const _projVec = new THREE.Vector3();
const _cursorScreen = new THREE.Vector2();
const _candScreen = new THREE.Vector2();
const _candPoint = new THREE.Vector3();
const _segA = new THREE.Vector3();
const _segB = new THREE.Vector3();
const _segE = new THREE.Vector3();
const _w0 = new THREE.Vector3();
const _segClosest = new THREE.Vector3();
const _boxCorner = new THREE.Vector3();
const _camDir = new THREE.Vector3();
const _planeDelta = new THREE.Vector3();
const _refOrigin = new THREE.Vector3();
const _refDir = new THREE.Vector3();
const _fallbackTarget = new THREE.Vector3();
const _rayFallback = new THREE.Ray();

const AXIS_DIRS: readonly { label: 'X' | 'Y' | 'Z'; x: number; y: number; z: number }[] = [
  { label: 'X', x: 1, y: 0, z: 0 },
  { label: 'Y', x: 0, y: 1, z: 0 },
  { label: 'Z', x: 0, y: 0, z: 1 }
];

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

function closestPointOnSegmentToRay(
  segA: THREE.Vector3,
  segB: THREE.Vector3,
  ray: THREE.Ray,
  outPoint: THREE.Vector3
): boolean {
  _segE.subVectors(segB, segA);
  const c = _segE.lengthSq();
  if (c < 1e-12) {
    outPoint.copy(segA);
    return _w0.subVectors(outPoint, ray.origin).dot(ray.direction) > 1e-6;
  }

  _w0.subVectors(ray.origin, segA);
  const b = ray.direction.dot(_segE);
  const d = ray.direction.dot(_w0);
  const e = _segE.dot(_w0);
  const denom = c - b * b;

  let t: number;
  if (denom < 1e-12) {
    t = Math.max(0, Math.min(1, e / c));
  } else {
    t = Math.max(0, Math.min(1, (e - b * d) / denom));
  }

  const s = b * t - d;
  if (s <= 1e-6) return false;

  outPoint.copy(segA).addScaledVector(_segE, t);
  return true;
}

function closestPointOnInfiniteLineToRay(
  lineOrigin: THREE.Vector3,
  lineDir: THREE.Vector3,
  ray: THREE.Ray,
  outPoint: THREE.Vector3
): boolean {
  _w0.subVectors(ray.origin, lineOrigin);
  const b = ray.direction.dot(lineDir);
  const denom = 1 - b * b;
  if (denom < 1e-6) return false;

  const d = ray.direction.dot(_w0);
  const e = lineDir.dot(_w0);
  const s = (b * e - d) / denom;
  if (s <= 1e-6) return false;

  const t = (e - b * d) / denom;
  outPoint.copy(lineOrigin).addScaledVector(lineDir, t);
  return true;
}

function boxIntersectsCursorScreen(
  box: THREE.Box3,
  camera: THREE.Camera,
  width: number,
  height: number,
  cursorX: number,
  cursorY: number,
  padPx: number
): boolean {
  if (box.isEmpty()) return false;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let ix = 0; ix < 2; ix++) {
    const x = ix === 0 ? box.min.x : box.max.x;
    for (let iy = 0; iy < 2; iy++) {
      const y = iy === 0 ? box.min.y : box.max.y;
      for (let iz = 0; iz < 2; iz++) {
        const z = iz === 0 ? box.min.z : box.max.z;
        _boxCorner.set(x, y, z).project(camera);
        if (_boxCorner.z < -1 || _boxCorner.z > 1) {
          // Box straddles near/far clip plane: keep conservatively
          return true;
        }
        const sx = (_boxCorner.x * 0.5 + 0.5) * width;
        const sy = (-_boxCorner.y * 0.5 + 0.5) * height;
        if (sx < minX) minX = sx;
        if (sy < minY) minY = sy;
        if (sx > maxX) maxX = sx;
        if (sy > maxY) maxY = sy;
      }
    }
  }

  return (
    cursorX >= minX - padPx &&
    cursorX <= maxX + padPx &&
    cursorY >= minY - padPx &&
    cursorY <= maxY + padPx
  );
}

function intersectFallbackPlane(
  ray: THREE.Ray,
  camera: THREE.Camera,
  referencePoint: [number, number, number] | null | undefined,
  fallbackPlaneY: number,
  fallbackCenter: THREE.Vector3
): [number, number, number] {
  if (referencePoint) {
    _fallbackTarget.set(referencePoint[0], referencePoint[1], referencePoint[2]);
  } else {
    _fallbackTarget.copy(fallbackCenter);
  }
  const targetY = referencePoint ? referencePoint[1] : fallbackPlaneY;
  const camDistToTarget = ray.origin.distanceTo(_fallbackTarget);

  if (Math.abs(ray.direction.y) > 0.15) {
    const t = (targetY - ray.origin.y) / ray.direction.y;
    if (t > 0 && t <= Math.max(50, camDistToTarget * 4)) {
      return [
        ray.origin.x + ray.direction.x * t,
        targetY,
        ray.origin.z + ray.direction.z * t
      ];
    }
  }

  camera.getWorldDirection(_camDir);
  const denom = _camDir.dot(ray.direction);
  if (Math.abs(denom) > 1e-5) {
    const t = _planeDelta.subVectors(_fallbackTarget, ray.origin).dot(_camDir) / denom;
    if (t > 0) {
      return [
        ray.origin.x + ray.direction.x * t,
        ray.origin.y + ray.direction.y * t,
        ray.origin.z + ray.direction.z * t
      ];
    }
  }

  const dist = Math.max(1, camDistToTarget);
  return [
    ray.origin.x + ray.direction.x * dist,
    ray.origin.y + ray.direction.y * dist,
    ray.origin.z + ray.direction.z * dist
  ];
}

export interface SceneSnapParams {
  ray: THREE.Ray;
  cursorX: number;
  cursorY: number;
  camera: THREE.Camera;
  viewportWidth: number;
  viewportHeight: number;
  hit: THREE.Intersection | null;
  visibleMeshes: THREE.Mesh[];
  snapEnabled: boolean;
  snapRadiusPx?: number;
  referencePoint?: [number, number, number] | null;
  fallbackPlaneY?: number;
  fallbackCenter?: THREE.Vector3;
}

export function findSceneSnapPoint(params: SceneSnapParams): SnapResult {
  const {
    ray,
    cursorX,
    cursorY,
    camera,
    viewportWidth,
    viewportHeight,
    hit,
    visibleMeshes,
    snapEnabled,
    snapRadiusPx = 14,
    referencePoint = null,
    fallbackPlaneY = 0,
    fallbackCenter = _fallbackTarget.set(0, fallbackPlaneY, 0)
  } = params;

  const targetName = hit?.object?.name?.trim() || (hit ? 'Superficie' : 'Plano libre');
  const fallbackPoint: [number, number, number] = hit
    ? [hit.point.x, hit.point.y, hit.point.z]
    : intersectFallbackPlane(ray, camera, referencePoint, fallbackPlaneY, fallbackCenter);

  const fallback: SnapResult = {
    point: fallbackPoint,
    type: 'surface',
    targetName,
    distanceToRay: 0
  };

  if (!snapEnabled) {
    return fallback;
  }

  _cursorScreen.set(cursorX, cursorY);

  const hitMesh = hit && (hit.object as THREE.Mesh).isMesh ? (hit.object as THREE.Mesh) : null;
  const maxAllowedDist = hit
    ? hit.distance + Math.max(0.15, hit.distance * 0.03)
    : Infinity;

  const candidateMeshes: THREE.Mesh[] = [];
  const seenMeshes = new Set<THREE.Mesh>();

  if (hitMesh) {
    candidateMeshes.push(hitMesh);
    seenMeshes.add(hitMesh);
  }

  const cullPadPx = Math.max(24, snapRadiusPx * 1.6);
  for (const mesh of visibleMeshes) {
    if (seenMeshes.has(mesh) || !mesh.geometry) continue;
    const data = getMeshSnapData(mesh);
    if (
      boxIntersectsCursorScreen(
        data.boundingBox,
        camera,
        viewportWidth,
        viewportHeight,
        cursorX,
        cursorY,
        cullPadPx
      )
    ) {
      seenMeshes.add(mesh);
      candidateMeshes.push(mesh);
    }
  }

  const isBetterMatch = (
    distPx: number,
    bestDistPx: number,
    camDist: number,
    bestCamDist: number
  ): boolean => {
    if (distPx < bestDistPx - 0.75) return true;
    if (distPx <= bestDistPx + 0.75 && camDist < bestCamDist) return true;
    return false;
  };

  // 1. Priority: Vertex (Esquina)
  let bestVertexDistPx = snapRadiusPx;
  let bestVertexCamDist = Infinity;
  let bestVertexPoint: [number, number, number] | null = null;
  let bestVertexName = targetName;

  for (const mesh of candidateMeshes) {
    const verts = getMeshSnapData(mesh).vertices;
    const meshName = mesh.name?.trim() || 'Esquina';
    for (let i = 0; i < verts.length; i += 3) {
      _candPoint.set(verts[i], verts[i + 1], verts[i + 2]);
      const camDist = camera.position.distanceTo(_candPoint);
      if (hit && mesh !== hitMesh && camDist > maxAllowedDist) continue;
      if (!projectToScreen(_candPoint, camera, viewportWidth, viewportHeight, _candScreen)) {
        continue;
      }
      const distPx = _candScreen.distanceTo(_cursorScreen);
      if (
        distPx <= snapRadiusPx &&
        isBetterMatch(distPx, bestVertexDistPx, camDist, bestVertexCamDist)
      ) {
        bestVertexDistPx = distPx;
        bestVertexCamDist = camDist;
        bestVertexPoint = [_candPoint.x, _candPoint.y, _candPoint.z];
        bestVertexName = meshName;
      }
    }
  }

  if (bestVertexPoint) {
    return {
      point: bestVertexPoint,
      type: 'vertex',
      targetName: bestVertexName,
      distanceToRay: bestVertexDistPx
    };
  }

  // 2. Priority: Center (Centro de arista, cara o volumen)
  let bestCenterDistPx = snapRadiusPx;
  let bestCenterCamDist = Infinity;
  let bestCenterPoint: [number, number, number] | null = null;
  let bestCenterName = targetName;

  for (const mesh of candidateMeshes) {
    const centers = getMeshSnapData(mesh).centers;
    const meshName = mesh.name?.trim() || 'Centro';
    for (let i = 0; i < centers.length; i += 3) {
      _candPoint.set(centers[i], centers[i + 1], centers[i + 2]);
      const camDist = camera.position.distanceTo(_candPoint);
      if (hit && mesh !== hitMesh && camDist > maxAllowedDist) continue;
      if (!projectToScreen(_candPoint, camera, viewportWidth, viewportHeight, _candScreen)) {
        continue;
      }
      const distPx = _candScreen.distanceTo(_cursorScreen);
      if (
        distPx <= snapRadiusPx &&
        isBetterMatch(distPx, bestCenterDistPx, camDist, bestCenterCamDist)
      ) {
        bestCenterDistPx = distPx;
        bestCenterCamDist = camDist;
        bestCenterPoint = [_candPoint.x, _candPoint.y, _candPoint.z];
        bestCenterName = meshName;
      }
    }
  }

  if (bestCenterPoint) {
    return {
      point: bestCenterPoint,
      type: 'center',
      targetName: bestCenterName,
      distanceToRay: bestCenterDistPx
    };
  }

  // 3. Priority: Feature edge (Borde)
  let bestEdgeDistPx = snapRadiusPx;
  let bestEdgeCamDist = Infinity;
  let bestEdgePoint: [number, number, number] | null = null;
  let bestEdgeGuide: [[number, number, number], [number, number, number]] | undefined;
  let bestEdgeName = targetName;

  for (const mesh of candidateMeshes) {
    const edges = getMeshSnapData(mesh).featureEdges;
    const meshName = mesh.name?.trim() || 'Borde';
    for (let i = 0; i < edges.length; i += 6) {
      _segA.set(edges[i], edges[i + 1], edges[i + 2]);
      _segB.set(edges[i + 3], edges[i + 4], edges[i + 5]);
      if (!closestPointOnSegmentToRay(_segA, _segB, ray, _segClosest)) continue;
      const camDist = camera.position.distanceTo(_segClosest);
      if (hit && mesh !== hitMesh && camDist > maxAllowedDist) continue;
      if (!projectToScreen(_segClosest, camera, viewportWidth, viewportHeight, _candScreen)) {
        continue;
      }
      const distPx = _candScreen.distanceTo(_cursorScreen);
      if (
        distPx <= snapRadiusPx &&
        isBetterMatch(distPx, bestEdgeDistPx, camDist, bestEdgeCamDist)
      ) {
        bestEdgeDistPx = distPx;
        bestEdgeCamDist = camDist;
        bestEdgePoint = [_segClosest.x, _segClosest.y, _segClosest.z];
        bestEdgeGuide = [
          [_segA.x, _segA.y, _segA.z],
          [_segB.x, _segB.y, _segB.z]
        ];
        bestEdgeName = meshName;
      }
    }
  }

  if (bestEdgePoint) {
    return {
      point: bestEdgePoint,
      type: 'edge',
      targetName: bestEdgeName,
      distanceToRay: bestEdgeDistPx,
      guideSegment: bestEdgeGuide
    };
  }

  // 4. Priority: Axis (Ejes desde el punto de inicio y ejes principales del objeto)
  let bestAxisDistPx = snapRadiusPx;
  let bestAxisCamDist = Infinity;
  let bestAxisPoint: [number, number, number] | null = null;
  let bestAxisLabel: 'X' | 'Y' | 'Z' | undefined;
  let bestAxisGuide: [[number, number, number], [number, number, number]] | undefined;
  let bestAxisName = targetName;

  if (referencePoint) {
    _refOrigin.set(referencePoint[0], referencePoint[1], referencePoint[2]);
    for (const axis of AXIS_DIRS) {
      _refDir.set(axis.x, axis.y, axis.z);
      if (!closestPointOnInfiniteLineToRay(_refOrigin, _refDir, ray, _segClosest)) {
        continue;
      }
      const camDist = camera.position.distanceTo(_segClosest);
      if (!projectToScreen(_segClosest, camera, viewportWidth, viewportHeight, _candScreen)) {
        continue;
      }
      const distPx = _candScreen.distanceTo(_cursorScreen);
      if (
        distPx <= snapRadiusPx &&
        isBetterMatch(distPx, bestAxisDistPx, camDist, bestAxisCamDist)
      ) {
        bestAxisDistPx = distPx;
        bestAxisCamDist = camDist;
        bestAxisPoint = [_segClosest.x, _segClosest.y, _segClosest.z];
        bestAxisLabel = axis.label;
        bestAxisGuide = [
          [referencePoint[0], referencePoint[1], referencePoint[2]],
          [_segClosest.x, _segClosest.y, _segClosest.z]
        ];
        bestAxisName = `Eje ${axis.label}`;
      }
    }
  }

  for (const mesh of candidateMeshes) {
    const data = getMeshSnapData(mesh);
    const axes = data.axes;
    const meshName = mesh.name?.trim() || 'Eje';
    for (let i = 0; i < axes.length; i += 6) {
      const label = data.axisLabels[i / 6];
      _segA.set(axes[i], axes[i + 1], axes[i + 2]);
      _segB.set(axes[i + 3], axes[i + 4], axes[i + 5]);
      if (!closestPointOnSegmentToRay(_segA, _segB, ray, _segClosest)) continue;
      const camDist = camera.position.distanceTo(_segClosest);
      if (hit && mesh !== hitMesh && camDist > maxAllowedDist) continue;
      if (!projectToScreen(_segClosest, camera, viewportWidth, viewportHeight, _candScreen)) {
        continue;
      }
      const distPx = _candScreen.distanceTo(_cursorScreen);
      if (
        distPx <= snapRadiusPx &&
        isBetterMatch(distPx, bestAxisDistPx, camDist, bestAxisCamDist)
      ) {
        bestAxisDistPx = distPx;
        bestAxisCamDist = camDist;
        bestAxisPoint = [_segClosest.x, _segClosest.y, _segClosest.z];
        bestAxisLabel = label;
        bestAxisGuide = [
          [_segA.x, _segA.y, _segA.z],
          [_segB.x, _segB.y, _segB.z]
        ];
        bestAxisName = meshName;
      }
    }
  }

  if (bestAxisPoint) {
    return {
      point: bestAxisPoint,
      type: 'axis',
      targetName: bestAxisName,
      distanceToRay: bestAxisDistPx,
      axisLabel: bestAxisLabel,
      guideSegment: bestAxisGuide
    };
  }

  // 5. Fallback: surface hit or free reference plane
  return fallback;
}

export function findBestSnapPoint(
  hit: THREE.Intersection,
  camera: THREE.Camera,
  viewportWidth: number,
  viewportHeight: number,
  snapEnabled: boolean,
  snapRadiusPx = 14,
  referencePoint?: [number, number, number] | null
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

  if (!projectToScreen(hit.point, camera, viewportWidth, viewportHeight, _candScreen)) {
    return fallback;
  }

  _rayFallback.origin.copy(camera.position);
  _rayFallback.direction.copy(hit.point).sub(camera.position);
  if (_rayFallback.direction.lengthSq() < 1e-12) {
    _rayFallback.direction.set(0, 0, -1);
  } else {
    _rayFallback.direction.normalize();
  }

  return findSceneSnapPoint({
    ray: _rayFallback,
    cursorX: _candScreen.x,
    cursorY: _candScreen.y,
    camera,
    viewportWidth,
    viewportHeight,
    hit,
    visibleMeshes: [hit.object as THREE.Mesh],
    snapEnabled,
    snapRadiusPx,
    referencePoint
  });
}
