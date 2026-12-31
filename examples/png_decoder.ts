import { Crc, InvalidArgumentError, PredictiveFilter } from "dcp-js";
import { PngImage, zlibInflate } from "./image_support.js";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function toBytes(data: Uint8Array | ArrayLike<number>): Uint8Array {
  if (data instanceof Uint8Array) {
    return data;
  }
  const result = new Uint8Array(data.length);
  for (let index = 0; index < data.length; index++) {
    result[index] = data[index] & 0xff;
  }
  return result;
}

function readInt(data: Uint8Array, offset: number): number {
  return (
    ((data[offset] & 0xff) << 24) |
    ((data[offset + 1] & 0xff) << 16) |
    ((data[offset + 2] & 0xff) << 8) |
    (data[offset + 3] & 0xff)
  );
}

export class PngDecoder {
  private constructor() {}

  public static decode(png: Uint8Array | ArrayLike<number> | null | undefined): PngImage {
    if (png === null || png === undefined || png.length < 8) {
      throw new InvalidArgumentError("PNG data is too short.");
    }
    for (let index = 0; index < SIGNATURE.length; index++) {
      if ((png[index] & 0xff) !== SIGNATURE[index]) {
        throw new InvalidArgumentError("Invalid PNG signature.");
      }
    }
    const data = toBytes(png);
    let width = 0;
    let height = 0;
    let colorType = -1;
    const idat: number[] = [];
    let seenIend = false;
    let position = 8;
    const crc32 = Crc.crc32();
    while (position + 12 <= data.length) {
      const length = readInt(data, position);
      if (length < 0 || position + 12 + length > data.length) {
        throw new InvalidArgumentError("PNG chunk length out of range.");
      }
      const chunkType = String.fromCharCode(
        data[position + 4],
        data[position + 5],
        data[position + 6],
        data[position + 7]
      );
      const dataStart = position + 8;
      if (chunkType === "IHDR") {
        if (length !== 13) {
          throw new InvalidArgumentError("Invalid IHDR length.");
        }
        width = readInt(data, dataStart);
        height = readInt(data, dataStart + 4);
        const bitDepth = data[dataStart + 8] & 0xff;
        colorType = data[dataStart + 9] & 0xff;
        const compression = data[dataStart + 10] & 0xff;
        const filterMethod = data[dataStart + 11] & 0xff;
        const interlace = data[dataStart + 12] & 0xff;
        if (
          width <= 0 ||
          height <= 0 ||
          bitDepth !== 8 ||
          compression !== 0 ||
          filterMethod !== 0 ||
          interlace !== 0
        ) {
          throw new InvalidArgumentError("Unsupported PNG header.");
        }
        if (colorType !== 0 && colorType !== 2 && colorType !== 6) {
          throw new InvalidArgumentError("Unsupported PNG color type: " + colorType);
        }
      } else if (chunkType === "IDAT") {
        for (let index = 0; index < length; index++) {
          idat.push(data[dataStart + index] & 0xff);
        }
      }
      const storedCrc = readInt(data, dataStart + length) >>> 0;
      const computedCrc = crc32.compute(data, position + 4, 4 + length) >>> 0;
      if (storedCrc !== computedCrc) {
        throw new InvalidArgumentError("PNG chunk CRC mismatch.");
      }
      if (chunkType === "IEND") {
        seenIend = true;
        break;
      }
      position += 12 + length;
    }
    if (width === 0 || height === 0) {
      throw new InvalidArgumentError("PNG missing IHDR.");
    }
    if (!seenIend) {
      throw new InvalidArgumentError("PNG missing IEND.");
    }
    const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : 4;
    const scanlineBytes = width * channels;
    const expectedSize = height * (scanlineBytes + 1);
    if (!isFinite(expectedSize) || expectedSize < 0) {
      throw new InvalidArgumentError("Unsupported PNG header.");
    }
    let inflated: Uint8Array;
    try {
      inflated = zlibInflate(new Uint8Array(idat));
    } catch (error) {
      throw new InvalidArgumentError("Invalid PNG DEFLATE stream.");
    }
    if (inflated.length !== expectedSize) {
      throw new InvalidArgumentError("PNG inflated size mismatch.");
    }
    const pixels = new Uint8Array(height * scanlineBytes);
    for (let y = 0; y < height; y++) {
      const source = y * (scanlineBytes + 1);
      const filter = inflated[source] & 0xff;
      const rowStart = y * scanlineBytes;
      for (let x = 0; x < scanlineBytes; x++) {
        const value = inflated[source + 1 + x] & 0xff;
        const left = x >= channels ? pixels[rowStart + x - channels] & 0xff : 0;
        const up = y > 0 ? pixels[rowStart - scanlineBytes + x] & 0xff : 0;
        const upLeft =
          x >= channels && y > 0
            ? pixels[rowStart - scanlineBytes + x - channels] & 0xff
            : 0;
        let decoded: number;
        try {
          decoded = PredictiveFilter.decode(filter, value, left, up, upLeft);
        } catch (error) {
          throw new InvalidArgumentError("Unsupported PNG scanline filter: " + filter);
        }
        pixels[rowStart + x] = decoded & 0xff;
      }
    }
    const argb: number[] = [];
    for (let index = 0; index < width * height; index++) {
      if (channels === 1) {
        const gray = pixels[index] & 0xff;
        argb.push((0xff000000 | (gray << 16) | (gray << 8) | gray) >>> 0);
      } else if (channels === 3) {
        const p = index * 3;
        argb.push(
          (
            0xff000000 |
            ((pixels[p] & 0xff) << 16) |
            ((pixels[p + 1] & 0xff) << 8) |
            (pixels[p + 2] & 0xff)
          ) >>> 0
        );
      } else {
        const p = index * 4;
        argb.push(
          (
            ((pixels[p + 3] & 0xff) << 24) |
            ((pixels[p] & 0xff) << 16) |
            ((pixels[p + 1] & 0xff) << 8) |
            (pixels[p + 2] & 0xff)
          ) >>> 0
        );
      }
    }
    return { width: width, height: height, argb: argb };
  }
}

export function decodePng(png: Uint8Array | ArrayLike<number> | null | undefined): PngImage {
  return PngDecoder.decode(png);
}

export const decode = decodePng;
export type Image = PngImage;
export default PngDecoder;
