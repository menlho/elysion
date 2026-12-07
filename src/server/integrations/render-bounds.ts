import { inflateSync } from "node:zlib";

/**
 * Cadre du personnage dans un rendu Blizzard en pied.
 *
 * Les PNG transparents de Blizzard n'ont pas le même cadrage selon la race : un gnome y est
 * minuscule, un nain remplit presque l'image. On lit donc la zone réellement opaque de l'image
 * pour cadrer le portrait sur la silhouette, quelle que soit sa taille.
 */

/** Zone opaque d'une image, en pixels de l'image d'origine. */
export type RenderBox = {
  /** Dimensions de l'image entière. */
  width: number;
  height: number;
  /** Silhouette : coin haut gauche et taille. */
  x: number;
  y: number;
  w: number;
  h: number;
};

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** Garde-fous : un rendu Blizzard fait quelques Mo et moins de 4096 px de côté. */
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_SIDE = 4096;
/** Opacité minimale d'un pixel de la silhouette (ignore les franges presque transparentes). */
const ALPHA_THRESHOLD = 24;
const TIMEOUT_MS = 8000;

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/**
 * Zone opaque d'un PNG 8 bits avec canal alpha (RGBA ou gris + alpha), non entrelacé.
 * null pour tout autre format, une image vide ou un fichier invalide.
 */
export function pngAlphaBounds(png: Buffer): RenderBox | null {
  if (png.length < 33 || !png.subarray(0, 8).equals(PNG_SIGNATURE)) return null;
  let offset = 8;
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("latin1", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (data.length !== length) return null;
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const [depth, colorType, , , interlace] = [data[8], data[9], data[10], data[11], data[12]];
      if (depth !== 8 || interlace !== 0) return null;
      channels = colorType === 6 ? 4 : colorType === 4 ? 2 : 0;
      if (!channels || !width || !height || width > MAX_SIDE || height > MAX_SIDE) return null;
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (!channels || idat.length === 0) return null;

  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(idat));
  } catch {
    return null;
  }
  const stride = width * channels;
  if (raw.length < height * (stride + 1)) return null;

  let prev = new Uint8Array(stride);
  let line = new Uint8Array(stride);
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let i = 0; i < stride; i++) {
      const x = raw[start + 1 + i];
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      let value: number;
      switch (filter) {
        case 0:
          value = x;
          break;
        case 1:
          value = x + a;
          break;
        case 2:
          value = x + b;
          break;
        case 3:
          value = x + ((a + b) >> 1);
          break;
        case 4:
          value = x + paeth(a, b, c);
          break;
        default:
          return null;
      }
      line[i] = value & 0xff;
    }
    for (let px = 0; px < width; px++) {
      if (line[px * channels + channels - 1] >= ALPHA_THRESHOLD) {
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (y < minY) minY = y;
        maxY = y;
      }
    }
    [prev, line] = [line, prev];
  }
  if (maxX < 0) return null;
  return { width, height, x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/** Une mesure par URL de rendu, gardée quelques heures (le rendu change rarement). */
const CACHE_TTL_MS = 6 * 3600 * 1000;
/** Un échec n'est gardé que dix minutes : Blizzard publie parfois le rendu en retard. */
const FAILURE_TTL_MS = 10 * 60 * 1000;
const CACHE_MAX = 300;
const cache = new Map<string, { box: RenderBox | null; until: number }>();

/** Vide le cache (tests). */
export function clearRenderBoundsCache() {
  cache.clear();
}

/** Télécharge le rendu et mesure la silhouette ; null en cas d'échec (cadrage par défaut). */
export async function fetchRenderBox(
  url: string,
  fetchImpl: typeof fetch = fetch,
  now = Date.now(),
): Promise<RenderBox | null> {
  const hit = cache.get(url);
  if (hit && hit.until > now) return hit.box;
  let box: RenderBox | null = null;
  try {
    const response = await fetchImpl(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    const size = Number(response.headers.get("content-length") ?? 0);
    if (response.ok && size <= MAX_BYTES) {
      const body = Buffer.from(await response.arrayBuffer());
      if (body.length <= MAX_BYTES) box = pngAlphaBounds(body);
    }
  } catch {
    box = null;
  }
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
  cache.set(url, { box, until: now + (box ? CACHE_TTL_MS : FAILURE_TTL_MS) });
  return box;
}
