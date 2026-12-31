import { InvalidArgumentError, IndexOutOfBoundsError } from "../errors.js";
import { isInteger } from "../util/numeric.js";

function reverseBits(value: number, bits: number): number {
  let result = 0;
  for (let index = 0; index < bits; index++) {
    result = result * 2 + (Math.floor(value / Math.pow(2, index)) % 2);
  }
  return result;
}

/** Immutable configurable CRC engine for widths 1 through 32 bits. */
export class Crc {
  private readonly widthValue: number;
  private readonly polynomialValue: number;
  private readonly initialValueValue: number;
  private readonly reflectInputValue: boolean;
  private readonly reflectOutputValue: boolean;
  private readonly xorOutValue: number;
  private readonly baseValue: number;

  private constructor(
    width: number,
    polynomial: number,
    initialValue: number,
    reflectInput: boolean,
    reflectOutput: boolean,
    xorOut: number
  ) {
    if (!isInteger(width) || width < 1 || width > 32) {
      throw new InvalidArgumentError("CRC width must be in range 1-32: " + width);
    }
    const base = Math.pow(2, width);
    if (!isInteger(polynomial) || polynomial < 0) {
      throw new InvalidArgumentError(
        "CRC polynomial must be non-negative: " + polynomial
      );
    }
    const lowPolynomial = polynomial % base;
    const highBits = polynomial - lowPolynomial;
    if (highBits !== 0 && highBits !== base) {
      throw new InvalidArgumentError(
        "CRC polynomial exceeds width " + width + " (full top bit allowed): 0x" + polynomial.toString(16)
      );
    }
    if (lowPolynomial === 0) {
      throw new InvalidArgumentError("CRC polynomial must not be zero.");
    }
    Crc.validateValue(initialValue, "Initial value", width, base);
    Crc.validateValue(xorOut, "XOR out", width, base);
    this.widthValue = width;
    this.polynomialValue = lowPolynomial;
    this.initialValueValue = initialValue;
    this.reflectInputValue = reflectInput;
    this.reflectOutputValue = reflectOutput;
    this.xorOutValue = xorOut;
    this.baseValue = base;
  }

  private static validateValue(
    value: number,
    name: string,
    width: number,
    base: number
  ): void {
    if (!isInteger(value) || value < 0 || value >= base) {
      throw new InvalidArgumentError(
        name + " does not fit in " + width + " bits: " + value
      );
    }
  }

  /** Creates a configurable CRC engine. */
  public static of(
    width: number,
    polynomial: number,
    initialValue: number,
    reflectInput: boolean,
    reflectOutput: boolean,
    xorOut: number
  ): Crc {
    return new Crc(
      width,
      polynomial,
      initialValue,
      reflectInput,
      reflectOutput,
      xorOut
    );
  }

  /** Standard CRC-32/ISO-HDLC (IEEE) used by PNG and many container formats. */
  public static crc32(): Crc {
    return new Crc(32, 0x04c11db7, 0xffffffff, true, true, 0xffffffff);
  }

  /** FT8/FT4 CRC-14 with polynomial 0x6757 (normalized low 14 bits 0x2757). */
  public static ft8(): Crc {
    return new Crc(14, 0x6757, 0, false, false, 0);
  }

  /** Returns the CRC width in bits. */
  public width(): number {
    return this.widthValue;
  }

  /** Returns the normalized polynomial without the implicit top bit. */
  public polynomial(): number {
    return this.polynomialValue;
  }

  /** Returns the initial register value. */
  public initialValue(): number {
    return this.initialValueValue;
  }

  /** Reports whether input bytes are reflected. */
  public reflectInput(): boolean {
    return this.reflectInputValue;
  }

  /** Reports whether the output register is reflected. */
  public reflectOutput(): boolean {
    return this.reflectOutputValue;
  }

  /** Returns the final XOR value. */
  public xorOut(): number {
    return this.xorOutValue;
  }

  /** Computes the CRC over bytes or a byte range. */
  public compute(
    data: ArrayLike<number> | null | undefined,
    offset?: number,
    length?: number
  ): number {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    const start = offset === undefined ? 0 : offset;
    const count = length === undefined ? data.length - start : length;
    if (
      !isInteger(start) ||
      !isInteger(count) ||
      start < 0 ||
      count < 0 ||
      start > data.length - count
    ) {
      throw new IndexOutOfBoundsError(
        "Invalid CRC range. Offset: " +
          start +
          " Length: " +
          count +
          " Size: " +
          data.length
      );
    }
    const topWeight = Math.pow(2, this.widthValue - 1);
    let crc = this.initialValueValue;
    for (let index = 0; index < count; index++) {
      let current = data[start + index] & 0xff;
      if (this.reflectInputValue) {
        current = reverseBits(current, 8);
      }
      for (let bit = 7; bit >= 0; bit--) {
        const inputBit = (current >>> bit) & 1;
        const topBit = Math.floor(crc / topWeight) % 2;
        crc = crc * 2;
        if (crc >= this.baseValue) crc -= this.baseValue;
        if ((topBit ^ inputBit) !== 0) {
          crc = ((crc ^ this.polynomialValue) >>> 0) % this.baseValue;
        }
      }
    }
    if (this.reflectOutputValue) {
      crc = reverseBits(crc, this.widthValue);
    }
    return ((crc ^ this.xorOutValue) >>> 0) % this.baseValue;
  }

  /** Computes the CRC over the first bitLength bits in MSB-first order. */
  public computeBits(
    data: ArrayLike<number> | null | undefined,
    bitLength: number
  ): number {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    if (
      !isInteger(bitLength) ||
      bitLength < 0 ||
      bitLength > data.length * 8
    ) {
      throw new InvalidArgumentError(
        "Invalid CRC bit length. Bits: " +
          bitLength +
          " Bytes: " +
          data.length
      );
    }
    const topWeight = Math.pow(2, this.widthValue - 1);
    let crc = this.initialValueValue;
    for (let bitIndex = 0; bitIndex < bitLength; bitIndex++) {
      const byteIndex = Math.floor(bitIndex / 8);
      const bitInByte = 7 - (bitIndex % 8);
      const inputBit = ((data[byteIndex] & 0xff) >>> bitInByte) & 1;
      const topBit = Math.floor(crc / topWeight) % 2;
      crc = crc * 2;
      if (crc >= this.baseValue) crc -= this.baseValue;
      if ((topBit ^ inputBit) !== 0) {
        crc = ((crc ^ this.polynomialValue) >>> 0) % this.baseValue;
      }
    }
    return ((crc ^ this.xorOutValue) >>> 0) % this.baseValue;
  }
}

export default Crc;
