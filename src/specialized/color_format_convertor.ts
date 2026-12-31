import { InvalidArgumentError } from "../errors.js";
import { javaRound } from "../util/numeric.js";

/** RGB/YUV colour format conversions for packed 8-bit RGB byte arrays. */
export class ColorFormatConvertor {
  private constructor() {}

  private static clamp(value: number): number {
    if (value < 0) return 0;
    if (value > 255) return 255;
    return value;
  }

  /** Converts packed RGB bytes to YCbCr bytes using BT.601 full-range coefficients. */
  public static rgbToYcbcr(rgb: ArrayLike<number> | null | undefined): Uint8Array {
    if (rgb === null || rgb === undefined || rgb.length % 3 !== 0) {
      throw new InvalidArgumentError("RGB data length must be a multiple of 3.");
    }
    const result = new Uint8Array(rgb.length);
    for (let index = 0; index < rgb.length; index += 3) {
      const red = rgb[index] & 0xff;
      const green = rgb[index + 1] & 0xff;
      const blue = rgb[index + 2] & 0xff;
      const y = 0.299 * red + 0.587 * green + 0.114 * blue;
      const cb = 128.0 - 0.168736 * red - 0.331264 * green + 0.5 * blue;
      const cr = 128.0 + 0.5 * red - 0.418688 * green - 0.081312 * blue;
      result[index] = ColorFormatConvertor.clamp(javaRound(y));
      result[index + 1] = ColorFormatConvertor.clamp(javaRound(cb));
      result[index + 2] = ColorFormatConvertor.clamp(javaRound(cr));
    }
    return result;
  }

  /** Converts packed YCbCr bytes back to RGB bytes. */
  public static ycbcrToRgb(ycbcr: ArrayLike<number> | null | undefined): Uint8Array {
    if (ycbcr === null || ycbcr === undefined || ycbcr.length % 3 !== 0) {
      throw new InvalidArgumentError("YCbCr data length must be a multiple of 3.");
    }
    const result = new Uint8Array(ycbcr.length);
    for (let index = 0; index < ycbcr.length; index += 3) {
      const y = ycbcr[index] & 0xff;
      const cb = (ycbcr[index + 1] & 0xff) - 128.0;
      const cr = (ycbcr[index + 2] & 0xff) - 128.0;
      const red = y + 1.402 * cr;
      const green = y - 0.344136 * cb - 0.714136 * cr;
      const blue = y + 1.772 * cb;
      result[index] = ColorFormatConvertor.clamp(javaRound(red));
      result[index + 1] = ColorFormatConvertor.clamp(javaRound(green));
      result[index + 2] = ColorFormatConvertor.clamp(javaRound(blue));
    }
    return result;
  }

  /** Converts packed RGB bytes to one luminance byte per pixel. */
  public static rgbToGrayscale(rgb: ArrayLike<number> | null | undefined): Uint8Array {
    if (rgb === null || rgb === undefined || rgb.length % 3 !== 0) {
      throw new InvalidArgumentError("RGB data length must be a multiple of 3.");
    }
    const gray = new Uint8Array(Math.floor(rgb.length / 3));
    for (let pixel = 0; pixel < gray.length; pixel++) {
      const red = rgb[pixel * 3] & 0xff;
      const green = rgb[pixel * 3 + 1] & 0xff;
      const blue = rgb[pixel * 3 + 2] & 0xff;
      gray[pixel] = ColorFormatConvertor.clamp(javaRound(0.299 * red + 0.587 * green + 0.114 * blue));
    }
    return gray;
  }
}

export default ColorFormatConvertor;
