import {
  BITS_IN_A_BYTE,
  BITS_IN_AN_INT,
  BITS_IN_A_LONG,
  INTEGER_MAX_VALUE
} from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { readBytes, writeBytes, readUnsigned, writeUnsigned } from "../bit/bit_stream_codec_support.js";
import { Boolean as DCPBoolean } from "../primitives/boolean.js";
import { Integer } from "../primitives/integer.js";
import { BigInteger } from "../primitives/big_integer.js";
import { Decimal } from "../primitives/decimal.js";
import { isInteger } from "../util/numeric.js";
import { encodeUtf8, decodeUtf8 } from "./text_codec.js";

const TAG_NULL = 0;
const TAG_BOOLEAN = 1;
const TAG_INTEGER = 2;
const TAG_LONG = 3;
const TAG_DOUBLE = 4;
const TAG_STRING = 5;
const TAG_BYTES = 6;
const LONG_VALUE_BITS = BITS_IN_A_LONG + 1;

function compareUnsignedDecimal(text: string, limit: string): number {
  if (text.length !== limit.length) return text.length < limit.length ? -1 : 1;
  if (text === limit) return 0;
  return text < limit ? -1 : 1;
}

function fitsSigned64(text: string): boolean {
  const negative = text.charAt(0) === "-";
  const magnitude = negative ? text.slice(1) : text;
  const limit = negative ? "9223372036854775808" : "9223372036854775807";
  return compareUnsignedDecimal(magnitude, limit) <= 0;
}

function isPlainArray(value: unknown): value is number[] {
  return Object.prototype.toString.call(value) === "[object Array]";
}

function toByteArray(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value;
  if (isPlainArray(value)) {
    const bytes = new Uint8Array(value.length);
    for (let index = 0; index < value.length; index++) {
      bytes[index] = value[index] & 0xff;
    }
    return bytes;
  }
  return null;
}

/** Self-describing SerDe for common simple object types using bit-stream primitives. */
export class ObjectSerDe {
  private constructor() {}

  /** Builds a signed 64-bit BigInteger suitable for ObjectSerDe long encoding. */
  public static longValue(value: number | string): BigInteger {
    return new BigInteger(value, LONG_VALUE_BITS);
  }

  /** Writes a tagged value to the output stream. */
  public static writeTo(bitOutputStream: BitOutputStream, value: unknown): void {
    if (bitOutputStream === null || bitOutputStream === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    try {
      ObjectSerDe.encodeValue(bitOutputStream, value);
    } catch (error) {
      if (error instanceof InvalidArgumentError) throw error;
      throw new InvalidArgumentError("Unable to encode object.");
    }
  }

  /** Reads a tagged value from the input stream. */
  public static readFrom(bitInputStream: BitInputStream): unknown {
    if (bitInputStream === null || bitInputStream === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    try {
      return ObjectSerDe.decodeValue(bitInputStream);
    } catch (error) {
      if (error instanceof InvalidArgumentError) throw error;
      throw new InvalidArgumentError("Encoded object truncated.");
    }
  }

  private static encodeValue(bitOutputStream: BitOutputStream, value: unknown): void {
    if (value === null) {
      writeUnsigned(bitOutputStream, TAG_NULL, BITS_IN_A_BYTE);
      return;
    }
    if (typeof value === "boolean") {
      writeUnsigned(bitOutputStream, TAG_BOOLEAN, BITS_IN_A_BYTE);
      new DCPBoolean(value).writeTo(bitOutputStream);
      return;
    }
    if (typeof value === "number") {
      if (isInteger(value) && value >= -2147483648 && value <= 2147483647) {
        writeUnsigned(bitOutputStream, TAG_INTEGER, BITS_IN_A_BYTE);
        new Integer(value, BITS_IN_AN_INT + 1).writeTo(bitOutputStream);
        return;
      }
      if (isInteger(value)) {
        writeUnsigned(bitOutputStream, TAG_LONG, BITS_IN_A_BYTE);
        const text = String(value);
        if (text.indexOf("e") >= 0 || text.indexOf("E") >= 0) {
          throw new InvalidArgumentError("Long value is out of range: " + text);
        }
        if (!fitsSigned64(text)) {
          throw new InvalidArgumentError("Long value is out of range: " + text);
        }
        new BigInteger(text, LONG_VALUE_BITS).writeTo(bitOutputStream);
        return;
      }
      writeUnsigned(bitOutputStream, TAG_DOUBLE, BITS_IN_A_BYTE);
      new Decimal(value).writeTo(bitOutputStream);
      return;
    }
    if (value instanceof BigInteger) {
      writeUnsigned(bitOutputStream, TAG_LONG, BITS_IN_A_BYTE);
      const text = value.value();
      if (!fitsSigned64(text)) {
        throw new InvalidArgumentError("Long value is out of range: " + text);
      }
      new BigInteger(text, LONG_VALUE_BITS).writeTo(bitOutputStream);
      return;
    }
    if (typeof value === "string") {
      writeUnsigned(bitOutputStream, TAG_STRING, BITS_IN_A_BYTE);
      const bytes = encodeUtf8(value);
      writeUnsigned(bitOutputStream, bytes.length, BITS_IN_AN_INT);
      writeBytes(bitOutputStream, bytes);
      return;
    }
    const bytes = toByteArray(value);
    if (bytes !== null) {
      writeUnsigned(bitOutputStream, TAG_BYTES, BITS_IN_A_BYTE);
      writeUnsigned(bitOutputStream, bytes.length, BITS_IN_AN_INT);
      writeBytes(bitOutputStream, bytes);
      return;
    }
    let typeName: string = typeof value;
    if (value !== null && value !== undefined) {
      typeName = Object.prototype.toString.call(value);
    }
    throw new InvalidArgumentError("Unsupported object type: " + typeName);
  }

  private static decodeValue(bitInputStream: BitInputStream): unknown {
    const tag = readUnsigned(bitInputStream, BITS_IN_A_BYTE);
    if (tag === TAG_NULL) {
      return null;
    }
    if (tag === TAG_BOOLEAN) {
      return new DCPBoolean().readFrom(bitInputStream).value();
    }
    if (tag === TAG_INTEGER) {
      return new Integer(BITS_IN_AN_INT + 1).readFrom(bitInputStream).value();
    }
    if (tag === TAG_LONG) {
      const value = new BigInteger(LONG_VALUE_BITS).readFrom(bitInputStream);
      if (!fitsSigned64(value.value())) {
        throw new InvalidArgumentError("Long value out of range: " + value.value());
      }
      return value;
    }
    if (tag === TAG_DOUBLE) {
      return new Decimal().readFrom(bitInputStream).doubleValue();
    }
    if (tag === TAG_STRING || tag === TAG_BYTES) {
      const lengthLong = readUnsigned(bitInputStream, BITS_IN_AN_INT);
      if (lengthLong < 0 || lengthLong > INTEGER_MAX_VALUE) {
        throw new InvalidArgumentError("Length out of range: " + lengthLong);
      }
      const bytes = readBytes(bitInputStream, lengthLong);
      if (tag === TAG_STRING) {
        return decodeUtf8(bytes);
      }
      return bytes;
    }
    throw new InvalidArgumentError("Unknown object tag: " + tag);
  }
}

export default ObjectSerDe;

