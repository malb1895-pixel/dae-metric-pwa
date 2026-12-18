import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUTPUT_DIR = path.resolve('public/icons');
fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function drawLine(buf, width, height, x0, y0, x1, y1, thickness, color) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const lenSq = dx * dx + dy * dy || 1;
  const r = thickness / 2;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1) - r - 2));
  const maxX = Math.min(width - 1, Math.ceil(Math.max(x0, x1) + r + 2));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1) - r - 2));
  const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1) + r + 2));

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const t = Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / lenSq));
      const px = x0 + t * dx;
      const py = y0 + t * dy;
      const dist = Math.hypot(x - px, y - py);
      if (dist <= r + 1) {
        const alpha = Math.max(0, Math.min(1, r + 0.7 - dist)) * (color[3] / 255);
        blendPixel(buf, width, x, y, color[0], color[1], color[2], alpha);
      }
    }
  }
}

function drawCircle(buf, width, height, cx, cy, radius, color) {
  const minX = Math.max(0, Math.floor(cx - radius - 2));
  const maxX = Math.min(width - 1, Math.ceil(cx + radius + 2));
  const minY = Math.max(0, Math.floor(cy - radius - 2));
  const maxY = Math.min(height - 1, Math.ceil(cy + radius + 2));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const dist = Math.hypot(x - cx, y - cy);
      if (dist <= radius + 1) {
        const alpha = Math.max(0, Math.min(1, radius + 0.7 - dist)) * (color[3] / 255);
        blendPixel(buf, width, x, y, color[0], color[1], color[2], alpha);
      }
    }
  }
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], yi = poly[i][1];
    const xj = poly[j][0], yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function fillPolygon(buf, width, height, poly, color) {
  let minX = width, maxX = 0, minY = height, maxY = 0;
  for (const [px, py] of poly) {
    minX = Math.min(minX, Math.floor(px));
    maxX = Math.max(maxX, Math.ceil(px));
    minY = Math.min(minY, Math.floor(py));
    maxY = Math.max(maxY, Math.ceil(py));
  }
  minX = Math.max(0, minX);
  maxX = Math.min(width - 1, maxX);
  minY = Math.max(0, minY);
  maxY = Math.min(height - 1, maxY);

  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (pointInPolygon(x + 0.5, y + 0.5, poly)) {
        blendPixel(buf, width, x, y, color[0], color[1], color[2], color[3] / 255);
      }
    }
  }
}

function blendPixel(buf, width, x, y, r, g, b, alpha) {
  const idx = (y * width + x) * 4;
  const inv = 1 - alpha;
  buf[idx] = Math.round(r * alpha + buf[idx] * inv);
  buf[idx + 1] = Math.round(g * alpha + buf[idx + 1] * inv);
  buf[idx + 2] = Math.round(b * alpha + buf[idx + 2] * inv);
  buf[idx + 3] = 255;
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const cornerRadius = maskable ? 0 : size * 0.2;

  // Background gradient
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const t = (x + y) / (2 * size);
      let r = Math.round(15 + t * 10);
      let g = Math.round(23 + t * 18);
      let b = Math.round(42 + t * 30);
      let a = 255;

      if (cornerRadius > 0) {
        const cx = Math.max(cornerRadius, Math.min(size - cornerRadius, x));
        const cy = Math.max(cornerRadius, Math.min(size - cornerRadius, y));
        const dist = Math.hypot(x - cx, y - cy);
        if (dist > cornerRadius) {
          a = 0;
        }
      }
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }

  const scale = maskable ? 0.66 : 0.8;
  const cx = size / 2;
  const cy = size / 2 - size * 0.02;
  const R = size * 0.34 * scale;

  const top = [cx, cy - R];
  const topRight = [cx + R * 0.866, cy - R * 0.5];
  const bottomRight = [cx + R * 0.866, cy + R * 0.5];
  const bottom = [cx, cy + R];
  const bottomLeft = [cx - R * 0.866, cy + R * 0.5];
  const topLeft = [cx - R * 0.866, cy - R * 0.5];
  const center = [cx, cy];

  // Cube faces
  fillPolygon(buf, size, size, [top, topRight, center, topLeft], [56, 189, 248, 70]);
  fillPolygon(buf, size, size, [topLeft, center, bottom, bottomLeft], [14, 165, 233, 45]);
  fillPolygon(buf, size, size, [center, topRight, bottomRight, bottom], [2, 132, 199, 90]);

  const strokeW = Math.max(3, size * 0.036);
  const sky = [56, 189, 248, 255];
  drawLine(buf, size, size, ...top, ...topRight, strokeW, sky);
  drawLine(buf, size, size, ...topRight, ...bottomRight, strokeW, sky);
  drawLine(buf, size, size, ...bottomRight, ...bottom, strokeW, sky);
  drawLine(buf, size, size, ...bottom, ...bottomLeft, strokeW, sky);
  drawLine(buf, size, size, ...bottomLeft, ...topLeft, strokeW, sky);
  drawLine(buf, size, size, ...topLeft, ...top, strokeW, sky);
  drawLine(buf, size, size, ...topLeft, ...center, strokeW, sky);
  drawLine(buf, size, size, ...topRight, ...center, strokeW, sky);
  drawLine(buf, size, size, ...bottom, ...center, strokeW, sky);

  // Metric caliper line at bottom
  const mY1 = bottomLeft[1] + size * 0.1 * scale;
  const mY2 = bottom[1] + size * 0.1 * scale;
  const mX1 = bottomLeft[0];
  const mX2 = bottom[0];
  const orange = [249, 115, 22, 255];
  drawLine(buf, size, size, mX1, mY1, mX2, mY2, strokeW * 1.1, orange);
  drawCircle(buf, size, size, mX1, mY1, strokeW * 0.9, orange);
  drawCircle(buf, size, size, mX2, mY2, strokeW * 0.9, orange);

  return encodePng(size, size, buf);
}

fs.writeFileSync(path.join(OUTPUT_DIR, 'icon-192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon-512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(OUTPUT_DIR, 'icon-maskable-512.png'), renderIcon(512, true));
console.log('Generated PWA PNG icons in', OUTPUT_DIR);
