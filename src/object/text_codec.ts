import { InvalidArgumentError } from "../errors.js";
import { utf8Encode } from "../codec/huffman_codec.js";

/** Encodes a JavaScript string as UTF-8 bytes without TextEncoder. */
export function encodeUtf8(text: string): Uint8Array {
  if (text === null || text === undefined) {
    throw new InvalidArgumentError("Text must not be null.");
  }
  return utf8Encode(text);
}

/** Decodes UTF-8 bytes into a JavaScript string without TextDecoder. */
export function decodeUtf8(bytes: Uint8Array | ArrayLike<number>): string {
  if (bytes === null || bytes === undefined) {
    throw new InvalidArgumentError("Bytes must not be null.");
  }
  let result = "";
  let index = 0;
  const length = bytes.length;
  while (index < length) {
    const first = bytes[index] & 0xff;
    if (first < 0x80) {
      result += String.fromCharCode(first);
      index++;
      continue;
    }
    if (first >= 0xc2 && first <= 0xdf && index + 1 < length) {
      const second = bytes[index + 1] & 0xff;
      if ((second & 0xc0) === 0x80) {
        const codePoint = ((first & 0x1f) << 6) | (second & 0x3f);
        result += String.fromCharCode(codePoint);
        index += 2;
        continue;
      }
    } else if (first >= 0xe0 && first <= 0xef && index + 2 < length) {
      const second = bytes[index + 1] & 0xff;
      const third = bytes[index + 2] & 0xff;
      if ((second & 0xc0) === 0x80 && (third & 0xc0) === 0x80) {
        const codePoint = ((first & 0x0f) << 12) | ((second & 0x3f) << 6) | (third & 0x3f);
        if (codePoint >= 0x800 && !(codePoint >= 0xd800 && codePoint <= 0xdfff)) {
          result += String.fromCharCode(codePoint);
          index += 3;
          continue;
        }
      }
    } else if (first >= 0xf0 && first <= 0xf4 && index + 3 < length) {
      const second = bytes[index + 1] & 0xff;
      const third = bytes[index + 2] & 0xff;
      const fourth = bytes[index + 3] & 0xff;
      if ((second & 0xc0) === 0x80 && (third & 0xc0) === 0x80 && (fourth & 0xc0) === 0x80) {
        const codePoint =
          ((first & 0x07) << 18) |
          ((second & 0x3f) << 12) |
          ((third & 0x3f) << 6) |
          (fourth & 0x3f);
        if (codePoint >= 0x10000 && codePoint <= 0x10ffff) {
          const offset = codePoint - 0x10000;
          result += String.fromCharCode(0xd800 + (offset >> 10), 0xdc00 + (offset & 0x3ff));
          index += 4;
          continue;
        }
      }
    }
    result += "\ufffd";
    index++;
  }
  return result;
}
