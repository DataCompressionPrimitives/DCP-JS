import { InvalidArgumentError } from "../errors.js";

type MutableNumberArray = {
  length: number;
  [index: number]: number;
};

/** Radix-2 Cooley-Tukey Fast Fourier Transform for power-of-two arrays. */
export class FastFourierTransform {
  private constructor() {}

  /** In-place forward FFT using the negative exponent. */
  public static forward(
    real: MutableNumberArray | null | undefined,
    imaginary: MutableNumberArray | null | undefined
  ): void {
    FastFourierTransform.transform(real, imaginary, false);
  }

  /** In-place inverse FFT using the positive exponent and length normalization. */
  public static inverse(
    real: MutableNumberArray | null | undefined,
    imaginary: MutableNumberArray | null | undefined
  ): void {
    FastFourierTransform.transform(real, imaginary, true);
  }

  private static transform(
    real: MutableNumberArray | null | undefined,
    imaginary: MutableNumberArray | null | undefined,
    inverse: boolean
  ): void {
    if (real === null || real === undefined || imaginary === null || imaginary === undefined) {
      throw new InvalidArgumentError("Transform arrays must not be null.");
    }
    if (real.length !== imaginary.length) {
      throw new InvalidArgumentError("Real and imaginary arrays must have the same length.");
    }
    const length = real.length;
    if (length === 0) return;
    if ((length & (length - 1)) !== 0) {
      throw new InvalidArgumentError("FFT length must be a power of two: " + length);
    }
    let reversed = 0;
    for (let index = 0; index < length; index++) {
      if (index < reversed) {
        const tempReal = real[index];
        real[index] = real[reversed];
        real[reversed] = tempReal;
        const tempImaginary = imaginary[index];
        imaginary[index] = imaginary[reversed];
        imaginary[reversed] = tempImaginary;
      }
      let bit = length >>> 1;
      while (bit > 0 && (reversed & bit) !== 0) {
        reversed ^= bit;
        bit >>>= 1;
      }
      reversed ^= bit;
    }
    const halfLength = Math.floor(length / 2);
    const cosine: number[] = [];
    const sine: number[] = [];
    for (let index = 0; index < halfLength; index++) {
      cosine.push(0);
      sine.push(0);
    }
    const direction = inverse ? 2.0 : -2.0;
    for (let index = 0; index < halfLength; index++) {
      const angle = direction * Math.PI * index / length;
      cosine[index] = Math.cos(angle);
      sine[index] = Math.sin(angle);
    }
    for (let span = 2; span <= length; span = span * 2) {
      const half = Math.floor(span / 2);
      const twiddleStep = Math.floor(length / span);
      for (let offset = 0; offset < length; offset += span) {
        for (let butterfly = 0; butterfly < half; butterfly++) {
          const even = offset + butterfly;
          const odd = even + half;
          const tableIndex = butterfly * twiddleStep;
          const twiddleReal = cosine[tableIndex];
          const twiddleImaginary = sine[tableIndex];
          const oddReal = real[odd] * twiddleReal - imaginary[odd] * twiddleImaginary;
          const oddImaginary = real[odd] * twiddleImaginary + imaginary[odd] * twiddleReal;
          real[odd] = real[even] - oddReal;
          imaginary[odd] = imaginary[even] - oddImaginary;
          real[even] += oddReal;
          imaginary[even] += oddImaginary;
        }
      }
    }
    if (inverse) {
      for (let index = 0; index < length; index++) {
        real[index] /= length;
        imaginary[index] /= length;
      }
    }
  }
}

export default FastFourierTransform;
