import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { InvalidArgumentError } from "../errors.js";
import {
  readSigned,
  readUnsigned,
  writeSigned,
  writeUnsigned
} from "../bit/bit_stream_codec_support.js";

function isSafeIntegerValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) &&
    Math.floor(value) === value && Math.abs(value) <= 9007199254740991;
}

/** Delta encoding transform and bit-stream serializer for sequences of signed integers. */
export class DeltaCodec {
  private constructor() {}

  /** Computes first differences from zero for a sequence of signed values. */
  public static encode(values: ArrayLike<number> | null | undefined): number[] {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    const deltas: number[] = [];
    let previousValue = 0;
    for (let index = 0; index < values.length; index++) {
      const value = values[index];
      if (!isSafeIntegerValue(value)) {
        throw new InvalidArgumentError("Values must be safe integers. Value: " + value);
      }
      const delta = value - previousValue;
      if (!isSafeIntegerValue(delta)) {
        throw new InvalidArgumentError("Delta value out of range.");
      }
      deltas.push(delta);
      previousValue = value;
    }
    return deltas;
  }

  /** Reconstructs values from first differences. */
  public static decode(deltas: ArrayLike<number> | null | undefined): number[] {
    if (deltas === null || deltas === undefined) {
      throw new InvalidArgumentError("Deltas must not be null.");
    }
    const values: number[] = [];
    let currentValue = 0;
    for (let index = 0; index < deltas.length; index++) {
      const delta = deltas[index];
      if (!isSafeIntegerValue(delta)) {
        throw new InvalidArgumentError("Deltas must be safe integers. Value: " + delta);
      }
      const next = currentValue + delta;
      if (!isSafeIntegerValue(next)) {
        throw new InvalidArgumentError("Delta decoded value out of range.");
      }
      currentValue = next;
      values.push(currentValue);
    }
    return values;
  }

  /** Writes the value count and sign-magnitude deltas using the supplied width. */
  public static writeTo(output: BitOutputStream | null | undefined, values: ArrayLike<number> | null | undefined, deltaBits: number): void {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("BitOutputStream must not be null.");
    }
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    if (deltaBits < 1 || deltaBits > 64 || Math.floor(deltaBits) !== deltaBits) {
      throw new InvalidArgumentError("Delta width must be in range 1-64. Width: " + deltaBits);
    }
    const deltas = DeltaCodec.encode(values);
    writeUnsigned(output, values.length, 32);
    for (let index = 0; index < deltas.length; index++) {
      writeSigned(output, deltas[index], deltaBits);
    }
  }

  /** Reads the value count and sign-magnitude deltas and reconstructs values. */
  public static readFrom(input: BitInputStream | null | undefined, deltaBits: number): number[] {
    if (input === null || input === undefined) {
      throw new InvalidArgumentError("BitInputStream must not be null.");
    }
    if (deltaBits < 1 || deltaBits > 64 || Math.floor(deltaBits) !== deltaBits) {
      throw new InvalidArgumentError("Delta width must be in range 1-64. Width: " + deltaBits);
    }
    const count = readUnsigned(input, 32);
    if (count > 2147483647) {
      throw new InvalidArgumentError("Delta count out of range. Count: " + count);
    }
    const deltas: number[] = [];
    for (let index = 0; index < count; index++) {
      deltas.push(readSigned(input, deltaBits));
    }
    return DeltaCodec.decode(deltas);
  }
}

export default DeltaCodec;
