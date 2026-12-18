import fs from 'node:fs';
import path from 'node:path';

const INCH_TO_METER = 0.0254;
const mToIn = (m) => +(m / INCH_TO_METER).toFixed(6);

function makeBoxGeometry(id, name, minX, maxX, minY, maxY, minZ, maxZ) {
  const x0 = mToIn(minX), x1 = mToIn(maxX);
  const y0 = mToIn(minY), y1 = mToIn(maxY);
  const z0 = mToIn(minZ), z1 = mToIn(maxZ);

  // 8 vertices of box in Z_UP coordinates
  const verts = [
    [x0, y0, z0], // 0
    [x1, y0, z0], // 1
    [x1, y1, z0], // 2
    [x0, y1, z0], // 3
    [x0, y0, z1], // 4
    [x1, y0, z1], // 5
    [x1, y1, z1], // 6
    [x0, y1, z1]  // 7
  ];

  // Outward-facing normals
  const normals = [
    [0, 0, -1], // 0: bottom -Z
    [0, 0, 1],  // 1: top +Z
    [0, -1, 0], // 2: front -Y
    [0, 1, 0],  // 3: back +Y
    [-1, 0, 0], // 4: left -X
    [1, 0, 0]   // 5: right +X
  ];

  // 12 triangles (CCW outward) -> format: v0 n, v1 n, v2 n
  const tris = [
    // bottom (-Z)
    [0, 0, 3, 0, 2, 0],
    [0, 0, 2, 0, 1, 0],
    // top (+Z)
    [4, 1, 5, 1, 6, 1],
    [4, 1, 6, 1, 7, 1],
    // -Y
    [0, 2, 1, 2, 5, 2],
    [0, 2, 5, 2, 4, 2],
    // +Y
    [3, 3, 7, 3, 6, 3],
    [3, 3, 6, 3, 2, 3],
    // -X
    [0, 4, 4, 4, 7, 4],
    [0, 4, 7, 4, 3, 4],
    // +X
    [1, 5, 2, 5, 6, 5],
    [1, 5, 6, 5, 5, 5]
  ];

  const posArray = verts.flat().join(' ');
  const normArray = normals.flat().join(' ');
  const pArray = tris.flat().join(' ');

  return `
    <geometry id="${id}" name="${name}">
      <mesh>
        <source id="${id}-positions">
          <float_array id="${id}-positions-array" count="24">${posArray}</float_array>
          <technique_common>
            <accessor source="#${id}-positions-array" count="8" stride="3">
              <param name="X" type="float"/>
              <param name="Y" type="float"/>
              <param name="Z" type="float"/>
            </accessor>
          </technique_common>
        </source>
        <source id="${id}-normals">
          <float_array id="${id}-normals-array" count="18">${normArray}</float_array>
          <technique_common>
            <accessor source="#${id}-normals-array" count="6" stride="3">
              <param name="X" type="float"/>
              <param name="Y" type="float"/>
              <param name="Z" type="float"/>
            </accessor>
          </technique_common>
        </source>
        <vertices id="${id}-vertices">
          <input semantic="POSITION" source="#${id}-positions"/>
        </vertices>
        <triangles material="Mat_${id}" count="12">
          <input semantic="VERTEX" source="#${id}-vertices" offset="0"/>
          <input semantic="NORMAL" source="#${id}-normals" offset="1"/>
          <p>${pArray}</p>
        </triangles>
      </mesh>
    </geometry>`;
}

// Open L-shaped glass louver / screen (non-closed surface so bounding_box volume applies)
function makeOpenScreenGeometry(id, name) {
  const x0 = mToIn(2.4), x1 = mToIn(2.8);
  const y0 = mToIn(-1.2), y1 = mToIn(1.2);
  const z0 = mToIn(0.2), z1 = mToIn(2.4);

  const verts = [
    [x0, y0, z0], // 0
    [x0, y1, z0], // 1
    [x0, y1, z1], // 2
    [x0, y0, z1], // 3
    [x1, y1, z0], // 4
    [x1, y1, z1]  // 5
  ];

  const normals = [
    [1, 0, 0],
    [0, -1, 0]
  ];

  const tris = [
    // Main panel at x0
    [0, 0, 1, 0, 2, 0],
    [0, 0, 2, 0, 3, 0],
    // Wing panel at y1
    [1, 1, 4, 1, 5, 1],
    [1, 1, 5, 1, 2, 1]
  ];

  return `
    <geometry id="${id}" name="${name}">
      <mesh>
        <source id="${id}-positions">
          <float_array id="${id}-positions-array" count="18">${verts.flat().join(' ')}</float_array>
          <technique_common>
            <accessor source="#${id}-positions-array" count="6" stride="3">
              <param name="X" type="float"/>
              <param name="Y" type="float"/>
              <param name="Z" type="float"/>
            </accessor>
          </technique_common>
        </source>
        <source id="${id}-normals">
          <float_array id="${id}-normals-array" count="6">${normals.flat().join(' ')}</float_array>
          <technique_common>
            <accessor source="#${id}-normals-array" count="2" stride="3">
              <param name="X" type="float"/>
              <param name="Y" type="float"/>
              <param name="Z" type="float"/>
            </accessor>
          </technique_common>
        </source>
        <vertices id="${id}-vertices">
          <input semantic="POSITION" source="#${id}-positions"/>
        </vertices>
        <triangles material="Mat_Glass" count="4">
          <input semantic="VERTEX" source="#${id}-vertices" offset="0"/>
          <input semantic="NORMAL" source="#${id}-normals" offset="1"/>
          <p>${tris.flat().join(' ')}</p>
        </triangles>
      </mesh>
    </geometry>`;
}

function makeMaterial(matId, effectId, r, g, b, a = 1) {
  return {
    effect: `
    <effect id="${effectId}">
      <profile_COMMON>
        <technique sid="common">
          <phong>
            <diffuse><color>${r} ${g} ${b} ${a}</color></diffuse>
            <specular><color>0.2 0.2 0.2 1</color></specular>
            <shininess><float>24</float></shininess>
            ${a < 1 ? `<transparency><float>${a}</float></transparency>` : ''}
          </phong>
        </technique>
      </profile_COMMON>
    </effect>`,
    material: `
    <material id="${matId}" name="${matId}">
      <instance_effect url="#${effectId}"/>
    </material>`
  };
}

const mats = [
  makeMaterial('Mat_Losa_Base', 'Eff_Losa_Base', 0.78, 0.80, 0.83),
  makeMaterial('Mat_Columna_Norte', 'Eff_Columna_Norte', 0.88, 0.85, 0.80),
  makeMaterial('Mat_Columna_Sur', 'Eff_Columna_Sur', 0.88, 0.85, 0.80),
  makeMaterial('Mat_Muro_Principal', 'Eff_Muro_Principal', 0.94, 0.92, 0.88),
  makeMaterial('Mat_Cubierta_Superior', 'Eff_Cubierta_Superior', 0.29, 0.34, 0.42),
  makeMaterial('Mat_Glass', 'Eff_Glass', 0.35, 0.72, 0.88, 0.55)
];

const dae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset>
    <contributor>
      <author>DAE Metric Viewer</author>
      <authoring_tool>SketchUp 2024 (Modelo Demo Offline)</authoring_tool>
    </contributor>
    <created>2026-01-01T00:00:00Z</created>
    <modified>2026-01-01T00:00:00Z</modified>
    <unit name="inch" meter="0.0254"/>
    <up_axis>Z_UP</up_axis>
  </asset>
  <library_effects>
    ${mats.map((m) => m.effect).join('')}
  </library_effects>
  <library_materials>
    ${mats.map((m) => m.material).join('')}
  </library_materials>
  <library_geometries>
    ${makeBoxGeometry('Geo_Losa_Base', 'Losa_Base', -3.0, 3.0, -2.0, 2.0, 0.0, 0.2)}
    ${makeBoxGeometry('Geo_Columna_Norte', 'Columna_Norte', -2.6, -2.2, 1.4, 1.8, 0.2, 3.0)}
    ${makeBoxGeometry('Geo_Columna_Sur', 'Columna_Sur', 2.2, 2.6, 1.4, 1.8, 0.2, 3.0)}
    ${makeBoxGeometry('Geo_Muro_Principal', 'Muro_Principal', -2.6, 2.6, -1.8, -1.55, 0.2, 3.0)}
    ${makeBoxGeometry('Geo_Cubierta_Superior', 'Cubierta_Superior', -3.1, 3.1, -2.1, 2.1, 3.0, 3.18)}
    ${makeOpenScreenGeometry('Geo_Panel_Vidrio', 'Panel_Vidrio_Abierto')}
  </library_geometries>
  <library_visual_scenes>
    <visual_scene id="SketchUpScene" name="Pabellon_SketchUp_Demo">
      <node id="Nivel_1_Planta_Baja" name="Nivel_1_Planta_Baja" type="NODE">
        <node id="Losa_Base" name="Losa_Base" type="NODE" layer="Cimentacion">
          <instance_geometry url="#Geo_Losa_Base">
            <bind_material><technique_common><instance_material symbol="Mat_Geo_Losa_Base" target="#Mat_Losa_Base"/></technique_common></bind_material>
          </instance_geometry>
        </node>
        <node id="Grupo_Estructura" name="Grupo_Estructura" type="NODE">
          <node id="Columna_Norte" name="Columna_Norte" type="NODE" layer="Columnas">
            <instance_geometry url="#Geo_Columna_Norte">
              <bind_material><technique_common><instance_material symbol="Mat_Geo_Columna_Norte" target="#Mat_Columna_Norte"/></technique_common></bind_material>
            </instance_geometry>
          </node>
          <node id="Columna_Sur" name="Columna_Sur" type="NODE" layer="Columnas">
            <instance_geometry url="#Geo_Columna_Sur">
              <bind_material><technique_common><instance_material symbol="Mat_Geo_Columna_Sur" target="#Mat_Columna_Sur"/></technique_common></bind_material>
            </instance_geometry>
          </node>
          <node id="Muro_Principal" name="Muro_Principal" type="NODE" layer="Muros">
            <instance_geometry url="#Geo_Muro_Principal">
              <bind_material><technique_common><instance_material symbol="Mat_Geo_Muro_Principal" target="#Mat_Muro_Principal"/></technique_common></bind_material>
            </instance_geometry>
          </node>
        </node>
        <node id="Panel_Vidrio_Abierto" name="Panel_Vidrio_Abierto" type="NODE" layer="Vidrio">
          <instance_geometry url="#Geo_Panel_Vidrio">
            <bind_material><technique_common><instance_material symbol="Mat_Glass" target="#Mat_Glass"/></technique_common></bind_material>
          </instance_geometry>
        </node>
      </node>
      <node id="Nivel_2_Cubierta" name="Nivel_2_Cubierta" type="NODE">
        <node id="Cubierta_Superior" name="Cubierta_Superior" type="NODE" layer="Cubierta">
          <instance_geometry url="#Geo_Cubierta_Superior">
            <bind_material><technique_common><instance_material symbol="Mat_Geo_Cubierta_Superior" target="#Mat_Cubierta_Superior"/></technique_common></bind_material>
          </instance_geometry>
        </node>
      </node>
    </visual_scene>
  </library_visual_scenes>
  <scene>
    <instance_visual_scene url="#SketchUpScene"/>
  </scene>
</COLLADA>
`;

const outDir = path.resolve('public/samples');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'pabellon-sketchup-demo.dae'), dae.trim() + '\n', 'utf8');
console.log('Generated public/samples/pabellon-sketchup-demo.dae');
