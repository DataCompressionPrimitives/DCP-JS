import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import { ByteArrayBitInputStream } from "../io/impl/byte_array_bit_input_stream.js";
import { ByteArrayBitOutputStream } from "../io/impl/byte_array_bit_output_stream.js";
import { InvalidArgumentError, IndexOutOfBoundsError, InvalidStateError } from "../errors.js";
import { normalizeBytes } from "../codec/codec_support.js";
import { INTEGER_MAX_VALUE } from "../constants.js";
import type { BitStreamCodec } from "./codec.js";

const MAGIC: number[] = [68, 67, 75, 49];
const VERSION = 1;
const MAGIC_BYTES = MAGIC.length;
const VERSION_BYTES = 1;
const BYTES_IN_AN_INT = 4;
const BYTES_IN_A_LONG = 8;
const HEADER_BYTES = MAGIC_BYTES + VERSION_BYTES + BYTES_IN_AN_INT + BYTES_IN_AN_INT + BYTES_IN_A_LONG;
const OFFSET_BYTES = BYTES_IN_A_LONG;
const MAX_SAFE = 9007199254740991;
const TWO_POW_32 = 4294967296;

/** Handle returned by a synchronous chunk task executor. */
export interface ChunkTaskHandle<T> {
  /** Returns the task result. */
  get(): T;
  /** Optionally cancels an outstanding task. */
  cancel?(mayInterrupt?: boolean): void;
}

/** Synchronous executor abstraction for independent chunk tasks. */
export interface ChunkTaskExecutor {
  /** Runs or schedules a task and returns its result or a gettable handle. */
  submit<T>(task: () => T): T | ChunkTaskHandle<T>;
}

/** Callback-style synchronous executor accepting a task function. */
export type ChunkTaskFunction = (task: () => unknown) => unknown;

/** Optional executor accepted by SeekableChunkCodec encode/decode overloads. */
export type SeekableChunkExecutor = ChunkTaskExecutor | ChunkTaskFunction | null | undefined;

interface SubmittedTask {
  raw: unknown;
}

interface Layout {
  chunkSize: number;
  chunkCount: number;
  totalLength: number;
  payloadStart: number;
  offsets: number[];
}

function cancelTasks(handles: SubmittedTask[]): void {
  for (let index = 0; index < handles.length; index++) {
    const raw = handles[index].raw;
    if (raw !== null && raw !== undefined
        && typeof (raw as { cancel?: unknown }).cancel === "function") {
      try {
        (raw as { cancel: (mayInterrupt?: boolean) => void }).cancel(true);
      } catch (_error) {
        // Cancellation failures must not mask the original task error.
      }
    }
  }
}

function resolveTaskResult(raw: unknown): unknown {
  if (raw === null || raw === undefined) return raw;
  if (typeof (raw as { then?: unknown }).then === "function") {
    throw new InvalidArgumentError("Asynchronous chunk executors are not supported.");
  }
  if (typeof (raw as { get?: unknown }).get === "function") {
    return (raw as { get: () => unknown }).get();
  }
  if (typeof raw === "function") {
    return (raw as () => unknown)();
  }
  return raw;
}

function isSafeLongValue(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value
    && Math.abs(value) <= MAX_SAFE;
}

function longFromWords(hi: number, lo: number): number {
  const signedHi = hi >= 2147483648 ? hi - TWO_POW_32 : hi;
  const value = signedHi * TWO_POW_32 + lo;
  if (!isSafeLongValue(value)) {
    throw new InvalidArgumentError("Seekable chunk long value out of range.");
  }
  return value;
}

function readInt(source: Uint8Array, offset: number): number {
  let value = 0;
  for (let index = 0; index < BYTES_IN_AN_INT; index++) {
    value = (value << 8) | (source[offset + index] & 0xff);
  }
  return value | 0;
}

function readLong(source: Uint8Array, offset: number): number {
  let hi = 0;
  for (let index = 0; index < 4; index++) {
    hi = hi * 256 + (source[offset + index] & 0xff);
  }
  let lo = 0;
  for (let index = 0; index < 4; index++) {
    lo = lo * 256 + (source[offset + 4 + index] & 0xff);
  }
  return longFromWords(hi, lo);
}

function writeInt(destination: Uint8Array, offset: number, value: number): void {
  for (let index = 0; index < BYTES_IN_AN_INT; index++) {
    destination[offset + index] = (value >>> (8 * (BYTES_IN_AN_INT - 1 - index))) & 0xff;
  }
}

function writeLong(destination: Uint8Array, offset: number, value: number): void {
  if (!isSafeLongValue(value) || value < 0) {
    throw new InvalidArgumentError("Seekable chunk long value out of range.");
  }
  const high = Math.floor(value / TWO_POW_32);
  const low = value % TWO_POW_32;
  for (let index = 0; index < 4; index++) {
    destination[offset + index] = (high >>> (8 * (3 - index))) & 0xff;
  }
  for (let index = 0; index < 4; index++) {
    destination[offset + 4 + index] = (low >>> (8 * (3 - index))) & 0xff;
  }
}

function readIntFromStream(input: BitInputStream): number {
  let value = 0;
  for (let index = 0; index < BYTES_IN_AN_INT; index++) {
    value = (value << 8) | (input.readByte() & 0xff);
  }
  return value | 0;
}

function readLongFromStream(input: BitInputStream): number {
  let hi = 0;
  for (let index = 0; index < 4; index++) {
    hi = hi * 256 + (input.readByte() & 0xff);
  }
  let lo = 0;
  for (let index = 0; index < 4; index++) {
    lo = lo * 256 + (input.readByte() & 0xff);
  }
  return longFromWords(hi, lo);
}

function validateHeader(chunkSize: number, chunkCount: number, totalLength: number): void {
  if (chunkSize <= 0) {
    throw new InvalidArgumentError("Chunk size must be positive: " + chunkSize);
  }
  if (chunkCount < 0) {
    throw new InvalidArgumentError("Chunk count must be non-negative: " + chunkCount);
  }
  if (totalLength < 0) {
    throw new InvalidArgumentError("Total length must be non-negative: " + totalLength);
  }
}

function validateOffsets(offsets: number[]): void {
  if (offsets.length === 0 || offsets[0] !== 0) {
    throw new InvalidArgumentError("Seekable chunk offset table must start at zero.");
  }
  for (let index = 1; index < offsets.length; index++) {
    if (offsets[index] < offsets[index - 1]) {
      throw new InvalidArgumentError("Seekable chunk offsets must be non-decreasing.");
    }
    const length = offsets[index] - offsets[index - 1];
    if (length > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Seekable chunk encoded length out of range.");
    }
  }
}

function validateMagic(magic: Uint8Array): void {
  for (let index = 0; index < MAGIC_BYTES; index++) {
    if (magic[index] !== MAGIC[index]) {
      throw new InvalidArgumentError("Invalid seekable chunk container magic.");
    }
  }
}

function chunkCountFor(totalLength: number, chunkSize: number): number {
  if (totalLength === 0) return 0;
  const remainder = totalLength % chunkSize;
  const count = (totalLength - remainder) / chunkSize + (remainder === 0 ? 0 : 1);
  if (count > INTEGER_MAX_VALUE) {
    throw new InvalidArgumentError("Seekable chunk count exceeds array limit: " + count);
  }
  return count;
}

function rawChunkLength(
    totalLength: number, chunkSize: number, chunkCount: number, index: number): number {
  if (index < chunkCount - 1) return chunkSize;
  return totalLength - (chunkCount - 1) * chunkSize;
}

function chunkRawOffset(chunkSize: number, index: number): number {
  return index * chunkSize;
}

function addExact(left: number, right: number, message: string): number {
  if (left > MAX_SAFE - right) {
    throw new InvalidArgumentError(message);
  }
  return left + right;
}

function buildContainer(
    totalLength: number,
    chunkSize: number,
    chunkCount: number,
    encodedChunks: Uint8Array[]): Uint8Array {
  const tableBytes = (chunkCount + 1) * OFFSET_BYTES;
  let totalBytes = addExact(HEADER_BYTES, tableBytes, "Seekable chunk container too large.");
  for (let index = 0; index < encodedChunks.length; index++) {
    totalBytes = addExact(totalBytes, encodedChunks[index].length, "Seekable chunk container too large.");
  }
  if (totalBytes > INTEGER_MAX_VALUE) {
    throw new InvalidArgumentError("Seekable chunk container exceeds array limit: " + totalBytes);
  }
  const container = new Uint8Array(totalBytes);
  let position = 0;
  for (let index = 0; index < MAGIC_BYTES; index++) {
    container[position++] = MAGIC[index];
  }
  container[position++] = VERSION;
  writeInt(container, position, chunkSize);
  position += BYTES_IN_AN_INT;
  writeInt(container, position, chunkCount);
  position += BYTES_IN_AN_INT;
  writeLong(container, position, totalLength);
  position += BYTES_IN_A_LONG;
  let offset = 0;
  for (let index = 0; index <= chunkCount; index++) {
    writeLong(container, position, offset);
    position += OFFSET_BYTES;
    if (index < chunkCount) {
      offset += encodedChunks[index].length;
    }
  }
  for (let index = 0; index < encodedChunks.length; index++) {
    const chunk = encodedChunks[index];
    container.set(chunk, position);
    position += chunk.length;
  }
  return container;
}

function parseContainer(container: Uint8Array): Layout {
  if (container === null || container === undefined) {
    throw new InvalidArgumentError("Container must not be null.");
  }
  if (container.length < HEADER_BYTES) {
    throw new InvalidArgumentError("Truncated seekable chunk container header.");
  }
  const magic = new Uint8Array(MAGIC_BYTES);
  for (let index = 0; index < MAGIC_BYTES; index++) magic[index] = container[index];
  validateMagic(magic);
  const version = container[MAGIC_BYTES] & 0xff;
  if (version !== VERSION) {
    throw new InvalidArgumentError("Unsupported seekable chunk container version: " + version);
  }
  let position = MAGIC_BYTES + VERSION_BYTES;
  const chunkSize = readInt(container, position);
  position += BYTES_IN_AN_INT;
  const chunkCount = readInt(container, position);
  position += BYTES_IN_AN_INT;
  const totalLength = readLong(container, position);
  position += BYTES_IN_A_LONG;
  validateHeader(chunkSize, chunkCount, totalLength);
  const expectedChunkCount = chunkCountFor(totalLength, chunkSize);
  if (chunkCount !== expectedChunkCount) {
    throw new InvalidArgumentError("Seekable chunk count does not match container lengths.");
  }
  const tableBytes = (chunkCount + 1) * OFFSET_BYTES;
  const payloadStartLong = HEADER_BYTES + tableBytes;
  if (payloadStartLong > container.length) {
    throw new InvalidArgumentError("Truncated seekable chunk offset table.");
  }
  const offsets: number[] = [];
  for (let index = 0; index <= chunkCount; index++) {
    offsets.push(readLong(container, position));
    position += OFFSET_BYTES;
  }
  validateOffsets(offsets);
  const payloadStart = payloadStartLong;
  if (offsets[chunkCount] > container.length - payloadStart) {
    throw new InvalidArgumentError("Truncated seekable chunk payload.");
  }
  if (payloadStart + offsets[chunkCount] !== container.length) {
    throw new InvalidArgumentError("Seekable chunk container has trailing bytes.");
  }
  return { chunkSize, chunkCount, totalLength, payloadStart, offsets };
}

/** Immutable container hint: total logical bytes and chunk size in bytes. */
export class SeekableChunkHint {
  private readonly totalLengthValue: number;
  private readonly chunkSizeValue: number;

  /** Creates a hint with total logical length and positive chunk size. */
  constructor(totalLength: number, chunkSize: number) {
    if (totalLength < 0) {
      throw new InvalidArgumentError("Total length must be non-negative: " + totalLength);
    }
    if (typeof totalLength !== "number" || totalLength !== totalLength
        || Math.floor(totalLength) !== totalLength || totalLength > MAX_SAFE) {
      throw new InvalidArgumentError("Total length must be a non-negative safe integer: " + totalLength);
    }
    if (chunkSize <= 0) {
      throw new InvalidArgumentError("Chunk size must be positive: " + chunkSize);
    }
    if (typeof chunkSize !== "number" || chunkSize !== chunkSize
        || Math.floor(chunkSize) !== chunkSize || chunkSize > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Chunk size must be a positive integer: " + chunkSize);
    }
    this.totalLengthValue = totalLength;
    this.chunkSizeValue = chunkSize;
  }

  /** Returns the total logical length in bytes. */
  public totalLength(): number {
    return this.totalLengthValue;
  }

  /** Returns the chunk size in bytes. */
  public chunkSize(): number {
    return this.chunkSizeValue;
  }

  /** Compares two hints by total length and chunk size. */
  public equals(other: unknown): boolean {
    if (this === other) return true;
    if (!(other instanceof SeekableChunkHint)) return false;
    return this.totalLengthValue === other.totalLength()
      && this.chunkSizeValue === other.chunkSize();
  }

  /** Returns a hash code compatible with Java Long.hashCode and the hint fields. */
  public hashCode(): number {
    const high = Math.floor(this.totalLengthValue / TWO_POW_32) >>> 0;
    const low = (this.totalLengthValue % TWO_POW_32) >>> 0;
    const longHash = (low ^ high) | 0;
    return (31 * longHash + this.chunkSizeValue) | 0;
  }

  /** Returns a descriptive hint string. */
  toString(): string {
    return "SeekableChunkCodec.Hint{totalLength=" + this.totalLengthValue
      + ", chunkSize=" + this.chunkSizeValue + "}";
  }
}

/** Alias matching the Java nested Hint name as a first-class export. */
export type SeekableChunkCodecHint = SeekableChunkHint;

/**
 * Independent-chunk container wrapping any BitStreamCodec with number hints.
 *
 * The container stores a fixed header, a chunkCount + 1 offset table and independently encoded
 * chunks. Chunks do not share codec state, so callers can random-access a single chunk with
 * decodeChunk and encode or decode chunks through an optional synchronous executor abstraction.
 * Codec instances are never mutated; delegate codecs must be stateless and callable repeatedly.
 *
 * Optional executors may be a function taking a task callback or an object with a submit(task)
 * method. Results may be returned directly, as a gettable handle, or as a function returning the
 * result; Promise-like asynchronous results are rejected because this API is synchronous.
 */
export class SeekableChunkCodec implements BitStreamCodec<SeekableChunkHint | null> {
  /** Nested Hint alias matching the Java SeekableChunkCodec.Hint API. */
  public static readonly Hint = SeekableChunkHint;

  private readonly delegate: BitStreamCodec<number | null>;

  /** Creates a seekable chunk codec over a non-null stateless delegate codec. */
  constructor(delegate: BitStreamCodec<number | null>) {
    if (delegate === null || delegate === undefined) {
      throw new InvalidArgumentError("Delegate codec must not be null.");
    }
    this.delegate = delegate;
  }

  /** Streams a hinted number of bytes into an encoded independent-chunk container. */
  public encodeTo(
      output: BitOutputStream,
      input: BitInputStream,
      hint: SeekableChunkHint | null): void {
    if (output === null || output === undefined || input === null || input === undefined) {
      throw new InvalidArgumentError("Output and input streams must not be null.");
    }
    if (hint === null || hint === undefined) {
      throw new InvalidArgumentError("Seekable chunk hint must not be null.");
    }
    if (hint.totalLength() > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError(
          "Seekable chunk encode length exceeds array limit: " + hint.totalLength());
    }
    const length = hint.totalLength();
    const data = new Uint8Array(length);
    input.readBytes(data, 0, length);
    const container = this.encode(data, hint.chunkSize());
    output.writeBytes(container, 0, container.length);
  }

  /** Reads a container header/table and streams its independently decoded chunks. */
  public decodeFrom(
      input: BitInputStream,
      output: BitOutputStream,
      hint: SeekableChunkHint | null): void {
    if (input === null || input === undefined || output === null || output === undefined) {
      throw new InvalidArgumentError("Input and output streams must not be null.");
    }
    const magic = new Uint8Array(MAGIC_BYTES);
    let chunkSize = 0;
    let chunkCount = 0;
    let totalLength = 0;
    try {
      input.readBytes(magic, 0, magic.length);
      validateMagic(magic);
      const version = input.readByte() & 0xff;
      if (version !== VERSION) {
        throw new InvalidArgumentError(
            "Unsupported seekable chunk container version: " + version);
      }
      chunkSize = readIntFromStream(input);
      chunkCount = readIntFromStream(input);
      totalLength = readLongFromStream(input);
      validateHeader(chunkSize, chunkCount, totalLength);
      if (totalLength > INTEGER_MAX_VALUE) {
        throw new InvalidArgumentError(
            "Seekable chunk decode length exceeds array limit: " + totalLength);
      }
      const expectedChunkCount = chunkCountFor(totalLength, chunkSize);
      if (chunkCount !== expectedChunkCount) {
        throw new InvalidArgumentError(
            "Seekable chunk count does not match container lengths.");
      }
      if (hint !== null && hint !== undefined
          && (hint.totalLength() !== totalLength || hint.chunkSize() !== chunkSize)) {
        throw new InvalidArgumentError("Seekable chunk hint does not match container header.");
      }
    } catch (error) {
      if (error instanceof InvalidStateError) {
        throw new InvalidArgumentError("Truncated seekable chunk container header.");
      }
      throw error;
    }
    const offsets: number[] = [];
    try {
      for (let index = 0; index <= chunkCount; index++) {
        offsets.push(readLongFromStream(input));
      }
    } catch (error) {
      if (error instanceof InvalidStateError) {
        throw new InvalidArgumentError("Truncated seekable chunk container offset table.");
      }
      throw error;
    }
    validateOffsets(offsets);
    let decodedTotal = 0;
    for (let index = 0; index < chunkCount; index++) {
      const encodedLengthLong = offsets[index + 1] - offsets[index];
      if (encodedLengthLong < 0 || encodedLengthLong > INTEGER_MAX_VALUE) {
        throw new InvalidArgumentError("Seekable chunk encoded length out of range.");
      }
      const encodedLength = encodedLengthLong;
      const encoded = new Uint8Array(encodedLength);
      try {
        input.readBytes(encoded, 0, encodedLength);
      } catch (error) {
        if (error instanceof InvalidStateError) {
          throw new InvalidArgumentError("Truncated seekable chunk container.");
        }
        throw error;
      }
      const rawLength = rawChunkLength(totalLength, chunkSize, chunkCount, index);
      const decoded = this.decodeChunkBytes(encoded, 0, encodedLength, rawLength);
      output.writeBytes(decoded, 0, decoded.length);
      decodedTotal += decoded.length;
    }
    if (decodedTotal !== totalLength) {
      throw new InvalidArgumentError(
          "Seekable chunk decoded length mismatch. Expected: " + totalLength
          + " Actual: " + decodedTotal);
    }
  }

  /** Encodes all chunks sequentially. */
  public encode(data: Uint8Array | number[] | string, chunkSize: number): Uint8Array {
    return this.encodeWithExecutor(data, chunkSize, null);
  }

  /** Encodes all chunks, optionally using a synchronous executor abstraction. */
  public encodeWithExecutor(
      data: Uint8Array | number[] | string,
      chunkSize: number,
      executor: SeekableChunkExecutor): Uint8Array {
    const bytes = normalizeBytes(data, "Data");
    if (typeof chunkSize !== "number" || chunkSize !== chunkSize
        || Math.floor(chunkSize) !== chunkSize || chunkSize <= 0
        || chunkSize > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Chunk size must be positive: " + chunkSize);
    }
    const chunkCount = chunkCountFor(bytes.length, chunkSize);
    const encodedChunks = this.mapTasks<Uint8Array>(chunkCount, executor, (chunkIndex) => {
      return () => this.encodeSingleChunk(bytes, chunkIndex, chunkSize);
    });
    return buildContainer(bytes.length, chunkSize, chunkCount, encodedChunks);
  }

  /** Encodes all chunks, optionally using a synchronous executor abstraction. */
  public encodeChunks(
      data: Uint8Array | number[] | string,
      chunkSize: number,
      executor?: SeekableChunkExecutor): Uint8Array {
    return this.encodeWithExecutor(data, chunkSize, executor === undefined ? null : executor);
  }

  /** Decodes all chunks sequentially. */
  public decode(container: Uint8Array | number[] | string): Uint8Array {
    return this.decodeWithExecutor(container, null);
  }

  /** Decodes all chunks, optionally using a synchronous executor abstraction. */
  public decodeWithExecutor(
      container: Uint8Array | number[] | string,
      executor: SeekableChunkExecutor): Uint8Array {
    const bytes = normalizeBytes(container, "Container");
    const layout = parseContainer(bytes);
    if (layout.totalLength > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError(
          "Seekable chunk decode length exceeds array limit: " + layout.totalLength);
    }
    const result = new Uint8Array(layout.totalLength);
    if (layout.chunkCount === 0) return result;
    const decodedChunks = this.mapTasks<Uint8Array>(layout.chunkCount, executor, (chunkIndex) => {
      return () => this.decodeChunkInternal(bytes, layout, chunkIndex);
    });
    for (let index = 0; index < layout.chunkCount; index++) {
      const decoded = decodedChunks[index];
      const rawOffset = chunkRawOffset(layout.chunkSize, index);
      result.set(decoded, rawOffset);
    }
    return result;
  }

  /** Decodes all chunks, optionally using a synchronous executor abstraction. */
  public decodeChunks(
      container: Uint8Array | number[] | string,
      executor?: SeekableChunkExecutor): Uint8Array {
    return this.decodeWithExecutor(container, executor === undefined ? null : executor);
  }

  /** Decodes one independently encoded chunk at chunkIndex. */
  public decodeChunk(container: Uint8Array | number[] | string, chunkIndex: number): Uint8Array {
    const bytes = normalizeBytes(container, "Container");
    const layout = parseContainer(bytes);
    return this.decodeChunkInternal(bytes, layout, chunkIndex);
  }

  /** Returns the number of chunks declared by a container. */
  public chunkCount(container: Uint8Array | number[] | string): number {
    return parseContainer(normalizeBytes(container, "Container")).chunkCount;
  }

  /** Returns the chunk size declared by a container. */
  public chunkSize(container: Uint8Array | number[] | string): number {
    return parseContainer(normalizeBytes(container, "Container")).chunkSize;
  }

  /** Returns the total logical length declared by a container. */
  public totalLength(container: Uint8Array | number[] | string): number {
    return parseContainer(normalizeBytes(container, "Container")).totalLength;
  }

  private mapTasks<T>(
      count: number,
      executor: SeekableChunkExecutor,
      taskAt: (index: number) => () => T): T[] {
    const results: T[] = [];
    if (count === 0) return results;
    if (executor === null || executor === undefined) {
      for (let index = 0; index < count; index++) {
        results.push(taskAt(index)());
      }
      return results;
    }
    const handles: SubmittedTask[] = [];
    try {
      for (let index = 0; index < count; index++) {
        const task = taskAt(index);
        let raw: unknown;
        if (typeof executor === "function") {
          raw = (executor as (task: () => T) => unknown)(task);
        } else if (typeof (executor as { submit?: unknown }).submit === "function") {
          raw = (executor as { submit: (task: () => T) => unknown }).submit(task);
        } else {
          throw new InvalidArgumentError("Chunk executor must provide submit(task).");
        }
        if (raw !== null && raw !== undefined
            && typeof (raw as { then?: unknown }).then === "function") {
          throw new InvalidArgumentError("Asynchronous chunk executors are not supported.");
        }
        handles.push({ raw });
      }
      for (let index = 0; index < handles.length; index++) {
        results.push(resolveTaskResult(handles[index].raw) as T);
      }
      return results;
    } catch (error) {
      cancelTasks(handles);
      throw error;
    }
  }

  private encodeSingleChunk(data: Uint8Array, chunkIndex: number, chunkSize: number): Uint8Array {
    const rawOffset = chunkRawOffset(chunkSize, chunkIndex);
    const rawLength = Math.min(chunkSize, data.length - rawOffset);
    const output = new ByteArrayBitOutputStream();
    this.delegate.encodeTo(output, new ByteArrayBitInputStream(data, rawOffset, rawLength), rawLength);
    return output.toByteArray();
  }

  private decodeChunkInternal(container: Uint8Array, layout: Layout, chunkIndex: number): Uint8Array {
    if (typeof chunkIndex !== "number" || Math.floor(chunkIndex) !== chunkIndex
        || chunkIndex < 0 || chunkIndex >= layout.chunkCount) {
      throw new IndexOutOfBoundsError(
          "Chunk index out of range. Index: " + chunkIndex
          + " Chunk count: " + layout.chunkCount);
    }
    const encodedOffsetLong = layout.payloadStart + layout.offsets[chunkIndex];
    const encodedLengthLong = layout.offsets[chunkIndex + 1] - layout.offsets[chunkIndex];
    if (encodedOffsetLong < 0 || encodedOffsetLong > container.length
        || encodedLengthLong < 0 || encodedLengthLong > INTEGER_MAX_VALUE) {
      throw new InvalidArgumentError("Seekable chunk offset table is invalid.");
    }
    const encodedOffset = encodedOffsetLong;
    const encodedLength = encodedLengthLong;
    if (encodedOffset + encodedLength > container.length) {
      throw new InvalidArgumentError("Seekable chunk offset table is invalid.");
    }
    const rawLength = rawChunkLength(
        layout.totalLength, layout.chunkSize, layout.chunkCount, chunkIndex);
    return this.decodeChunkBytes(container, encodedOffset, encodedLength, rawLength);
  }

  private decodeChunkBytes(
      encoded: Uint8Array,
      encodedOffset: number,
      encodedLength: number,
      expectedRawLength: number): Uint8Array {
    const output = new ByteArrayBitOutputStream();
    try {
      this.delegate.decodeFrom(
          new ByteArrayBitInputStream(encoded, encodedOffset, encodedLength),
          output,
          expectedRawLength);
    } catch (error) {
      if (error instanceof InvalidStateError) {
        throw new InvalidArgumentError("Truncated seekable chunk payload.");
      }
      throw error;
    }
    const decoded = output.toByteArray();
    if (decoded.length !== expectedRawLength) {
      throw new InvalidArgumentError(
          "Seekable chunk raw length mismatch. Expected: " + expectedRawLength
          + " Actual: " + decoded.length);
    }
    return decoded;
  }
}

export default SeekableChunkCodec;
