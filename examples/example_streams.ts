import {
  Base128Varint,
  ByteArrayBitInputStream,
  ByteArrayBitOutputStream,
  InvalidArgumentError,
  InvalidStateError
} from "dcp-js";
import type { BitStreamCodec } from "dcp-js";
import { ByteData, isByteData, toBytes, validateInt32 } from "./support.js";

export interface VarintReadResult {
  value: number;
  nextPosition: number;
}

/** Small shared in-memory adapter used by examples; format-specific examples stay byte oriented. */
export class ExampleStreams {
  private static readonly MAXIMUM_INT_VARINT_BYTES = 5;
  private static readonly INT_MINIMUM = -2147483648;
  private static readonly INT_MAXIMUM = 2147483647;

  private constructor() {}

  /** Encodes input with a length-hinted codec, defaulting the hint to its length. */
  public static encode(
    codec: BitStreamCodec<number | null> | null | undefined,
    input: ByteData
  ): Uint8Array;
  /** Encodes input with an arbitrary codec hint into an in-memory stream. */
  public static encode<H>(
    codec: BitStreamCodec<H> | null | undefined,
    hint: H,
    input: ByteData
  ): Uint8Array;
  public static encode<H>(
    codec: BitStreamCodec<H> | null | undefined,
    hintOrInput: H | ByteData,
    maybeInput?: ByteData
  ): Uint8Array {
    if (codec === null || codec === undefined) {
      throw new InvalidArgumentError("Codec must not be null.");
    }
    if (arguments.length <= 2) {
      const input = toBytes(hintOrInput as ByteData, "Input");
      return ExampleStreams.encodeInternal(codec, input.length as unknown as H, input);
    }
    const input = toBytes(maybeInput, "Input");
    return ExampleStreams.encodeInternal(codec, hintOrInput as H, input);
  }

  private static encodeInternal<H>(
    codec: BitStreamCodec<H>,
    hint: H,
    input: Uint8Array
  ): Uint8Array {
    const output = new ByteArrayBitOutputStream();
    codec.encodeTo(output, new ByteArrayBitInputStream(input), hint);
    return output.toByteArray();
  }

  /** Decodes encoded with a length-hinted codec. */
  public static decode(
    codec: BitStreamCodec<number | null> | null | undefined,
    encoded: ByteData,
    length: number
  ): Uint8Array;
  /** Decodes encoded using an arbitrary codec hint into an in-memory stream. */
  public static decode<H>(
    codec: BitStreamCodec<H> | null | undefined,
    hint: H,
    encoded: ByteData
  ): Uint8Array;
  public static decode<H>(
    codec: BitStreamCodec<H> | null | undefined,
    hintOrEncoded: H | ByteData,
    encodedOrLength: ByteData | number
  ): Uint8Array {
    if (codec === null || codec === undefined) {
      throw new InvalidArgumentError("Codec must not be null.");
    }
    let hint: H;
    let encodedData: ByteData;
    if (typeof encodedOrLength === "number" && isByteData(hintOrEncoded)) {
      encodedData = hintOrEncoded as ByteData;
      hint = encodedOrLength as unknown as H;
    } else if (isByteData(encodedOrLength)) {
      hint = hintOrEncoded as H;
      encodedData = encodedOrLength;
    } else if (typeof encodedOrLength === "number") {
      encodedData = hintOrEncoded as ByteData;
      hint = encodedOrLength as unknown as H;
    } else {
      hint = hintOrEncoded as H;
      encodedData = encodedOrLength as unknown as ByteData;
    }
    const bytes = toBytes(encodedData, "Encoded data");
    const output = new ByteArrayBitOutputStream();
    codec.decodeFrom(new ByteArrayBitInputStream(bytes), output, hint);
    return output.toByteArray();
  }

  /** Encodes signed 32-bit integers as a contiguous Base-128 varint stream. */
  public static toVarints(values: ArrayLike<number> | null | undefined): Uint8Array {
    if (values === null || values === undefined) {
      throw new InvalidArgumentError("Values must not be null.");
    }
    const output = new ByteArrayBitOutputStream();
    for (let index = 0; index < values.length; index++) {
      Base128Varint.writeSigned(output, validateInt32(values[index]));
    }
    return output.toByteArray();
  }

  /** Decodes exactly count signed 32-bit varints from data. */
  public static fromVarints(
    data: ByteData | null | undefined,
    count: number
  ): number[] {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    if (
      typeof count !== "number" ||
      !isFinite(count) ||
      Math.floor(count) !== count ||
      count < 0
    ) {
      throw new InvalidArgumentError("Count must be non-negative.");
    }
    const bytes = toBytes(data, "Data");
    const input = new ByteArrayBitInputStream(bytes);
    const result: number[] = [];
    for (let index = 0; index < count; index++) {
      result.push(ExampleStreams.readIntVarint(input));
    }
    return result;
  }

  /** Appends one signed 32-bit varint to output, returning the extended bytes. */
  public static writeVarint(
    output: ByteData | null | undefined,
    value: number
  ): Uint8Array | number[] {
    if (output === null || output === undefined) {
      throw new InvalidArgumentError("Output must not be null.");
    }
    const encodedOutput = new ByteArrayBitOutputStream();
    Base128Varint.writeSigned(encodedOutput, validateInt32(value));
    const encoded = encodedOutput.toByteArray();
    if (Array.isArray(output)) {
      const target = output as number[];
      for (let index = 0; index < encoded.length; index++) {
        target.push(encoded[index]);
      }
      return target;
    }
    const target = toBytes(output, "Output");
    const combined = new Uint8Array(target.length + encoded.length);
    combined.set(target, 0);
    combined.set(encoded, target.length);
    return combined;
  }

  /** Reads one signed 32-bit varint at position, mutating an array/object position holder. */
  public static readVarint(
    data: ByteData | null | undefined,
    position: number[] | { position: number } | { 0: number }
  ): number;
  /** Reads one signed 32-bit varint at a numeric position and returns value and next position. */
  public static readVarint(
    data: ByteData | null | undefined,
    position: number
  ): VarintReadResult;
  public static readVarint(
    data: ByteData | null | undefined,
    position: number | number[] | { position: number } | { 0: number }
  ): number | VarintReadResult {
    if (data === null || data === undefined) {
      throw new InvalidArgumentError("Data must not be null.");
    }
    if (position === null || position === undefined) {
      throw new InvalidArgumentError("Data and position must not be null.");
    }
    const bytes = toBytes(data, "Data");
    if (typeof position === "number") {
      return ExampleStreams.readVarintAt(bytes, position);
    }
    let start: number;
    const isArrayHolder = Array.isArray(position);
    if (isArrayHolder) {
      if ((position as number[]).length === 0) {
        throw new InvalidArgumentError("Data and position must not be null.");
      }
      start = (position as number[])[0];
    } else {
      const holder = position as { position?: number; 0?: number };
      if (typeof holder.position === "number") {
        start = holder.position;
      } else if (typeof holder[0] === "number") {
        start = holder[0] as number;
      } else {
        throw new InvalidArgumentError("Data and position must not be null.");
      }
    }
    if (typeof start !== "number" || !isFinite(start) || Math.floor(start) !== start) {
      throw new InvalidArgumentError("Data and position must not be null.");
    }
    const result = ExampleStreams.readVarintAt(bytes, start);
    if (isArrayHolder) {
      (position as number[])[0] = result.nextPosition;
    } else {
      const holder = position as { position?: number; 0?: number };
      if (typeof holder.position === "number") {
        holder.position = result.nextPosition;
      } else {
        holder[0] = result.nextPosition;
      }
    }
    return result.value;
  }

  private static readVarintAt(bytes: Uint8Array, position: number): VarintReadResult {
    if (position < 0 || position >= bytes.length) {
      throw new InvalidArgumentError("Truncated varint stream.");
    }
    const input = new ByteArrayBitInputStream(bytes, position, bytes.length - position);
    const value = ExampleStreams.readIntVarint(input);
    return {
      value: value,
      nextPosition: position + input.metrics().getBytesRead()
    };
  }

  private static readIntVarint(input: ByteArrayBitInputStream): number {
    const beforeBytes = input.metrics().getBytesRead();
    let decoded: number;
    try {
      decoded = Base128Varint.readSigned(input);
    } catch (error) {
      if (error instanceof InvalidArgumentError || error instanceof InvalidStateError) {
        throw new InvalidArgumentError("Truncated varint stream.");
      }
      throw error;
    }
    const consumed = input.metrics().getBytesRead() - beforeBytes;
    if (consumed > ExampleStreams.MAXIMUM_INT_VARINT_BYTES) {
      throw new InvalidArgumentError("Varint too long.");
    }
    if (decoded < ExampleStreams.INT_MINIMUM || decoded > ExampleStreams.INT_MAXIMUM) {
      throw new InvalidArgumentError("Varint value is out of int range.");
    }
    return decoded;
  }
}

export default ExampleStreams;
