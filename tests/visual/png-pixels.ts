import { inflateSync } from "node:zlib";

/**
 * Decodificador PNG mínimo (RGB8/RGBA8, não entrelaçado) para asserções de
 * pixels REAIS nos gates visuais — sem dependência de imagem. Screenshots do
 * Playwright são PNG colorType 2 (RGB); qualquer outro formato falha explicitamente.
 */
export interface PngImage {
  readonly width: number;
  readonly height: number;
  readonly channels: number;
  readonly pixels: Uint8Array;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function decodePng(buffer: Buffer): PngImage {
  if (!buffer.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error("assinatura PNG ausente.");
  }
  let width = 0;
  let height = 0;
  let channels = 0;
  const idatChunks: Buffer[] = [];
  let offset = 8;
  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const bitDepth = data[8];
      const colorType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
        throw new Error(
          `PNG não suportado: bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`,
        );
      }
      channels = colorType === 6 ? 4 : 3;
    } else if (type === "IDAT") {
      idatChunks.push(data);
    } else if (type === "IEND") {
      break;
    }
    offset += 12 + length;
  }
  if (width === 0 || height === 0) {
    throw new Error("IHDR ausente.");
  }
  const raw = inflateSync(Buffer.concat(idatChunks));
  const stride = width * channels;
  const pixels = new Uint8Array(width * height * channels);
  let previousRow = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const row = new Uint8Array(stride);
    for (let x = 0; x < stride; x += 1) {
      const value = raw[rowStart + x] ?? 0;
      const left = x >= channels ? (row[x - channels] ?? 0) : 0;
      const up = previousRow[x] ?? 0;
      const upLeft = x >= channels ? (previousRow[x - channels] ?? 0) : 0;
      row[x] = (value + unfilter(filter ?? 0, left, up, upLeft)) & 0xff;
    }
    pixels.set(row, y * stride);
    previousRow = row;
  }
  return { width, height, channels, pixels };
}

function unfilter(filter: number, left: number, up: number, upLeft: number): number {
  if (filter === 0) {
    return 0;
  }
  if (filter === 1) {
    return left;
  }
  if (filter === 2) {
    return up;
  }
  if (filter === 3) {
    return Math.floor((left + up) / 2);
  }
  if (filter === 4) {
    return paeth(left, up, upLeft);
  }
  throw new Error(`filtro PNG desconhecido: ${filter}`);
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const distanceLeft = Math.abs(estimate - left);
  const distanceUp = Math.abs(estimate - up);
  const distanceUpLeft = Math.abs(estimate - upLeft);
  if (distanceLeft <= distanceUp && distanceLeft <= distanceUpLeft) {
    return left;
  }
  return distanceUp <= distanceUpLeft ? up : upLeft;
}

export function getPixel(
  image: PngImage,
  x: number,
  y: number,
): readonly [number, number, number, number] {
  const offset = (y * image.width + x) * image.channels;
  return [
    image.pixels[offset] ?? 0,
    image.pixels[offset + 1] ?? 0,
    image.pixels[offset + 2] ?? 0,
    image.channels === 4 ? (image.pixels[offset + 3] ?? 0) : 255,
  ];
}

/** Cores distintas numa região central — cubo renderizado produz múltiplas faces/normais. */
export function countDistinctColors(image: PngImage, regionSize: number): number {
  const colors = new Set<string>();
  const startX = Math.floor((image.width - regionSize) / 2);
  const startY = Math.floor((image.height - regionSize) / 2);
  for (let y = startY; y < startY + regionSize; y += 1) {
    for (let x = startX; x < startX + regionSize; x += 1) {
      colors.add(getPixel(image, x, y).join(","));
    }
  }
  return colors.size;
}
