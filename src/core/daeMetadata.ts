import type { DaeAssetMetadata, DaeUnitStatus } from '../types/model';

export interface ParsedDaeHeader {
  unitName: string;
  meterFactor: number;
  unitStatus: DaeUnitStatus;
  unitMessage: string;
  upAxis: 'X_UP' | 'Y_UP' | 'Z_UP';
  authoringTool: string | null;
  colladaVersion: string | null;
}

const KNOWN_UNIT_LABELS: Record<string, string> = {
  inch: 'Pulgadas (inch)',
  inches: 'Pulgadas (inch)',
  foot: 'Pies (foot)',
  feet: 'Pies (feet)',
  millimeter: 'Milímetros (mm)',
  millimeters: 'Milímetros (mm)',
  centimeter: 'Centímetros (cm)',
  centimeters: 'Centímetros (cm)',
  meter: 'Metros (m)',
  meters: 'Metros (m)'
};

function describeUnitLabel(rawName: string | null, meterFactor: number): string {
  if (rawName) {
    const known = KNOWN_UNIT_LABELS[rawName.trim().toLowerCase()];
    if (known) return known;
    return rawName.trim();
  }
  if (Math.abs(meterFactor - 0.0254) < 1e-6) return 'Pulgadas (0.0254 m)';
  if (Math.abs(meterFactor - 0.3048) < 1e-6) return 'Pies (0.3048 m)';
  if (Math.abs(meterFactor - 0.01) < 1e-6) return 'Centímetros (0.01 m)';
  if (Math.abs(meterFactor - 0.001) < 1e-6) return 'Milímetros (0.001 m)';
  if (Math.abs(meterFactor - 1) < 1e-6) return 'Metros (1 m)';
  return `Personalizada (${meterFactor} m)`;
}

export function parseDaeHeader(xmlText: string): ParsedDaeHeader {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');

  const parserError = doc.querySelector('parsererror');
  if (parserError) {
    throw new Error(
      'El archivo seleccionado no contiene XML COLLADA (.dae) válido.'
    );
  }

  const colladaEl = doc.querySelector('COLLADA');
  if (!colladaEl) {
    throw new Error(
      'No se encontró el nodo raíz <COLLADA> en el archivo .dae.'
    );
  }

  const colladaVersion = colladaEl.getAttribute('version');
  const assetEl = colladaEl.querySelector('asset');
  const authoringToolEl = assetEl?.querySelector('contributor > authoring_tool');
  const authoringTool = authoringToolEl?.textContent?.trim() || null;

  const upAxisRaw = assetEl?.querySelector('up_axis')?.textContent?.trim();
  const upAxis: 'X_UP' | 'Y_UP' | 'Z_UP' =
    upAxisRaw === 'X_UP' || upAxisRaw === 'Z_UP' ? upAxisRaw : 'Y_UP';

  const unitEl = assetEl?.querySelector('unit');
  let unitName = 'Metros (predeterminado)';
  let meterFactor = 1;
  let unitStatus: DaeUnitStatus = 'valid';
  let unitMessage = '';

  if (!unitEl) {
    unitStatus = 'missing_default_meter';
    unitMessage =
      'El archivo no declara etiqueta <unit>; se asume 1 unidad = 1 metro.';
  } else {
    const rawName = unitEl.getAttribute('name');
    const rawMeter = unitEl.getAttribute('meter');
    const parsedMeter = rawMeter !== null ? Number.parseFloat(rawMeter) : Number.NaN;

    if (!Number.isFinite(parsedMeter) || parsedMeter <= 0) {
      unitStatus = 'invalid_fallback_meter';
      meterFactor = 1;
      unitName = rawName?.trim() || 'Desconocida';
      unitMessage = `Atributo meter="${rawMeter ?? ''}" inválido; se aplica factor seguro 1.0 m.`;
    } else {
      unitStatus = 'valid';
      meterFactor = parsedMeter;
      unitName = describeUnitLabel(rawName, parsedMeter);
      unitMessage = `Escala validada: ${unitName} (1 unidad = ${parsedMeter} m).`;
    }
  }

  return {
    unitName,
    meterFactor,
    unitStatus,
    unitMessage,
    upAxis,
    authoringTool,
    colladaVersion
  };
}

/**
 * Prevents ColladaLoader from scaling the scene by 0 or NaN when a malformed DAE
 * declares an invalid <unit meter="..."> attribute.
 */
export function sanitizeDaeUnitXml(xmlText: string, header: ParsedDaeHeader): string {
  if (header.unitStatus !== 'invalid_fallback_meter') {
    return xmlText;
  }
  return xmlText.replace(
    /<unit\b([^>]*)\bmeter\s*=\s*(['"])[^'"]*\2([^>]*)\/?>/i,
    (_full, before: string, quote: string, after: string) =>
      `<unit${before}meter=${quote}1${quote}${after}/>`
  );
}

export function buildAssetMetadata(
  header: ParsedDaeHeader,
  extra: Pick<
    DaeAssetMetadata,
    | 'fileName'
    | 'fileSizeBytes'
    | 'resolvedTextureCount'
    | 'missingTextures'
    | 'isDemoModel'
  >
): DaeAssetMetadata {
  return {
    ...header,
    ...extra
  };
}

/**
 * Extracts SketchUp Tag / Layer names declared via COLLADA <node layer="..."> attributes,
 * propagating parent node layers to children that do not specify an explicit layer.
 */
export function extractNodeTagsFromXml(xmlText: string): Map<string, string> {
  const tagMap = new Map<string, string>();
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) {
    return tagMap;
  }

  const visitNode = (el: Element, inheritedLayer: string | null) => {
    const rawLayer = el.getAttribute('layer')?.trim() || '';
    const effectiveLayer = rawLayer || inheritedLayer;

    if (effectiveLayer) {
      const id = el.getAttribute('id')?.trim();
      const name = el.getAttribute('name')?.trim();
      if (id && !tagMap.has(id)) tagMap.set(id, effectiveLayer);
      if (name && !tagMap.has(name)) tagMap.set(name, effectiveLayer);
    }

    for (const child of Array.from(el.children)) {
      if (child.localName === 'node') {
        visitNode(child, effectiveLayer);
      }
    }
  };

  const visualScenes = doc.querySelectorAll('library_visual_scenes > visual_scene');
  for (const vs of Array.from(visualScenes)) {
    for (const child of Array.from(vs.children)) {
      if (child.localName === 'node') {
        visitNode(child, null);
      }
    }
  }

  return tagMap;
}
