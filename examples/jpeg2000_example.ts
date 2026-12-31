import { psnr as computePsnr } from "./image_support.js";
import { Jpeg2000Encoder } from "./jpeg2000_encoder.js";
import { JpegEncodingExample } from "./jpeg_encoding_example.js";

export interface Jpeg2000Summary {
  width: number;
  height: number;
  encodedBytes: number;
  rawBytes: number;
  psnr: number;
}

export class Jpeg2000Example {
  private constructor() {}

  public static psnr(original: ArrayLike<number>, reconstructed: ArrayLike<number>): number {
    return computePsnr(original, reconstructed);
  }

  public static run(): Jpeg2000Summary {
    const width = 64;
    const height = 48;
    const pixels = JpegEncodingExample.sampleGrayscale(width, height);
    const encoded = Jpeg2000Encoder.encode(width, height, pixels, 3, 6.0);
    const decoded = Jpeg2000Encoder.decode(encoded);
    return {
      width: width,
      height: height,
      encodedBytes: encoded.length,
      rawBytes: pixels.length,
      psnr: computePsnr(pixels, decoded)
    };
  }

  public static main(): Jpeg2000Summary {
    return Jpeg2000Example.run();
  }
}

export function psnr(original: ArrayLike<number>, reconstructed: ArrayLike<number>): number {
  return computePsnr(original, reconstructed);
}

export function runJpeg2000(): Jpeg2000Summary {
  return Jpeg2000Example.run();
}

export default Jpeg2000Example;
