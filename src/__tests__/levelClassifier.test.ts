import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js';
import { describe, expect, it } from 'vitest';
import { extractNodeTagsFromXml } from '../core/daeMetadata';
import {
  classifyModelLevels,
  findObjectsWithSameTag
} from '../core/levelClassifier';

describe('levelClassifier & tag matching', () => {
  it('groups explicit architectural levels and matches objects by SketchUp tag', () => {
    const daePath = path.resolve(
      process.cwd(),
      'public/samples/pabellon-sketchup-demo.dae'
    );
    const xmlText = fs.readFileSync(daePath, 'utf8');
    const tagMap = extractNodeTagsFromXml(xmlText);
    const parsed = new ColladaLoader().parse(xmlText, '');
    parsed.scene.traverse((obj) => {
      const t = obj.name ? tagMap.get(obj.name) : undefined;
      if (t) obj.userData.sketchupTag = t;
    });

    const levels = classifyModelLevels(parsed.scene);
    expect(levels.map((l) => l.name)).toEqual([
      'Nivel_1_Planta_Baja',
      'Nivel_2_Cubierta'
    ]);

    expect(levels[0].objects.map((o) => o.name)).toEqual([
      'Columna_Norte',
      'Columna_Sur',
      'Losa_Base',
      'Muro_Principal',
      'Panel_Vidrio_Abierto'
    ]);
    expect(levels[1].objects.map((o) => o.name)).toEqual(['Cubierta_Superior']);

    const columns = findObjectsWithSameTag(parsed.scene, 'Columnas');
    expect(columns.map((c) => c.name).sort()).toEqual([
      'Columna_Norte',
      'Columna_Sur'
    ]);

    const hidden = new Set([columns[0].uuid]);
    const visibleColumns = findObjectsWithSameTag(parsed.scene, 'Columnas', hidden);
    expect(visibleColumns).toHaveLength(1);
  });

  it('clusters flat models by elevation when no explicit level groups exist', () => {
    const root = new THREE.Group();
    const floor = new THREE.Mesh(
      new THREE.BoxGeometry(4, 0.2, 4),
      new THREE.MeshBasicMaterial()
    );
    floor.name = 'Piso_Bajo';
    floor.position.set(0, 0.1, 0);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(4, 0.2, 4),
      new THREE.MeshBasicMaterial()
    );
    roof.name = 'Techo_Alto';
    roof.position.set(0, 3.3, 0);

    root.add(floor, roof);
    const levels = classifyModelLevels(root);

    expect(levels).toHaveLength(2);
    expect(levels[0].name).toBe('Nivel 1');
    expect(levels[0].objects[0].name).toBe('Piso_Bajo');
    expect(levels[1].name).toBe('Nivel 2');
    expect(levels[1].objects[0].name).toBe('Techo_Alto');
  });
});
