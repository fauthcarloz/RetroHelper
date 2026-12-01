import { nativeImage, type NativeImage } from 'electron';

/**
 * Builds a crisp 32x32 RGBA System Tray icon representing the "RH" emblem:
 * - Rounded dark slate badge background
 * - RetroAchievements Blue "R" on the left
 * - RetroAchievements Gold "H" on the right
 */
export function createRhTrayIcon(): NativeImage {
  const size = 32;
  const buf = Buffer.alloc(size * size * 4, 0);

  const setPixel = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || x >= size || y < 0 || y >= size) return;
    const idx = (y * size + x) * 4;
    // BGRA on Windows for createFromBitmap, so let's build an uncompressed PNG or platform-aware bitmap!
    // Electron nativeImage.createFromBitmap expects BGRA on Windows/Linux (little-endian ARGB32) and RGBA on macOS.
    if (process.platform === 'win32' || process.platform === 'linux') {
      buf[idx] = b;
      buf[idx + 1] = g;
      buf[idx + 2] = r;
      buf[idx + 3] = a;
    } else {
      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  };

  // Rounded square background (2..29)
  for (let y = 2; y <= 29; y++) {
    for (let x = 2; x <= 29; x++) {
      const dx = Math.max(0, 5 - x, x - 26);
      const dy = Math.max(0, 5 - y, y - 26);
      if (dx * dx + dy * dy <= 9) {
        const isBorder =
          x === 2 || x === 29 || y === 2 || y === 29 || dx * dx + dy * dy >= 5;
        if (isBorder) {
          setPixel(x, y, 64, 78, 75, 255);
        } else {
          setPixel(x, y, 26, 32, 31, 255);
        }
      }
    }
  }

  // Draw "R" (x: 5..14, y: 8..23) in RA Blue gradient
  const drawR = (x: number, y: number): boolean => {
    // Left stem (x: 5..7)
    if (x >= 5 && x <= 7 && y >= 8 && y <= 23) return true;
    // Top bar (y: 8..10, x: 5..12)
    if (y >= 8 && y <= 10 && x >= 5 && x <= 12) return true;
    // Middle bar (y: 14..16, x: 5..12)
    if (y >= 14 && y <= 16 && x >= 5 && x <= 12) return true;
    // Right bowl cap (x: 12..14, y: 9..15)
    if (x >= 12 && x <= 14 && y >= 9 && y <= 15) return true;
    // Diagonal leg (y: 16..23)
    const legX = 9 + Math.floor(((y - 16) * 4) / 7);
    if (y >= 16 && y <= 23 && x >= legX && x <= legX + 2) return true;
    return false;
  };

  // Draw "H" (x: 17..26, y: 8..23) in RA Gold gradient
  const drawH = (x: number, y: number): boolean => {
    // Left stem (x: 17..19)
    if (x >= 17 && x <= 19 && y >= 8 && y <= 23) return true;
    // Right stem (x: 24..26)
    if (x >= 24 && x <= 26 && y >= 8 && y <= 23) return true;
    // Crossbar (y: 14..16, x: 17..26)
    if (y >= 14 && y <= 16 && x >= 17 && x <= 26) return true;
    return false;
  };

  for (let y = 8; y <= 23; y++) {
    const t = (y - 8) / 15;
    // Blue gradient: #8AB8F8 -> #0958CA
    const br = Math.round(138 * (1 - t) + 9 * t);
    const bg = Math.round(184 * (1 - t) + 88 * t);
    const bb = Math.round(248 * (1 - t) + 202 * t);

    // Gold gradient: #ECCD7A -> #B88004
    const gr = Math.round(236 * (1 - t) + 184 * t);
    const gg = Math.round(205 * (1 - t) + 128 * t);
    const gb = Math.round(122 * (1 - t) + 4 * t);

    for (let x = 5; x <= 26; x++) {
      if (drawR(x, y)) {
        setPixel(x, y, br, bg, bb, 255);
      } else if (drawH(x, y)) {
        setPixel(x, y, gr, gg, gb, 255);
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}
