// ===== ドット絵の基礎: 純粋なピクセルバッファ (テスト可能) とキャンバス変換 =====

export type Color = string | null; // '#rrggbb' or null (透明)

export interface PixelImage {
  w: number;
  h: number;
  data: Color[];
}

export function createImage(w: number, h: number): PixelImage {
  return { w, h, data: new Array(w * h).fill(null) };
}

export function setPx(img: PixelImage, x: number, y: number, c: Color) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  img.data[y * img.w + x] = c;
}

export function getPx(img: PixelImage, x: number, y: number): Color {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return null;
  return img.data[y * img.w + x];
}

export function rect(img: PixelImage, x: number, y: number, w: number, h: number, c: Color) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) setPx(img, x + i, y + j, c);
}

/** 文字グリッドを描画。'.' は透明。palette にない文字は無視 */
export function drawGrid(img: PixelImage, grid: string[], palette: Record<string, Color>, ox: number, oy: number, flipX = false) {
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const c = palette[ch];
      if (c === undefined) continue;
      const px = flipX ? ox + (row.length - 1 - x) : ox + x;
      setPx(img, px, oy + y, c);
    }
  }
}

/** 不透明ピクセルの周囲に1pxの輪郭線を付ける */
export function outline(img: PixelImage, c: string): PixelImage {
  const out = { ...img, data: img.data.slice() };
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (getPx(img, x, y)) continue;
      if (getPx(img, x - 1, y) || getPx(img, x + 1, y) || getPx(img, x, y - 1) || getPx(img, x, y + 1)) {
        out.data[y * img.w + x] = c;
      }
    }
  }
  return out;
}

export function flipImage(img: PixelImage): PixelImage {
  const out = createImage(img.w, img.h);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) out.data[y * img.w + (img.w - 1 - x)] = img.data[y * img.w + x];
  return out;
}

// ---------- 色ユーティリティ ----------
export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** amt>0 で明るく、<0 で暗く */
export function shade(hex: string, amt: number): string {
  const [r, g, b] = hexToRgb(hex);
  if (amt >= 0) return rgbToHex(r + (255 - r) * amt, g + (255 - g) * amt, b + (255 - b) * amt);
  return rgbToHex(r * (1 + amt), g * (1 + amt), b * (1 + amt));
}

export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = hexToRgb(a);
  const [r2, g2, b2] = hexToRgb(b);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

// ---------- ハッシュ / 決定的乱数 ----------
export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- キャンバス (ブラウザのみ) ----------
const canvasCache = new Map<string, HTMLCanvasElement>();

export function toCanvas(img: PixelImage): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = img.w;
  c.height = img.h;
  const ctx = c.getContext('2d');
  if (!ctx) return c;
  const id = ctx.createImageData(img.w, img.h);
  for (let i = 0; i < img.data.length; i++) {
    const col = img.data[i];
    if (!col) continue;
    const [r, g, b] = hexToRgb(col);
    id.data[i * 4] = r;
    id.data[i * 4 + 1] = g;
    id.data[i * 4 + 2] = b;
    id.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(id, 0, 0);
  return c;
}

/** キー付きキャッシュ (同じスプライトを毎フレーム生成しない) */
export function cachedCanvas(key: string, make: () => PixelImage): HTMLCanvasElement {
  let c = canvasCache.get(key);
  if (!c) {
    c = toCanvas(make());
    canvasCache.set(key, c);
    if (canvasCache.size > 4000) {
      const first = canvasCache.keys().next().value;
      if (first) canvasCache.delete(first);
    }
  }
  return c;
}

const urlCache = new Map<string, string>();
/** <img> 用の拡大済み dataURL */
export function cachedDataUrl(key: string, make: () => PixelImage, scale: number): string {
  const k = `${key}@${scale}`;
  let u = urlCache.get(k);
  if (!u) {
    const src = cachedCanvas(key, make);
    const c = document.createElement('canvas');
    c.width = src.width * scale;
    c.height = src.height * scale;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src, 0, 0, c.width, c.height);
    }
    u = c.toDataURL();
    urlCache.set(k, u);
  }
  return u;
}
