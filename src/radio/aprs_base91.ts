import { InvalidArgumentError } from "../errors.js";
import { LongBits, longBitsToNumber, longFromSafeInteger } from "../codec/int64.js";
import { isInteger } from "../util/numeric.js";

const BASE = 91;
const MINIMUM_CHAR = 33;
const MAXIMUM_CHAR = 123;
const TWO_TO_32 = 4294967296;
const LONG_MAX_VALUE: LongBits = { hi: 0x7fffffff, lo: 0xffffffff };

function copyBits(bits: LongBits): LongBits {
  return { hi: bits.hi >>> 0, lo: bits.lo >>> 0 };
}

function compareUnsigned(first: LongBits, second: LongBits): number {
  if (first.hi !== second.hi) return first.hi < second.hi ? -1 : 1;
  if (first.lo !== second.lo) return first.lo < second.lo ? -1 : 1;
  return 0;
}

function multiplySmall(bits: LongBits, factor: number): LongBits {
  const limbs = [
    bits.lo & 0xffff,
    (bits.lo >>> 16) & 0xffff,
    bits.hi & 0xffff,
    (bits.hi >>> 16) & 0xffff
  ];
  const result = [0, 0, 0, 0];
  let carry = 0;
  for (let index = 0; index < 4; index++) {
    const total = limbs[index] * factor + carry;
    result[index] = total % 65536;
    carry = Math.floor(total / 65536);
  }
  return {
    hi: (result[2] + result[3] * 65536) >>> 0,
    lo: (result[0] + result[1] * 65536) >>> 0
  };
}

function addSmall(bits: LongBits, addend: number): LongBits {
  const lowSum = bits.lo + addend;
  const low = lowSum % TWO_TO_32;
  const carry = lowSum >= TWO_TO_32 ? 1 : 0;
  return { hi: (bits.hi + carry) >>> 0, lo: low >>> 0 };
}

function subtractSmall(bits: LongBits, subtrahend: number): LongBits {
  let low = bits.lo - subtrahend;
  let high = bits.hi;
  if (low < 0) {
    low += TWO_TO_32;
    high -= 1;
  }
  return { hi: high >>> 0, lo: low >>> 0 };
}

function divideSmall(
  bits: LongBits,
  divisor: number
): { quotient: LongBits; remainder: number } {
  const limbs = [
    (bits.hi >>> 16) & 0xffff,
    bits.hi & 0xffff,
    (bits.lo >>> 16) & 0xffff,
    bits.lo & 0xffff
  ];
  const quotients = [0, 0, 0, 0];
  let remainder = 0;
  for (let index = 0; index < 4; index++) {
    const current = remainder * 65536 + limbs[index];
    const quotient = Math.floor(current / divisor);
    quotients[index] = quotient;
    remainder = current - quotient * divisor;
  }
  return {
    quotient: {
      hi: (quotients[0] * 65536 + quotients[1]) >>> 0,
      lo: (quotients[2] * 65536 + quotients[3]) >>> 0
    },
    remainder: remainder
  };
}

const MAXIMUM_DIVIDED_BY_BASE = divideSmall(LONG_MAX_VALUE, BASE).quotient;

function valueToBits(value: number | LongBits): LongBits {
  if (typeof value === "number") {
    if (value < 0) {
      throw new InvalidArgumentError("Base-91 value must be non-negative.");
    }
    if (!isInteger(value) || !isFinite(value) || Math.abs(value) > 9007199254740991) {
      throw new InvalidArgumentError("Base-91 value must be a safe integer. Value: " + value);
    }
    return longFromSafeInteger(value);
  }
  if (
    value === null ||
    value === undefined ||
    !isInteger(value.hi) ||
    !isInteger(value.lo)
  ) {
    throw new InvalidArgumentError("Base-91 value must be a number or LongBits.");
  }
  const bits = copyBits(value);
  if ((bits.hi & 0x80000000) !== 0) {
    throw new InvalidArgumentError("Base-91 value must be non-negative.");
  }
  return bits;
}

/**
 * APRS Base-91 telemetry/coordinate digit encoding using ASCII 33..123.
 */
export class AprsBase91 {
  private constructor() {}

  /**
   * Encodes a non-negative 64-bit value into the requested number of Base-91 characters.
   * Values beyond the safe-integer range may be supplied as {@link LongBits}.
   */
  public static encode(value: number | LongBits, digits: number): string {
    const valueBits = valueToBits(value);
    if (!isInteger(digits) || digits < 1 || digits > 10) {
      throw new InvalidArgumentError("Base-91 digits must be in range 1-10.");
    }
    let maximum: LongBits = { hi: 0, lo: 1 };
    for (let index = 0; index < digits; index++) {
      if (compareUnsigned(maximum, MAXIMUM_DIVIDED_BY_BASE) > 0) {
        throw new InvalidArgumentError("Base-91 digit count is too large.");
      }
      maximum = multiplySmall(maximum, BASE);
    }
    if (compareUnsigned(valueBits, maximum) >= 0) {
      throw new InvalidArgumentError("Value does not fit in requested Base-91 digits.");
    }
    const characters: string[] = [];
    for (let index = 0; index < digits; index++) characters.push("");
    let remaining = valueBits;
    for (let index = digits - 1; index >= 0; index--) {
      const divided = divideSmall(remaining, BASE);
      characters[index] = String.fromCharCode(MINIMUM_CHAR + divided.remainder);
      remaining = divided.quotient;
    }
    return characters.join("");
  }

  /** Decodes a Base-91 string into a JavaScript number. */
  public static decode(text: string | null | undefined): number {
    return longBitsToNumber(AprsBase91.decodeLongBits(text));
  }

  /** Decodes a Base-91 string into exact 64-bit words. */
  public static decodeLongBits(text: string | null | undefined): LongBits {
    if (text === null || text === undefined || text.length === 0) {
      throw new InvalidArgumentError("Base-91 text must not be null or empty.");
    }
    if (text.length > 10) {
      throw new InvalidArgumentError("Base-91 text is too long.");
    }
    let value: LongBits = { hi: 0, lo: 0 };
    for (let index = 0; index < text.length; index++) {
      const character = text.charCodeAt(index);
      if (character < MINIMUM_CHAR || character > MAXIMUM_CHAR) {
        throw new InvalidArgumentError("Invalid Base-91 character: " + character);
      }
      const digit = character - MINIMUM_CHAR;
      const threshold = divideSmall(subtractSmall(LONG_MAX_VALUE, digit), BASE).quotient;
      if (compareUnsigned(value, threshold) > 0) {
        throw new InvalidArgumentError("Base-91 value overflows long.");
      }
      value = addSmall(multiplySmall(value, BASE), digit);
    }
    return value;
  }
}

export default AprsBase91;
