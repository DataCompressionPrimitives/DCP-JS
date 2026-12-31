import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { UnsignedInteger } from "../primitives/unsigned_integer.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import { normalizeBytes, requireNonNegativeIntegerHint } from "./codec_support.js";
import type { BitStreamCodec } from "../bit/codec.js";

const DOT = 1;
const DASH = 2;
const WORD_SPACE = 3;
const END = 0;

const ENCODE_TABLE: { [key: string]: string } = buildEncodeTable();
const DECODE_TABLE: { [key: string]: string } = buildDecodeTable();

function buildEncodeTable(): { [key: string]: string } {
  const table: { [key: string]: string } = Object.create(null) as { [key: string]: string };
  const letters = [
    ".-", "-...", "-.-.", "-..", ".", "..-.", "--.", "....", "..", ".---", "-.-", ".-..",
    "--", "-.", "---", ".--.", "--.-", ".-.", "...", "-", "..-", "...-", ".--", "-..-",
    "-.--", "--.."
  ];
  for (let index = 0; index < letters.length; index++) {
    table[String.fromCharCode(65 + index)] = letters[index];
  }
  const digits = [
    "-----", ".----", "..---", "...--", "....-", ".....", "-....", "--...", "---..", "----."
  ];
  for (let index = 0; index < digits.length; index++) {
    table[String.fromCharCode(48 + index)] = digits[index];
  }
  table["."] = ".-.-.-";
  table[","] = "--..--";
  table["?"] = "..--..";
  table["'"] = ".----.";
  table["!"] = "-.-.--";
  table["/"] = "-..-.";
  table["("] = "-.--.";
  table[")"] = "-.--.-";
  table["&"] = ".-...";
  table[":"] = "---...";
  table[";"] = "-.-.-.";
  table["="] = "-...-";
  table["+"] = ".-.-.";
  table["-"] = "-....-";
  table["_"] = "..--.-";
  table["\""] = ".-..-.";
  table["$"] = "...-..-";
  table["@"] = ".--.-.";
  return table;
}

function buildDecodeTable(): { [key: string]: string } {
  const table: { [key: string]: string } = Object.create(null) as { [key: string]: string };
  const encodeTable = buildEncodeTable();
  for (const character in encodeTable) {
    if (Object.prototype.hasOwnProperty.call(encodeTable, character)) {
      table[encodeTable[character]] = character;
    }
  }
  return table;
}

function writeToken(bitOutputStream: BitOutputStream, token: number): void {
  new UnsignedInteger(token, 2).writeTo(bitOutputStream);
}

/**
 * Morse codec for uppercase ASCII text.
 *
 * Each Morse element is written as two bits: 1 = dot, 2 = dash, 3 = word space, 0 = end of
 * character. Decoding produces uppercase characters.
 *
 * Streaming hint: the number of ASCII characters for encodeTo and the number of decoded
 * characters for decodeFrom.
 */
export class MorseCodec implements BitStreamCodec<number | null> {
  /** Encodes a hinted number of ASCII characters as Morse tokens. */
  public encodeTo(output: BitOutputStream, input: BitInputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Morse");
    for (let index = 0; index < length; index++) {
      const characterCode = new UnsignedInteger(8).readFrom(input).value();
      const character = String.fromCharCode(characterCode);
      if (character === " ") {
        writeToken(output, WORD_SPACE);
        continue;
      }
      const morse = ENCODE_TABLE[character];
      if (morse === undefined) {
        throw new InvalidArgumentError("Unsupported Morse character: '" + character + "'");
      }
      for (let morseIter = 0; morseIter < morse.length; morseIter++) {
        writeToken(output, morse.charAt(morseIter) === "." ? DOT : DASH);
      }
      writeToken(output, END);
    }
  }

  /** Decodes hinted Morse characters back into ASCII bytes. */
  public decodeFrom(input: BitInputStream, output: BitOutputStream, hint: number | null): void {
    const length = requireNonNegativeIntegerHint(hint, "Morse");
    let currentMorse = "";
    let produced = 0;
    while (produced < length) {
      const token = new UnsignedInteger(2).readFrom(input).value();
      if (token === DOT) {
        currentMorse += ".";
      } else if (token === DASH) {
        currentMorse += "-";
      } else if (token === END) {
        if (currentMorse.length === 0) {
          throw new InvalidArgumentError("Empty Morse character code.");
        }
        const character = DECODE_TABLE[currentMorse];
        if (character === undefined) {
          throw new InvalidArgumentError("Unknown Morse code: " + currentMorse);
        }
        new UnsignedInteger(character.charCodeAt(0), 8).writeTo(output);
        currentMorse = "";
        produced++;
      } else if (token === WORD_SPACE) {
        if (currentMorse.length !== 0) {
          throw new InvalidArgumentError("Word space inside Morse character.");
        }
        new UnsignedInteger(32, 8).writeTo(output);
        produced++;
      } else {
        throw new InvalidArgumentError("Unknown Morse token: " + token);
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

  /** Decodes bytes of the hinted decoded character count. */
  public decode(data: Uint8Array | number[] | string, hint?: number | null): Uint8Array {
    const bytes = normalizeBytes(data, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    this.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint === undefined ? null : hint);
    return output.toBytes();
  }
}

export default MorseCodec;
