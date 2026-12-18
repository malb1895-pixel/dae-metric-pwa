import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { describe, expect, it } from 'vitest';
import { analyzeMultiObjectMetrics, analyzeObjectMetrics } from '../core/geometryAnalyzer';
import { findObjectByUuid } from '../core/sceneTree';

describe('geometryAnalyzer', () => {
  it('calculates exact closed-mesh volume and surface area for a unit cube', () => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    mesh.name = 'UnitCube';

    const metrics = analyzeObjectMetrics(mesh);
    expect(metrics.volumeMethod).toBe('closed_mesh');
    expect(metrics.isWatertight).toBe(true);
    expect(metrics.widthMeters).toBeCloseTo(1, 5);
    expect(metrics.heightMeters).toBeCloseTo(1, 5);
    expect(metrics.depthMeters).toBeCloseTo(1, 5);
    expect(metrics.surfaceAreaM2).toBeCloseTo(6, 5);
    expect(metrics.volumeM3).toBeCloseTo(1, 5);
  });

  it('welds unindexed vertices and computes exact volume for translated/scaled boxes', () => {
    const nonIndexed = new THREE.BoxGeometry(2, 3, 4).toNonIndexed();
    const mesh = new THREE.Mesh(nonIndexed, new THREE.MeshBasicMaterial());
    mesh.position.set(120, -45, 30);

    const metrics = analyzeObjectMetrics(mesh);
    expect(metrics.volumeMethod).toBe('closed_mesh');
    expect(metrics.isWatertight).toBe(true);
    expect(metrics.surfaceAreaM2).toBeCloseTo(52, 4);
    expect(metrics.volumeM3).toBeCloseTo(24, 4);
  });

  it('falls back to bounding_box when mesh has open boundary edges', () => {
    const geo = new THREE.BoxGeometry(2, 3, 4).toNonIndexed();
    const pos = geo.getAttribute('position');
    // Drop the last 2 triangles (one face of the box) -> open solid
    const truncated = new THREE.BufferGeometry();
    const slice = (pos.array as Float32Array).slice(0, (pos.count - 6) * 3);
    truncated.setAttribute('position', new THREE.BufferAttribute(slice, 3));

    const mesh = new THREE.Mesh(truncated, new THREE.MeshBasicMaterial());
    const metrics = analyzeObjectMetrics(mesh);

    expect(metrics.isWatertight).toBe(false);
    expect(metrics.openEdgeCount).toBeGreaterThan(0);
    expect(metrics.volumeMethod).toBe('bounding_box');
    expect(metrics.volumeM3).toBeCloseTo(24, 4);
  });

  it('sums closed volumes accurately for a group containing multiple closed meshes', () => {
    const group = new THREE.Group();
    group.name = 'GrupoSolidos';

    const boxA = new THREE.Mesh(
      new THREE.BoxGeometry(1, 2, 1),
      new THREE.MeshBasicMaterial()
    );
    const boxB = new THREE.Mesh(
      new THREE.BoxGeometry(2, 2, 2),
      new THREE.MeshBasicMaterial()
    );
    boxB.position.set(5, 0, 0);
    group.add(boxA, boxB);

    const metrics = analyzeObjectMetrics(group);
    expect(metrics.nodeType).toBe('group');
    expect(metrics.meshCount).toBe(2);
    expect(metrics.volumeMethod).toBe('closed_mesh');
    expect(metrics.volumeM3).toBeCloseTo(10, 4);
  });

  it('validates the bundled SketchUp demo DAE scale and closed/open solids', () => {
    const daePath = path.resolve(
      process.cwd(),
      'public/samples/pabellon-sketchup-demo.dae'
    );
    const xmlText = fs.readFileSync(daePath, 'utf8');
    const loader = new ColladaLoader();
    const parsed = loader.parse(xmlText, '');
    parsed.scene.updateMatrixWorld(true);

    let losa: THREE.Object3D | null = null;
    let vidrio: THREE.Object3D | null = null;
    let grupo: THREE.Object3D | null = null;
    parsed.scene.traverse((obj) => {
      if (obj.name === 'Losa_Base') losa = obj;
      if (obj.name === 'Panel_Vidrio_Abierto') vidrio = obj;
      if (obj.name === 'Grupo_Estructura') grupo = obj;
    });

    expect(losa).not.toBeNull();
    const losaMetrics = analyzeObjectMetrics(losa!);
    expect(losaMetrics.widthMeters).toBeCloseTo(6.0, 3);
    expect(losaMetrics.heightMeters).toBeCloseTo(0.2, 3);
    expect(losaMetrics.depthMeters).toBeCloseTo(4.0, 3);
    expect(losaMetrics.volumeMethod).toBe('closed_mesh');
    expect(losaMetrics.volumeM3).toBeCloseTo(4.8, 3);
    expect(losaMetrics.surfaceAreaM2).toBeCloseTo(52.0, 2);

    expect(grupo).not.toBeNull();
    const grupoMetrics = analyzeObjectMetrics(grupo!);
    expect(grupoMetrics.volumeMethod).toBe('closed_mesh');
    // 2 columns (0.4*0.4*2.8 = 0.448 each) + wall (5.2*0.25*2.8 = 3.64) = 4.536 m^3
    expect(grupoMetrics.volumeM3).toBeCloseTo(4.536, 3);

    expect(vidrio).not.toBeNull();
    const vidrioMetrics = analyzeObjectMetrics(vidrio!);
    expect(vidrioMetrics.volumeMethod).toBe('bounding_box');
    expect(vidrioMetrics.isWatertight).toBe(false);
    expect(findObjectByUuid(parsed.scene, losa!.uuid)).toBe(losa);
  });

  it('sums individual volumes accurately in analyzeMultiObjectMetrics and deduplicates nested objects', () => {
    const group = new THREE.Group();
    group.name = 'Grupo_Columnas';

    const col1 = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 2.8, 0.4),
      new THREE.MeshBasicMaterial()
    );
    col1.name = 'Columna_Norte';
    col1.userData.sketchupTag = 'Columnas';

    const col2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 2.8, 0.4),
      new THREE.MeshBasicMaterial()
    );
    col2.name = 'Columna_Sur';
    col2.position.set(4.4, 0, 0);
    col2.userData.sketchupTag = 'Columnas';

    group.add(col1, col2);

    const multi = analyzeMultiObjectMetrics([col1, col2]);
    expect(multi).not.toBeNull();
    expect(multi!.count).toBe(2);
    expect(multi!.commonTag).toBe('Columnas');
    expect(multi!.totalVolumeM3).toBeCloseTo(0.896, 3);
    expect(multi!.volumeMethodSummary).toBe('closed_mesh');

    // Deduplicating group + child must not double-count col1
    const dedup = analyzeMultiObjectMetrics([group, col1]);
    expect(dedup!.count).toBe(1);
    expect(dedup!.totalVolumeM3).toBeCloseTo(0.896, 3);

    // Mixed closed + open summary
    const openQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial()
    );
    openQuad.userData.sketchupTag = 'Vidrio';
    const mixed = analyzeMultiObjectMetrics([col1, openQuad]);
    expect(mixed!.volumeMethodSummary).toBe('mixed');
    expect(mixed!.closedCount).toBe(1);
    expect(mixed!.boundingBoxCount).toBe(1);
  });
});
