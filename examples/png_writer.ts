import { Crc, InvalidArgumentError, PredictiveFilter } from "dcp-js";
import { zlibDeflate } from "./image_support.js";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function isIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

function writeUint32(output: number[], value: number): void {
  output.push(
    Math.floor(value / 16777216) & 0xff,
    Math.floor(value / 65536) & 0xff,
    Math.floor(value / 256) & 0xff,
    value & 0xff
  );
}

function appendChunk(output: number[], type: string, data: Uint8Array): void {
  writeUint32(output, data.length);
  const typeBytes = new Uint8Array(4);
  for (let index = 0; index < 4; index++) {
    typeBytes[index] = type.charCodeAt(index) & 0xff;
    output.push(typeBytes[index]);
  }
  const combined = new Uint8Array(4 + data.length);
  combined.set(typeBytes, 0);
  combined.set(data, 4);
  for (let index = 0; index < data.length; index++) {
    output.push(data[index] & 0xff);
  }
  const crc = Crc.crc32().compute(combined) >>> 0;
  writeUint32(output, crc);
}

export class PngWriter {
  private constructor() {}

  public static writeRgb(
    width: number,
    height: number,
    rgb: ArrayLike<number> | null | undefined,
    rowFilters?: ArrayLike<number> | null
  ): Uint8Array {
    if (
      !isIntegerValue(width) ||
      !isIntegerValue(height) ||
      width <= 0 ||
      height <= 0 ||
      rgb === null ||
      rgb === undefined ||
      rgb.length !== width * height
    ) {
      throw new InvalidArgumentError("Invalid RGB image dimensions.");
    }
    for (let index = 0; index < rgb.length; index++) {
      const pixel = rgb[index];
      if (!isIntegerValue(pixel) || pixel < 0 || pixel > 0xffffff) {
        throw new InvalidArgumentError("Invalid RGB pixel value.");
      }
    }
    const filters: number[] = [];
    if (rowFilters === null || rowFilters === undefined || rowFilters.length === 0) {
      filters.push(0);
    } else {
      for (let index = 0; index < rowFilters.length; index++) {
        const filter = rowFilters[index];
        if (!isIntegerValue(filter) || filter < 0 || filter > 4) {
          throw new InvalidArgumentError("Unsupported PNG scanline filter: " + filter);
        }
        filters.push(filter);
      }
    }

    const png: number[] = [];
    for (let index = 0; index < SIGNATURE.length; index++) {
      png.push(SIGNATURE[index]);
    }
    const ihdr = new Uint8Array(13);
    ihdr[0] = Math.floor(width / 16777216) & 0xff;
    ihdr[1] = Math.floor(width / 65536) & 0xff;
    ihdr[2] = Math.floor(width / 256) & 0xff;
    ihdr[3] = width & 0xff;
    ihdr[4] = Math.floor(height / 16777216) & 0xff;
    ihdr[5] = Math.floor(height / 65536) & 0xff;
    ihdr[6] = Math.floor(height / 256) & 0xff;
    ihdr[7] = height & 0xff;
    ihdr[8] = 8;
    ihdr[9] = 2;
    ihdr[10] = 0;
    ihdr[11] = 0;
    ihdr[12] = 0;
    appendChunk(png, "IHDR", ihdr);

    const raw = new Uint8Array(height * (1 + width * 3));
    let rawPosition = 0;
    for (let y = 0; y < height; y++) {
      const filter = filters[y % filters.length];
      raw[rawPosition++] = filter & 0xff;
      for (let x = 0; x < width; x++) {
        const pixel = rgb[y * width + x];
        const red = Math.floor(pixel / 65536) & 0xff;
        const green = Math.floor(pixel / 256) & 0xff;
        const blue = pixel & 0xff;
        const leftPixel = x > 0 ? rgb[y * width + x - 1] : 0;
        const upPixel = y > 0 ? rgb[(y - 1) * width + x] : 0;
        const upLeftPixel = x > 0 && y > 0 ? rgb[(y - 1) * width + x - 1] : 0;
        const leftRed = Math.floor(leftPixel / 65536) & 0xff;
        const leftGreen = Math.floor(leftPixel / 256) & 0xff;
        const leftBlue = leftPixel & 0xff;
        const upRed = Math.floor(upPixel / 65536) & 0xff;
        const upGreen = Math.floor(upPixel / 256) & 0xff;
        const upBlue = upPixel & 0xff;
        const upLeftRed = Math.floor(upLeftPixel / 65536) & 0xff;
        const upLeftGreen = Math.floor(upLeftPixel / 256) & 0xff;
        const upLeftBlue = upLeftPixel & 0xff;
        raw[rawPosition++] = PredictiveFilter.encode(filter, red, leftRed, upRed, upLeftRed) & 0xff;
        raw[rawPosition++] = PredictiveFilter.encode(filter, green, leftGreen, upGreen, upLeftGreen) & 0xff;
        raw[rawPosition++] = PredictiveFilter.encode(filter, blue, leftBlue, upBlue, upLeftBlue) & 0xff;
      }
    }
    const compressed = zlibDeflate(raw);
    appendChunk(png, "IDAT", compressed);
    appendChunk(png, "IEND", new Uint8Array(0));
    const result = new Uint8Array(png.length);
    for (let index = 0; index < png.length; index++) {
      result[index] = png[index] & 0xff;
    }
    return result;
  }

  public static writeRGB(
    width: number,
    height: number,
    rgb: ArrayLike<number> | null | undefined,
    rowFilters?: ArrayLike<number> | null
  ): Uint8Array {
    return PngWriter.writeRgb(width, height, rgb, rowFilters);
  }
}

export function writeRgbPng(
  width: number,
  height: number,
  rgb: ArrayLike<number> | null | undefined,
  rowFilters?: ArrayLike<number> | null
): Uint8Array {
  return PngWriter.writeRgb(width, height, rgb, rowFilters);
}

export default PngWriter;
