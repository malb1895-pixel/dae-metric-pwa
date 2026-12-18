import { describe, expect, it } from 'vitest';
import {
  extractNodeTagsFromXml,
  parseDaeHeader,
  sanitizeDaeUnitXml
} from '../core/daeMetadata';

describe('daeMetadata parser & validator', () => {
  it('parses SketchUp inch & Z_UP COLLADA header', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
        <asset>
          <contributor><authoring_tool>SketchUp 2024</authoring_tool></contributor>
          <unit name="inch" meter="0.0254"/>
          <up_axis>Z_UP</up_axis>
        </asset>
        <library_visual_scenes/>
      </COLLADA>`;

    const parsed = parseDaeHeader(xml);
    expect(parsed.unitStatus).toBe('valid');
    expect(parsed.meterFactor).toBeCloseTo(0.0254, 6);
    expect(parsed.upAxis).toBe('Z_UP');
    expect(parsed.authoringTool).toBe('SketchUp 2024');
    expect(parsed.colladaVersion).toBe('1.4.1');
  });

  it('defaults to 1 meter when <unit> is missing', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <COLLADA version="1.4.1">
        <asset><up_axis>Y_UP</up_axis></asset>
      </COLLADA>`;

    const parsed = parseDaeHeader(xml);
    expect(parsed.unitStatus).toBe('missing_default_meter');
    expect(parsed.meterFactor).toBe(1);
    expect(parsed.upAxis).toBe('Y_UP');
  });

  it('falls back safely and sanitizes invalid meter="0"', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <COLLADA version="1.4.1">
        <asset><unit name="cm" meter="0"/><up_axis>Z_UP</up_axis></asset>
      </COLLADA>`;

    const parsed = parseDaeHeader(xml);
    expect(parsed.unitStatus).toBe('invalid_fallback_meter');
    expect(parsed.meterFactor).toBe(1);

    const sanitized = sanitizeDaeUnitXml(xml, parsed);
    expect(sanitized).toContain('meter="1"');
  });

  it('extracts node layer tags and inherits parent layer onto child nodes', () => {
    const xml = `<?xml version="1.0" encoding="utf-8"?>
      <COLLADA version="1.4.1">
        <library_visual_scenes>
          <visual_scene id="Scene">
            <node id="Nivel_1" name="Nivel_1" layer="Estructura">
              <node id="Columna_1" name="Columna_1"/>
              <node id="Ventana_1" name="Ventana_1" layer="Vidrio"/>
            </node>
          </visual_scene>
        </library_visual_scenes>
      </COLLADA>`;

    const tags = extractNodeTagsFromXml(xml);
    expect(tags.get('Nivel_1')).toBe('Estructura');
    expect(tags.get('Columna_1')).toBe('Estructura');
    expect(tags.get('Ventana_1')).toBe('Vidrio');
  });
});
