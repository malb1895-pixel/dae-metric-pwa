import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildMeshSnapData, findBestSnapPoint } from '../core/snapEngine';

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

  it('snaps to edge when away from vertices but near a sharp edge', () => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    mesh.updateMatrixWorld(true);

    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
    camera.position.set(0, 0, 10);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();

    // Near midpoint of top front edge (0, 1, 1)
    const hit: THREE.Intersection = {
      distance: 9,
      point: new THREE.Vector3(0.0, 0.98, 1),
      object: mesh
    };

    const res = findBestSnapPoint(hit, camera, 800, 800, true, 18);
    expect(res.type).toBe('edge');
    expect(res.point[0]).toBeCloseTo(0, 4);
    expect(res.point[1]).toBeCloseTo(1, 4);
    expect(res.point[2]).toBeCloseTo(1, 4);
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
