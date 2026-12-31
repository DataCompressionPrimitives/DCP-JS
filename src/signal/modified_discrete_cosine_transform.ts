import { InvalidArgumentError } from "../errors.js";
import { FastFourierTransform } from "./fast_fourier_transform.js";

type MutableNumberArray = {
  length: number;
  [index: number]: number;
};

/** Modified Discrete Cosine Transform (MDCT) and inverse MDCT for lapped audio blocks. */
export class ModifiedDiscreteCosineTransform {
  private constructor() {}

  /** Fast MDCT using a 4N-point FFT when N is a power of two. */
  public static forwardFast(frame: ArrayLike<number> | null | undefined): number[] {
    ModifiedDiscreteCosineTransform.validateFrame(frame);
    const values = frame as ArrayLike<number>;
    const coefficients = values.length / 2;
    if ((coefficients & (coefficients - 1)) !== 0) {
      return ModifiedDiscreteCosineTransform.forward(values);
    }
    const transformLength = 4 * coefficients;
    const real = ModifiedDiscreteCosineTransform.zeros(transformLength);
    const imaginary = ModifiedDiscreteCosineTransform.zeros(transformLength);
    for (let index = 0; index < values.length; index++) real[index] = values[index];
    FastFourierTransform.forward(real as MutableNumberArray, imaginary as MutableNumberArray);
    const spectrum = ModifiedDiscreteCosineTransform.zeros(coefficients);
    for (let k = 0; k < coefficients; k++) {
      const bin = 2 * k + 1;
      const phase = Math.PI * (coefficients + 1) * bin / (4.0 * coefficients);
      spectrum[k] = real[bin] * Math.cos(phase) + imaginary[bin] * Math.sin(phase);
    }
    return spectrum;
  }

  /** Fast inverse MDCT using a 4N-point FFT when N is a power of two. */
  public static inverseFast(spectrum: ArrayLike<number> | null | undefined): number[] {
    ModifiedDiscreteCosineTransform.validateSpectrum(spectrum);
    const values = spectrum as ArrayLike<number>;
    const coefficients = values.length;
    if ((coefficients & (coefficients - 1)) !== 0) {
      return ModifiedDiscreteCosineTransform.inverse(values);
    }
    const transformLength = 4 * coefficients;
    const real = ModifiedDiscreteCosineTransform.zeros(transformLength);
    const imaginary = ModifiedDiscreteCosineTransform.zeros(transformLength);
    for (let k = 0; k < coefficients; k++) {
      const bin = 2 * k + 1;
      const phase = Math.PI * (coefficients + 1) * bin / (4.0 * coefficients);
      const scaled = 4.0 * values[k];
      const cosine = Math.cos(phase);
      const sine = Math.sin(phase);
      real[bin] = scaled * cosine;
      imaginary[bin] = scaled * sine;
      real[transformLength - bin] = scaled * cosine;
      imaginary[transformLength - bin] = -scaled * sine;
    }
    FastFourierTransform.inverse(real as MutableNumberArray, imaginary as MutableNumberArray);
    const frame = ModifiedDiscreteCosineTransform.zeros(2 * coefficients);
    for (let index = 0; index < frame.length; index++) frame[index] = real[index];
    return frame;
  }

  /** Direct MDCT of a 2N-sample frame producing N spectral coefficients. */
  public static forward(frame: ArrayLike<number> | null | undefined): number[] {
    ModifiedDiscreteCosineTransform.validateFrame(frame);
    const values = frame as ArrayLike<number>;
    const coefficients = values.length / 2;
    const spectrum = ModifiedDiscreteCosineTransform.zeros(coefficients);
    const scale = Math.PI / coefficients;
    for (let k = 0; k < coefficients; k++) {
      let sum = 0.0;
      for (let n = 0; n < values.length; n++) {
        sum += values[n] * Math.cos(scale * (n + 0.5 + coefficients / 2.0) * (k + 0.5));
      }
      spectrum[k] = sum;
    }
    return spectrum;
  }

  /** Direct inverse MDCT of N spectral coefficients producing a 2N-sample frame. */
  public static inverse(spectrum: ArrayLike<number> | null | undefined): number[] {
    ModifiedDiscreteCosineTransform.validateSpectrum(spectrum);
    const values = spectrum as ArrayLike<number>;
    const coefficients = values.length;
    const frame = ModifiedDiscreteCosineTransform.zeros(2 * coefficients);
    const scale = Math.PI / coefficients;
    const normalization = 2.0 / coefficients;
    for (let n = 0; n < frame.length; n++) {
      let sum = 0.0;
      for (let k = 0; k < coefficients; k++) {
        sum += values[k] * Math.cos(scale * (n + 0.5 + coefficients / 2.0) * (k + 0.5));
      }
      frame[n] = normalization * sum;
    }
    return frame;
  }

  /** Generates a sine window of the requested positive frame length. */
  public static sineWindow(frameLength: number): number[] {
    if (frameLength <= 0) {
      throw new InvalidArgumentError("Window length must be positive.");
    }
    const window = ModifiedDiscreteCosineTransform.zeros(frameLength);
    for (let index = 0; index < frameLength; index++) {
      window[index] = Math.sin((Math.PI / frameLength) * (index + 0.5));
    }
    return window;
  }

  private static zeros(length: number): number[] {
    const result: number[] = [];
    for (let index = 0; index < length; index++) result.push(0);
    return result;
  }

  private static validateFrame(frame: ArrayLike<number> | null | undefined): void {
    if (frame === null || frame === undefined || (frame.length & 1) !== 0 || frame.length === 0) {
      throw new InvalidArgumentError("MDCT frame length must be a positive even number.");
    }
  }

  private static validateSpectrum(spectrum: ArrayLike<number> | null | undefined): void {
    if (spectrum === null || spectrum === undefined || spectrum.length === 0) {
      throw new InvalidArgumentError("MDCT spectrum must not be empty.");
    }
  }
}

export default ModifiedDiscreteCosineTransform;
