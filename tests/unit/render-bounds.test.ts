import { deflateSync } from "node:zlib";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearRenderBoundsCache,
  fetchRenderBox,
  pngAlphaBounds,
} from "@/server/integrations/render-bounds";

function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  // CRC non vérifié par le lecteur : quatre octets suffisent.
  return Buffer.concat([head, data, Buffer.alloc(4)]);
}

/**
 * PNG minimal : `opaque(x, y)` dit si un pixel est opaque. Chaque ligne utilise le filtre
 * `filter(y)` pour couvrir les cinq filtres PNG.
 */
function png(
  width: number,
  height: number,
  opaque: (x: number, y: number) => boolean,
  { channels = 4, filter = (y: number) => y % 5, depth = 8, interlace = 0 } = {},
): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = depth;
  ihdr[9] = channels === 4 ? 6 : channels === 2 ? 4 : 2;
  ihdr[12] = interlace;
  const stride = width * channels;
  const rows: Buffer[] = [];
  let prev = new Uint8Array(stride);
  for (let y = 0; y < height; y++) {
    const line = new Uint8Array(stride);
    for (let x = 0; x < width; x++) {
      for (let c = 0; c < channels; c++) line[x * channels + c] = (x * 7 + y * 3 + c * 11) & 0xff;
      line[x * channels + channels - 1] = opaque(x, y) ? 255 : 0;
    }
    const f = filter(y);
    const out = Buffer.alloc(stride + 1);
    out[0] = f;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? line[i - channels] : 0;
      const b = prev[i];
      const c = i >= channels ? prev[i - channels] : 0;
      const p = a + b - c;
      const pa = Math.abs(p - a);
      const pb = Math.abs(p - b);
      const pc = Math.abs(p - c);
      const predictor = [0, a, b, (a + b) >> 1, pa <= pb && pa <= pc ? a : pb <= pc ? b : c][f];
      out[1 + i] = (line[i] - predictor) & 0xff;
    }
    rows.push(out);
    prev = line;
  }
  const data = deflateSync(Buffer.concat(rows));
  // Deux IDAT pour vérifier qu'ils sont recollés.
  const half = Math.floor(data.length / 2);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("tEXt", Buffer.from("Comment\0test")),
    chunk("IDAT", data.subarray(0, half)),
    chunk("IDAT", data.subarray(half)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const figure = (x: number, y: number) => x >= 12 && x <= 20 && y >= 5 && y <= 30;

describe("pngAlphaBounds", () => {
  it("mesure la zone opaque avec les cinq filtres PNG", () => {
    expect(pngAlphaBounds(png(40, 36, figure))).toEqual({
      width: 40,
      height: 36,
      x: 12,
      y: 5,
      w: 9,
      h: 26,
    });
  });

  it("lit aussi le gris avec alpha", () => {
    expect(pngAlphaBounds(png(10, 10, (x, y) => x === 3 && y === 7, { channels: 2 }))).toEqual({
      width: 10,
      height: 10,
      x: 3,
      y: 7,
      w: 1,
      h: 1,
    });
  });

  it("refuse les formats non pris en charge et les fichiers invalides", () => {
    expect(pngAlphaBounds(png(8, 8, () => true, { channels: 3 }))).toBeNull();
    expect(pngAlphaBounds(png(8, 8, () => true, { depth: 16 }))).toBeNull();
    expect(pngAlphaBounds(png(8, 8, () => true, { interlace: 1 }))).toBeNull();
    expect(pngAlphaBounds(png(8, 8, () => true, { filter: () => 9 }))).toBeNull();
    expect(pngAlphaBounds(png(8, 8, () => false))).toBeNull();
    expect(pngAlphaBounds(Buffer.from("pas une image du tout, vraiment pas"))).toBeNull();
    const truncated = png(8, 8, () => true);
    expect(pngAlphaBounds(truncated.subarray(0, truncated.length - 30))).toBeNull();
  });

  it("refuse des données compressées invalides ou trop courtes", () => {
    const valid = png(8, 8, () => true);
    const ihdrEnd = 8 + 12 + 13;
    const head = valid.subarray(0, ihdrEnd);
    const end = chunk("IEND", Buffer.alloc(0));
    expect(pngAlphaBounds(Buffer.concat([head, chunk("IDAT", Buffer.from("xx")), end]))).toBeNull();
    expect(
      pngAlphaBounds(Buffer.concat([head, chunk("IDAT", deflateSync(Buffer.alloc(3))), end])),
    ).toBeNull();
  });
});

describe("fetchRenderBox", () => {
  beforeEach(() => clearRenderBoundsCache());
  const URL_A = "https://render.worldofwarcraft.com/forever-eu/character/1/1-main-raw.png";

  function server(body: Buffer | null, headers: Record<string, string> = {}) {
    let calls = 0;
    const fetchImpl = (async () => {
      calls++;
      if (body === null) throw new Error("réseau");
      return new Response(new Uint8Array(body), { status: 200, headers });
    }) as unknown as typeof fetch;
    return { fetchImpl, calls: () => calls };
  }

  it("mesure le rendu et garde la mesure en cache", async () => {
    const { fetchImpl, calls } = server(png(40, 36, figure));
    const box = await fetchRenderBox(URL_A, fetchImpl, 0);
    expect(box).toMatchObject({ x: 12, y: 5, w: 9, h: 26 });
    expect(await fetchRenderBox(URL_A, fetchImpl, 1000)).toEqual(box);
    expect(calls()).toBe(1);
    // Six heures plus tard, nouvelle mesure.
    await fetchRenderBox(URL_A, fetchImpl, 7 * 3600 * 1000);
    expect(calls()).toBe(2);
  });

  it("renvoie null si le rendu est inaccessible, trop lourd ou illisible", async () => {
    expect(await fetchRenderBox(URL_A, server(null).fetchImpl, 0)).toBeNull();
    clearRenderBoundsCache();
    const heavy = server(
      png(4, 4, () => true),
      { "content-length": String(50 * 1024 * 1024) },
    );
    expect(await fetchRenderBox(URL_A, heavy.fetchImpl, 0)).toBeNull();
    clearRenderBoundsCache();
    const notFound = (async () => new Response("", { status: 404 })) as unknown as typeof fetch;
    expect(await fetchRenderBox(URL_A, notFound, 0)).toBeNull();
  });

  it("réessaie un échec au bout de dix minutes", async () => {
    const failing = server(null);
    await fetchRenderBox(URL_A, failing.fetchImpl, 0);
    await fetchRenderBox(URL_A, failing.fetchImpl, 5 * 60 * 1000);
    expect(failing.calls()).toBe(1);
    await fetchRenderBox(URL_A, failing.fetchImpl, 11 * 60 * 1000);
    expect(failing.calls()).toBe(2);
  });

  it("limite la taille du cache", async () => {
    const { fetchImpl, calls } = server(png(4, 4, () => true));
    for (let i = 0; i < 301; i++) await fetchRenderBox(`${URL_A}?n=${i}`, fetchImpl, 0);
    expect(calls()).toBe(301);
    // La première entrée a été évincée.
    await fetchRenderBox(`${URL_A}?n=0`, fetchImpl, 0);
    expect(calls()).toBe(302);
  });
});
