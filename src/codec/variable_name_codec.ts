import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { checkedIntLength, readBytes } from "../bit/bit_stream_codec_support.js";
import { InvalidArgumentError } from "../errors.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const RECORD_LITERAL = 0;
const RECORD_NAME_DEFINITION = 1;
const RECORD_NAME_REFERENCE = 2;

function isNameCharacter(value: number): boolean {
  const character = value & 0xff;
  return (character >= 97 && character <= 122)
    || (character >= 65 && character <= 90)
    || (character >= 48 && character <= 57)
    || character === 95;
}

function nameBytesToString(input: Uint8Array, start: number, end: number): string {
  let result = "";
  for (let index = start; index < end; index++) {
    result += String.fromCharCode(input[index] & 0xff);
  }
  return result;
}

function encodeRecords(bitOutputStream: BitOutputStream, input: Uint8Array): void {
  const names: { [key: string]: number } = Object.create(null) as { [key: string]: number };
  let nameCount = 0;
  let position = 0;
  while (position < input.length) {
    if (isNameCharacter(input[position])) {
      let end = position + 1;
      while (end < input.length && isNameCharacter(input[end])) {
        end++;
      }
      const name = nameBytesToString(input, position, end);
      const existing = names[name];
      if (existing !== undefined) {
        new UnsignedInteger(RECORD_NAME_REFERENCE, 8).writeTo(bitOutputStream);
        new UnsignedInteger(existing, 16).writeTo(bitOutputStream);
      } else {
        const code = nameCount;
        if (code > 0xffff) {
          throw new InvalidArgumentError("Too many variable names to encode.");
        }
        names[name] = code;
        nameCount++;
        const nameLength = end - position;
        if (nameLength > 0xffff) {
          throw new InvalidArgumentError("Variable name too long.");
        }
        new UnsignedInteger(RECORD_NAME_DEFINITION, 8).writeTo(bitOutputStream);
        new UnsignedInteger(nameLength, 16).writeTo(bitOutputStream);
        bitOutputStream.writeBytes(input, position, nameLength);
      }
      position = end;
    } else {
      new UnsignedInteger(RECORD_LITERAL, 8).writeTo(bitOutputStream);
      new UnsignedInteger(input[position] & 0xff, 8).writeTo(bitOutputStream);
      position++;
    }
  }
}

/**
 * Variable-name coded string codec.
 *
 * Alphanumeric identifiers are interned in a local name table. A first occurrence writes a
 * definition record; later occurrences write a name reference. Non-identifier bytes are written
 * as literal records. Streaming hints give the input and decoded byte lengths.
 */
export class VariableNameCodec implements BitStreamCodec<number | null> {
  /** Reports that this codec buffers its input while encoding. */
  public isBufferingCodec(): boolean {
    return true;
  }

  /** Encodes the hinted number of bytes using literal and interned name records. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = checkedIntLength(hint, "Variable-name");
    encodeRecords(output, readBytes(input, length));
  }

  /** Decodes literal, name-definition and name-reference records. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Variable-name");
    const names: Uint8Array[] = [];
    let produced = 0;
    while (produced < length) {
      const record = new UnsignedInteger(8).readFrom(input).value();
      if (record === RECORD_LITERAL) {
        const literal = new UnsignedInteger(8).readFrom(input).value();
        output.writeByte(literal);
        produced++;
      } else if (record === RECORD_NAME_DEFINITION) {
        const nameLength = new UnsignedInteger(16).readFrom(input).value();
        if (produced + nameLength > length) {
          throw new InvalidArgumentError("Name definition exceeds hinted output length.");
        }
        const name = readBytes(input, nameLength);
        names.push(name);
        output.writeBytes(name, 0, name.length);
        produced += nameLength;
      } else if (record === RECORD_NAME_REFERENCE) {
        const index = new UnsignedInteger(16).readFrom(input).value();
        if (index >= names.length) {
          throw new InvalidArgumentError("Name reference out of range: " + index);
        }
        const name = names[index];
        if (produced + name.length > length) {
          throw new InvalidArgumentError("Name reference exceeds hinted output length.");
        }
        output.writeBytes(name, 0, name.length);
        produced += name.length;
      } else {
        throw new InvalidArgumentError("Unknown record type: " + record);
      }
    }
  }

  /** Encodes bytes, defaulting the length hint to the input length. */
  public encode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    const resolvedHint = hint === undefined || hint === null ? bytes.length : hint;
    const output = new ByteArrayBitOutputStream();
    this.encodeTo(output, new ByteArrayBitInputStream(bytes), resolvedHint);
    return output.toBytes();
  }

  /** Decodes bytes of the hinted original length. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint === undefined ? null : hint);
    return output.toBytes();
  }
}

export default VariableNameCodec;
