import { InvalidArgumentError } from "../errors.js";

/** Bit-width and digit-count helpers shared by integer and entropy primitives. */
export class EntropyUtil {
  public static findSizeOfDigitsToHold(givenValue: number, base: number): number {
    if (base <= 1) throw new InvalidArgumentError("Base must be greater than 1.");
    if (givenValue === 0) return 1;
    let digits = 0;
    let value = givenValue;
    while (value > 0) {
      value = Math.floor(value / base);
      digits++;
    }
    return digits;
  }

  public static findSizeOfBitsToHoldWithComplement(givenValue: number): number {
    let bitCount = 0;
    let bitShiftValue = givenValue;
    while (bitShiftValue !== 0) {
      bitShiftValue = Math.floor(bitShiftValue / 2);
      bitCount++;
    }
    return bitCount;
  }

  public static findSizeOfBitsToHold(givenValue: number): number {
    const isNegative = givenValue < 0;
    return EntropyUtil.findSizeOfBitsToHoldWithComplement(isNegative ? -givenValue : givenValue) + (isNegative ? 1 : 0);
  }

  public static findMaximumValueRepresentible(sizeInBits: number): number {
    const minSizeInBits = 0;
    const maxSizeInBits = 53;
    if (sizeInBits < minSizeInBits) {
      throw new InvalidArgumentError("Size lesser than Minimum. Size: " + sizeInBits + " Minimum: " + minSizeInBits);
    }
    if (sizeInBits > maxSizeInBits) {
      throw new InvalidArgumentError("Size greater than Maximum. Size: " + sizeInBits + " Maximum: " + maxSizeInBits);
    }
    return Math.pow(2, sizeInBits) - 1;
  }

  public static findMaximumValueRepresentibleBig(sizeInBits: number): string {
    if (sizeInBits < 0) {
      throw new InvalidArgumentError("Size lesser than Minimum. Size: " + sizeInBits + " Minimum: 0");
    }
    if (sizeInBits === 0) return "0";
    return (Math.pow(2, sizeInBits) - 1).toFixed(0);
  }
}

export default EntropyUtil;
