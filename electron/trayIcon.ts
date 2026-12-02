import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodeRgbaToPng(width: number, height: number, rgba: Buffer): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 8-bit depth
  ihdr[9] = 6; // RGBA color type
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Each scanline gets filter byte 0
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function insideR(nx: number, ny: number): boolean {
  if (ny < 4.5 || ny > 27.5 || nx < 1.0 || nx > 15.6) return false;

  // Left vertical stem
  if (nx >= 1.0 && nx <= 4.9) return true;

  // Upper bowl (y: 4.5 .. 16.9) with rounded outer arc and open inner counter
  if (ny >= 4.5 && ny <= 16.9) {
    const cy = 10.7;
    const outerR = 6.2;
    const innerR = 2.65;
    const flatRight = 9.1;

    let inOuter = false;
    if (nx <= flatRight) {
      inOuter = true;
    } else {
      const dx = nx - flatRight;
      const dy = ny - cy;
      inOuter = Math.hypot(dx, dy) <= outerR;
    }

    if (inOuter) {
      // Carve inner counter hole (x >= 4.9) so 'R' stays crisp even at 16x16
      let inCounter = false;
      if (nx > 4.9 && ny > cy - innerR && ny < cy + innerR) {
        if (nx <= flatRight) {
          inCounter = true;
        } else {
          inCounter = Math.hypot(nx - flatRight, ny - cy) < innerR;
        }
      }
      if (!inCounter) return true;
    }
  }

  // Diagonal leg from bowl bottom-right down to baseline
  if (ny >= 15.4 && ny <= 27.5) {
    const tLeg = (ny - 15.4) / (27.5 - 15.4);
    const legCenter = 9.2 + tLeg * 4.1;
    if (Math.abs(nx - legCenter) <= 2.05) return true;
  }

  return false;
}

function insideH(nx: number, ny: number): boolean {
  if (ny < 4.5 || ny > 27.5 || nx < 17.2 || nx > 31.0) return false;

  // Left vertical stem
  if (nx >= 17.2 && nx <= 21.1) return true;

  // Right vertical stem
  if (nx >= 27.1 && nx <= 31.0) return true;

  // Center crossbar
  if (ny >= 13.9 && ny <= 17.8 && nx >= 17.2 && nx <= 31.0) return true;

  return false;
}

function renderRhFrameRgba(size: number): Buffer {
  // 100% transparent canvas (RGBA = 0,0,0,0) — no background box, no status dot
  const rgba = Buffer.alloc(size * size * 4, 0);

  // 4x4 supersampling (16 samples/pixel) for razor-sharp stems and smooth curves at 16px..256px
  const grid = 4;
  const totalSamples = grid * grid;

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rHits = 0;
      let hHits = 0;

      for (let sy = 0; sy < grid; sy++) {
        const ny = ((py + (sy + 0.5) / grid) / size) * 32;
        for (let sx = 0; sx < grid; sx++) {
          const nx = ((px + (sx + 0.5) / grid) / size) * 32;
          if (insideR(nx, ny)) {
            rHits++;
          } else if (insideH(nx, ny)) {
            hHits++;
          }
        }
      }

      if (rHits === 0 && hHits === 0) continue;

      const nyCenter = ((py + 0.5) / size) * 32;
      const t = Math.min(1, Math.max(0, (nyCenter - 4.5) / 23.0));
      const idx = (py * size + px) * 4;

      if (rHits >= hHits) {
        // RetroAchievements Blue (#4DA3FF -> #1D70EB -> #0B4DB8) — high contrast on light & dark trays
        const r =
          t < 0.5
            ? Math.round(77 * (1 - t * 2) + 29 * (t * 2))
            : Math.round(29 * (1 - (t - 0.5) * 2) + 11 * ((t - 0.5) * 2));
        const g =
          t < 0.5
            ? Math.round(163 * (1 - t * 2) + 112 * (t * 2))
            : Math.round(112 * (1 - (t - 0.5) * 2) + 77 * ((t - 0.5) * 2));
        const b =
          t < 0.5
            ? Math.round(255 * (1 - t * 2) + 235 * (t * 2))
            : Math.round(235 * (1 - (t - 0.5) * 2) + 184 * ((t - 0.5) * 2));

        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = Math.round((rHits / totalSamples) * 255);
      } else {
        // RetroAchievements Gold (#F5BE2E -> #DF930D -> #B36A00) — vivid on white flyouts & dark bars
        const r =
          t < 0.5
            ? Math.round(245 * (1 - t * 2) + 223 * (t * 2))
            : Math.round(223 * (1 - (t - 0.5) * 2) + 179 * ((t - 0.5) * 2));
        const g =
          t < 0.5
            ? Math.round(190 * (1 - t * 2) + 147 * (t * 2))
            : Math.round(147 * (1 - (t - 0.5) * 2) + 106 * ((t - 0.5) * 2));
        const b =
          t < 0.5
            ? Math.round(46 * (1 - t * 2) + 13 * (t * 2))
            : Math.round(13 * (1 - (t - 0.5) * 2) + 0 * ((t - 0.5) * 2));

        rgba[idx] = r;
        rgba[idx + 1] = g;
        rgba[idx + 2] = b;
        rgba[idx + 3] = Math.round((hHits / totalSamples) * 255);
      }
    }
  }

  return rgba;
}

export function renderRhPngBuffer(size = 256): Buffer {
  return encodeRgbaToPng(size, size, renderRhFrameRgba(size));
}

export function buildRhIcoBuffer(): Buffer {
  const sizes = [16, 24, 32, 48, 256];
  const pngBuffers = sizes.map((sz) => encodeRgbaToPng(sz, sz, renderRhFrameRgba(sz)));

  const count = sizes.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);

  // ICONDIR header
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(count, 4); // Image count

  let offset = headerSize;
  for (let i = 0; i < count; i++) {
    const sz = sizes[i];
    const png = pngBuffers[i];
    const entryOffset = 6 + i * 16;

    header[entryOffset] = sz >= 256 ? 0 : sz; // Width (0 means 256)
    header[entryOffset + 1] = sz >= 256 ? 0 : sz; // Height (0 means 256)
    header[entryOffset + 2] = 0; // Color palette
    header[entryOffset + 3] = 0; // Reserved
    header.writeUInt16LE(1, entryOffset + 4); // Color planes
    header.writeUInt16LE(32, entryOffset + 6); // Bits per pixel (32-bit RGBA with alpha)
    header.writeUInt32LE(png.length, entryOffset + 8); // Image byte size
    header.writeUInt32LE(offset, entryOffset + 12); // Byte offset

    offset += png.length;
  }

  return Buffer.concat([header, ...pngBuffers]);
}

export function ensureRhTrayIconFiles(dirPath: string): {
  icoPath: string;
} {
  fs.mkdirSync(dirPath, { recursive: true });
  // Versioned filename avoids Windows Explorer Shell_NotifyIcon icon cache holding old badge
  const icoPath = path.join(dirPath, 'rh-glyph-clean-v2.ico');
  fs.writeFileSync(icoPath, buildRhIcoBuffer());
  return { icoPath };
}
