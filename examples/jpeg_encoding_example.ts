import { InvalidArgumentError } from "dcp-js";
import { JpegEncoder } from "./jpeg_encoder.js";

export interface JpegEncodingSummary {
  width: number;
  height: number;
  jpegBytes: number;
  rawBytes: number;
}

function isPositiveInteger(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value && value > 0;
}

export class JpegEncodingExample {
  private constructor() {}

  public static sampleGrayscale(width: number, height: number): number[] {
    if (!isPositiveInteger(width) || !isPositiveInteger(height)) {
      throw new InvalidArgumentError("Invalid grayscale image dimensions.");
    }
    const pixels: number[] = [];
    const halfWidth = Math.floor(width / 2);
    const halfHeight = Math.floor(height / 2);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - halfWidth;
        const dy = y - halfHeight;
        const circle = dx * dx + dy * dy < 64 ? 80 : 0;
        let value =
          60 +
          Math.floor((x * 160) / width) +
          Math.floor((y * 60) / height) +
          circle;
        if (value < 0) {
          value = 0;
        }
        if (value > 255) {
          value = 255;
        }
        pixels.push(value);
      }
    }
    return pixels;
  }

  public static run(): JpegEncodingSummary {
    const width = 64;
    const height = 48;
    const pixels = JpegEncodingExample.sampleGrayscale(width, height);
    const jpeg = JpegEncoder.encode(width, height, pixels);
    return {
      width: width,
      height: height,
      jpegBytes: jpeg.length,
      rawBytes: pixels.length
    };
  }

  public static main(): JpegEncodingSummary {
    return JpegEncodingExample.run();
  }
}

export function sampleGrayscale(width: number, height: number): number[] {
  return JpegEncodingExample.sampleGrayscale(width, height);
}

export function runJpegEncoding(): JpegEncodingSummary {
  return JpegEncodingExample.run();
}

export default JpegEncodingExample;
