import { InvalidArgumentError } from "../errors.js";

/** Converts a string to UTF-8 bytes without relying on TextEncoder. */
export function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let index = 0; index < text.length; index++) {
    let codePoint = text.charCodeAt(index);
    if (codePoint >= 0xd800 && codePoint <= 0xdbff && index + 1 < text.length) {
      const next = text.charCodeAt(index + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        codePoint = 0x10000 + ((codePoint - 0xd800) << 10) + (next - 0xdc00);
        index++;
      }
    }
    if (codePoint < 0x80) {
      bytes.push(codePoint);
    } else if (codePoint < 0x800) {
      bytes.push(0xc0 | (codePoint >> 6), 0x80 | (codePoint & 0x3f));
    } else if (codePoint < 0x10000) {
      bytes.push(0xe0 | (codePoint >> 12), 0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    } else {
      bytes.push(0xf0 | (codePoint >> 18), 0x80 | ((codePoint >> 12) & 0x3f),
        0x80 | ((codePoint >> 6) & 0x3f), 0x80 | (codePoint & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

/** Normalizes a string, number array or Uint8Array into a Uint8Array. */
export function normalizeBytes(data: Uint8Array | number[] | string, name: string): Uint8Array {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError(name + " must not be null.");
  }
  if (typeof data === "string") return utf8Encode(data);
  if (data instanceof Uint8Array) return data;
  if (Array.isArray(data)) {
    const bytes = new Uint8Array(data.length);
    for (let index = 0; index < data.length; index++) {
      bytes[index] = data[index] & 0xff;
    }
    return bytes;
  }
  throw new InvalidArgumentError(name + " must be a Uint8Array, number array or string.");
}

/** Creates an independent Uint8Array copy of the supplied bytes. */
export function copyBytes(data: ArrayLike<number>): Uint8Array {
  const result = new Uint8Array(data.length);
  for (let index = 0; index < data.length; index++) {
    result[index] = data[index] & 0xff;
  }
  return result;
}

/** Concatenates two byte arrays into a new Uint8Array. */
export function concatBytes(first: Uint8Array, second: Uint8Array): Uint8Array {
  const result = new Uint8Array(first.length + second.length);
  result.set(first, 0);
  result.set(second, first.length);
  return result;
}

/** Returns true when two byte arrays contain the same bytes. */
export function bytesEqual(first: ArrayLike<number>, second: ArrayLike<number>): boolean {
  if (first.length !== second.length) return false;
  for (let index = 0; index < first.length; index++) {
    if ((first[index] & 0xff) !== (second[index] & 0xff)) return false;
  }
  return true;
}

/** Encodes bytes as standard Base64 with padding. */
export function base64Encode(bytes: ArrayLike<number>): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let output = "";
  let index = 0;
  while (index + 2 < bytes.length) {
    const value = ((bytes[index] & 0xff) << 16) | ((bytes[index + 1] & 0xff) << 8) | (bytes[index + 2] & 0xff);
    output += alphabet.charAt((value >>> 18) & 63);
    output += alphabet.charAt((value >>> 12) & 63);
    output += alphabet.charAt((value >>> 6) & 63);
    output += alphabet.charAt(value & 63);
    index += 3;
  }
  const remaining = bytes.length - index;
  if (remaining === 1) {
    const value = (bytes[index] & 0xff) << 16;
    output += alphabet.charAt((value >>> 18) & 63);
    output += alphabet.charAt((value >>> 12) & 63);
    output += "==";
  } else if (remaining === 2) {
    const value = ((bytes[index] & 0xff) << 16) | ((bytes[index + 1] & 0xff) << 8);
    output += alphabet.charAt((value >>> 18) & 63);
    output += alphabet.charAt((value >>> 12) & 63);
    output += alphabet.charAt((value >>> 6) & 63);
    output += "=";
  }
  return output;
}

/** Decodes standard Base64 text, returning null when the text is malformed. */
export function base64Decode(text: string): Uint8Array | null {
  if (text === null || text === undefined) return null;
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let cleaned = text;
  let padding = 0;
  while (cleaned.length > 0 && cleaned.charAt(cleaned.length - 1) === "=") {
    padding++;
    cleaned = cleaned.substring(0, cleaned.length - 1);
  }
  if (padding > 2) return null;
  if (cleaned.length % 4 === 1) return null;
  if (padding > 0 && (cleaned.length + padding) % 4 !== 0) return null;
  const output: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (let index = 0; index < cleaned.length; index++) {
    const value = alphabet.indexOf(cleaned.charAt(index));
    if (value < 0) return null;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      output.push((buffer >>> bits) & 0xff);
    }
  }
  if (bits > 0 && (buffer & ((1 << bits) - 1)) !== 0) return null;
  return new Uint8Array(output);
}

/** Validates a non-negative integer length hint with the codec name in the message. */
export function requireNonNegativeIntegerHint(hint: number | null | undefined, codecName: string): number {
  if (hint === null || hint === undefined || hint < 0) {
    throw new InvalidArgumentError(codecName + " length hint must be non-negative.");
  }
  if (Math.floor(hint) !== hint) {
    throw new InvalidArgumentError(codecName + " length hint must be an integer.");
  }
  if (hint > 9007199254740991) {
    throw new InvalidArgumentError(codecName + " length hint exceeds safe integer range. Value: " + hint);
  }
  return hint;
}

/** Computes the 32-bit wrapping product, matching Java int multiplication. */
export function imul32(first: number, second: number): number {
  const aLow = first & 0xffff;
  const aHigh = first >>> 16;
  const bLow = second & 0xffff;
  const bHigh = second >>> 16;
  const low = aLow * bLow;
  return (((aHigh * bLow + aLow * bHigh + (low >>> 16)) & 0xffff) << 16) | (low & 0xffff);
}

/** Returns the index of the lowest set bit of a nonzero unsigned 32-bit value. */
export function trailingZeroCount32(value: number): number {
  let current = value >>> 0;
  let count = 0;
  while ((current & 1) === 0) {
    current = current >>> 1;
    count++;
  }
  return count;
}

/** Computes the minimum number of bits needed to hold a non-negative safe integer. */
export function bitLengthOfNonNegative(value: number): number {
  let bits = 0;
  let current = value;
  while (current > 0) {
    bits++;
    current = Math.floor(current / 2);
  }
  return bits;
}
