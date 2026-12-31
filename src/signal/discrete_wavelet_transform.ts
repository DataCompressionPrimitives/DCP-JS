import { InvalidArgumentError } from "../errors.js";

/** 1D Haar, LeGall 5/3 and CDF 9/7 lifting wavelet transforms. */
export class DiscreteWaveletTransform {
  private static readonly CDF97_ALPHA = -1.586134342059924;
  private static readonly CDF97_BETA = -0.052980118572961;
  private static readonly CDF97_GAMMA = 0.882911075530934;
  private static readonly CDF97_DELTA = 0.443506852043971;
  private static readonly CDF97_K = 1.230174104914001;

  private constructor() {}

  /** Haar forward transform for an even-length floating-point signal. */
  public static haarForward(input: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(input);
    const values = input as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[2 * index]);
      odd.push(values[2 * index + 1] - even[index]);
      even[index] += 0.5 * odd[index];
    }
    return DiscreteWaveletTransform.pack(even, odd);
  }

  /** Haar inverse transform reconstructing the original interleaved signal. */
  public static haarInverse(transformed: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(transformed);
    const values = transformed as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[index] - 0.5 * values[half + index]);
      odd.push(values[half + index] + even[index]);
    }
    return DiscreteWaveletTransform.unpack(even, odd);
  }

  /** Reversible integer Haar forward transform for even-length signals. */
  public static haarForwardInt(input: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEvenInt(input);
    const values = input as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[2 * index] | 0);
      odd.push((values[2 * index + 1] - even[index]) | 0);
      even[index] = (even[index] + (odd[index] >> 1)) | 0;
    }
    return DiscreteWaveletTransform.packInt(even, odd);
  }

  /** Reversible integer Haar inverse transform. */
  public static haarInverseInt(transformed: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEvenInt(transformed);
    const values = transformed as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[index] | 0);
      odd.push(values[half + index] | 0);
    }
    for (let index = 0; index < half; index++) {
      even[index] = (even[index] - (odd[index] >> 1)) | 0;
    }
    for (let index = 0; index < half; index++) {
      odd[index] = (odd[index] + even[index]) | 0;
    }
    return DiscreteWaveletTransform.unpackInt(even, odd);
  }

  /** LeGall 5/3 floating-point lifting forward transform. */
  public static lift53Forward(input: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(input);
    const values = input as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[2 * index]);
      odd.push(values[2 * index + 1]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] -= 0.5 * (even[index] + even[(index + 1) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] += 0.25 * (odd[(index - 1 + half) % half] + odd[index]);
    }
    return DiscreteWaveletTransform.pack(even, odd);
  }

  /** LeGall 5/3 floating-point lifting inverse transform. */
  public static lift53Inverse(transformed: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(transformed);
    const values = transformed as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[index]);
      odd.push(values[half + index]);
    }
    for (let index = 0; index < half; index++) {
      even[index] -= 0.25 * (odd[(index - 1 + half) % half] + odd[index]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] += 0.5 * (even[index] + even[(index + 1) % half]);
    }
    return DiscreteWaveletTransform.unpack(even, odd);
  }

  /** Reversible integer LeGall 5/3 lifting forward transform. */
  public static lift53ForwardInt(input: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEvenInt(input);
    const values = input as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[2 * index] | 0);
      odd.push(values[2 * index + 1] | 0);
    }
    for (let index = 0; index < half; index++) {
      odd[index] = (odd[index] - ((even[index] + even[(index + 1) % half]) >> 1)) | 0;
    }
    for (let index = 0; index < half; index++) {
      even[index] = (even[index] + ((odd[(index - 1 + half) % half] + odd[index] + 2) >> 2)) | 0;
    }
    return DiscreteWaveletTransform.packInt(even, odd);
  }

  /** Reversible integer LeGall 5/3 lifting inverse transform. */
  public static lift53InverseInt(transformed: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEvenInt(transformed);
    const values = transformed as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[index] | 0);
      odd.push(values[half + index] | 0);
    }
    for (let index = 0; index < half; index++) {
      even[index] = (even[index] - ((odd[(index - 1 + half) % half] + odd[index] + 2) >> 2)) | 0;
    }
    for (let index = 0; index < half; index++) {
      odd[index] = (odd[index] + ((even[index] + even[(index + 1) % half]) >> 1)) | 0;
    }
    return DiscreteWaveletTransform.unpackInt(even, odd);
  }

  /** CDF 9/7 floating-point lifting forward transform. */
  public static lift97Forward(input: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(input);
    const values = input as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[2 * index]);
      odd.push(values[2 * index + 1]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] += DiscreteWaveletTransform.CDF97_ALPHA * (even[index] + even[(index + 1) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] += DiscreteWaveletTransform.CDF97_BETA * (odd[index] + odd[(index - 1 + half) % half]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] += DiscreteWaveletTransform.CDF97_GAMMA * (even[index] + even[(index + 1) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] += DiscreteWaveletTransform.CDF97_DELTA * (odd[index] + odd[(index - 1 + half) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] /= DiscreteWaveletTransform.CDF97_K;
      odd[index] *= DiscreteWaveletTransform.CDF97_K;
    }
    return DiscreteWaveletTransform.pack(even, odd);
  }

  /** CDF 9/7 floating-point lifting inverse transform. */
  public static lift97Inverse(transformed: ArrayLike<number> | null | undefined): number[] {
    DiscreteWaveletTransform.validateEven(transformed);
    const values = transformed as ArrayLike<number>;
    const half = values.length / 2;
    const even: number[] = [];
    const odd: number[] = [];
    for (let index = 0; index < half; index++) {
      even.push(values[index] * DiscreteWaveletTransform.CDF97_K);
      odd.push(values[half + index] / DiscreteWaveletTransform.CDF97_K);
    }
    for (let index = 0; index < half; index++) {
      even[index] -= DiscreteWaveletTransform.CDF97_DELTA * (odd[index] + odd[(index - 1 + half) % half]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] -= DiscreteWaveletTransform.CDF97_GAMMA * (even[index] + even[(index + 1) % half]);
    }
    for (let index = 0; index < half; index++) {
      even[index] -= DiscreteWaveletTransform.CDF97_BETA * (odd[index] + odd[(index - 1 + half) % half]);
    }
    for (let index = 0; index < half; index++) {
      odd[index] -= DiscreteWaveletTransform.CDF97_ALPHA * (even[index] + even[(index + 1) % half]);
    }
    return DiscreteWaveletTransform.unpack(even, odd);
  }

  private static pack(even: number[], odd: number[]): number[] {
    const result: number[] = [];
    for (let index = 0; index < even.length; index++) result.push(even[index]);
    for (let index = 0; index < odd.length; index++) result.push(odd[index]);
    return result;
  }

  private static unpack(even: number[], odd: number[]): number[] {
    const result: number[] = [];
    for (let index = 0; index < even.length; index++) {
      result.push(even[index]);
      result.push(odd[index]);
    }
    return result;
  }

  private static packInt(even: number[], odd: number[]): number[] {
    return DiscreteWaveletTransform.pack(even, odd);
  }

  private static unpackInt(even: number[], odd: number[]): number[] {
    return DiscreteWaveletTransform.unpack(even, odd);
  }

  private static validateEvenInt(input: ArrayLike<number> | null | undefined): void {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    if ((input.length & 1) !== 0) {
      throw new InvalidArgumentError("Wavelet transform length must be even: " + input.length);
    }
  }

  private static validateEven(input: ArrayLike<number> | null | undefined): void {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("Input must not be null.");
    }
    if ((input.length & 1) !== 0) {
      throw new InvalidArgumentError("Wavelet transform length must be even: " + input.length);
    }
  }
}

export default DiscreteWaveletTransform;
