import { InvalidArgumentError } from "dcp-js";
import { PngDecoder } from "./png_decoder.js";
import { PngWriter } from "./png_writer.js";

export interface PngDecodingSummary {
  width: number;
  height: number;
  pngBytes: number;
  pixelsMatch: boolean;
}

function isPositiveInteger(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value && value > 0;
}

export class PngDecodingExample {
  private constructor() {}

  public static sampleImage(width: number, height: number): number[] {
    if (!isPositiveInteger(width) || !isPositiveInteger(height)) {
      throw new InvalidArgumentError("Invalid RGB image dimensions.");
    }
    const pixels: number[] = [];
    const xScale = Math.max(1, width - 1);
    const yScale = Math.max(1, height - 1);
    const diagonalScale = Math.max(1, width + height - 2);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const red = Math.floor((x * 255) / xScale);
        const green = Math.floor((y * 255) / yScale);
        const blue = Math.floor(((x + y) * 255) / diagonalScale);
        pixels.push((red << 16) | (green << 8) | blue);
      }
    }
    return pixels;
  }

  public static run(): PngDecodingSummary {
    const width = 16;
    const height = 12;
    const pixels = PngDecodingExample.sampleImage(width, height);
    const png = PngWriter.writeRgb(width, height, pixels, [0, 1, 2, 3, 4]);
    const decoded = PngDecoder.decode(png);
    let pixelsMatch =
      decoded.width === width &&
      decoded.height === height &&
      decoded.argb.length === pixels.length;
    if (pixelsMatch) {
      for (let index = 0; index < pixels.length; index++) {
        if ((decoded.argb[index] & 0xffffff) !== pixels[index]) {
          pixelsMatch = false;
          break;
        }
      }
    }
    return {
      width: decoded.width,
      height: decoded.height,
      pngBytes: png.length,
      pixelsMatch: pixelsMatch
    };
  }

  public static main(): PngDecodingSummary {
    return PngDecodingExample.run();
  }
}

export function sampleImage(width: number, height: number): number[] {
  return PngDecodingExample.sampleImage(width, height);
}

export function runPngDecoding(): PngDecodingSummary {
  return PngDecodingExample.run();
}

export default PngDecodingExample;
