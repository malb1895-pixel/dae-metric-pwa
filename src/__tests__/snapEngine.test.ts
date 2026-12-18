import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  buildMeshSnapData,
  findBestSnapPoint,
  findSceneSnapPoint
} from '../core/snapEngine';

describe('snapEngine', () => {
  it('filters out coplanar triangulation diagonals and keeps perimeter/sharp feature edges', () => {
    // 1x1 flat square quad made of 2 triangles
    const quad = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(quad, new THREE.MeshBasicMaterial());
    const data = buildMeshSnapData(mesh);

    // 4 unique corners
    expect(data.vertices.length / 3).toBe(4);
    // 4 outer boundary edges (the interior diagonal has dot=1 so it is NOT a feature edge)
    expect(data.featureEdges.length / 6).toBe(4);
    // 4 edge midpoints + 1 face centroid/bbox center = 5 unique centers
    expect(data.centers.length / 3).toBe(5);
  });

  it('prioritizes vertex snap over edge and surface when within snap radius', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Hit slightly inside the front-top-right corner (1, 1, 1)
    const hit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.98, 0.98, 1),
      object: mesh
    };

    const res = findBestSnapPoint(hit, camera, 800, 800, true, 18);
    expect(res.type).toBe('vertex');
    expect(res.point[0]).toBeCloseTo(1, 4);
    expect(res.point[1]).toBeCloseTo(1, 4);
    expect(res.point[2]).toBeCloseTo(1, 4);
  });

  it('snaps to edge when away from vertices and midpoints but near a sharp edge', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Near top front edge away from midpoint (0.35, 1, 1)
    const hit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.35, 0.98, 1),
      object: mesh
    };

    const res = findBestSnapPoint(hit, camera, 800, 800, true, 18);
    expect(res.type).toBe('edge');
    expect(res.point[0]).toBeCloseTo(0.35, 2);
    expect(res.point[1]).toBeCloseTo(1, 4);
    expect(res.point[2]).toBeCloseTo(1, 4);
    expect(res.guideSegment).toBeDefined();
  });

  it('snaps to edge midpoint and planar face centroid as center', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Edge midpoint (0, 1, 1)
    const edgeMidHit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0, 0.98, 1),
      object: mesh
    };
    const edgeMidRes = findBestSnapPoint(edgeMidHit, camera, 800, 800, true, 18);
    expect(edgeMidRes.type).toBe('center');
    expect(edgeMidRes.point[0]).toBeCloseTo(0, 4);
    expect(edgeMidRes.point[1]).toBeCloseTo(1, 4);
    expect(edgeMidRes.point[2]).toBeCloseTo(1, 4);

    // Front face centroid (0, 0, 1)
    const faceCenterHit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.02, -0.02, 1),
      object: mesh
    };
    const faceCenterRes = findBestSnapPoint(
      faceCenterHit,
      camera,
      800,
      800,
      true,
      18
    );
    expect(faceCenterRes.type).toBe('center');
    expect(faceCenterRes.point[0]).toBeCloseTo(0, 4);
    expect(faceCenterRes.point[1]).toBeCloseTo(0, 4);
    expect(faceCenterRes.point[2]).toBeCloseTo(1, 4);
  });

  it('snaps to mesh centerline axis and reference-point X/Y/Z axes', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Near horizontal centerline axis Y=0 on front face away from center (0.45, 0.02, 1)
    const meshAxisHit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.45, 0.02, 1),
      object: mesh
    };
    const meshAxisRes = findBestSnapPoint(meshAxisHit, camera, 800, 800, true, 18);
    expect(meshAxisRes.type).toBe('axis');
    expect(meshAxisRes.axisLabel).toBe('X');
    expect(meshAxisRes.point[1]).toBeCloseTo(0, 4);

    // Inference along Y axis from reference point (0.5, 0, 1) when hitting (0.51, 0.4, 1)
    const refAxisHit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.51, 0.4, 1),
      object: mesh
    };
    const refAxisRes = findBestSnapPoint(
      refAxisHit,
      camera,
      800,
      800,
      true,
      18,
      [0.5, 0, 1]
    );
    expect(refAxisRes.type).toBe('axis');
    expect(refAxisRes.axisLabel).toBe('Y');
    expect(refAxisRes.point[0]).toBeCloseTo(0.5, 3);
    expect(refAxisRes.point[2]).toBeCloseTo(1, 3);
  });

  it('snaps near silhouette corners when hit is null and falls back to plane in empty space', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 4, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const width = 800;
    const height = 800;

    // Project corner (1, 1, 1) and offset by 4px outside the box silhouette
    const cornerProj = new THREE.Vector3(1, 1, 1).project(camera);
    const nearX = (cornerProj.x * 0.5 + 0.5) * width + 4;
    const nearY = (-cornerProj.y * 0.5 + 0.5) * height - 4;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(
      new THREE.Vector2((nearX / width) * 2 - 1, -(nearY / height) * 2 + 1),
      camera
    );

    const nearMissRes = findSceneSnapPoint({
      ray: raycaster.ray,
      cursorX: nearX,
      cursorY: nearY,
      camera,
      viewportWidth: width,
      viewportHeight: height,
      hit: null,
      visibleMeshes: [mesh],
      snapEnabled: true,
      snapRadiusPx: 18,
      fallbackPlaneY: -1,
      fallbackCenter: new THREE.Vector3(0, 0, 0)
    });
    expect(nearMissRes.type).toBe('vertex');
    expect(nearMissRes.point[0]).toBeCloseTo(1, 4);
    expect(nearMissRes.point[1]).toBeCloseTo(1, 4);
    expect(nearMissRes.point[2]).toBeCloseTo(1, 4);

    // Click completely outside mesh in empty space -> valid point on fallback plane Y=0.5
    raycaster.setFromCamera(new THREE.Vector2(-0.85, -0.2), camera);
    const emptySpaceRes = findSceneSnapPoint({
      ray: raycaster.ray,
      cursorX: 60,
      cursorY: 480,
      camera,
      viewportWidth: width,
      viewportHeight: height,
      hit: null,
      visibleMeshes: [mesh],
      snapEnabled: true,
      snapRadiusPx: 18,
      referencePoint: [0, 0.5, 0],
      fallbackPlaneY: -1,
      fallbackCenter: new THREE.Vector3(0, 0, 0)
    });
    expect(emptySpaceRes.type).toBe('surface');
    expect(emptySpaceRes.targetName).toBe('Plano libre');
    expect(Number.isFinite(emptySpaceRes.point[0])).toBe(true);
    expect(emptySpaceRes.point[1]).toBeCloseTo(0.5, 4);
    expect(Number.isFinite(emptySpaceRes.point[2])).toBe(true);
  });

  it('returns exact surface hit when snapEnabled is false', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    const hit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.98, 0.98, 1),
      object: mesh
    };

    const res = findBestSnapPoint(hit, camera, 800, 800, false, 18);
    expect(res.type).toBe('surface');
    expect(res.point[0]).toBeCloseTo(0.98, 5);
  });
});
