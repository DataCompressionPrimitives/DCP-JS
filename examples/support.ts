import { InvalidArgumentError } from "dcp-js";

export type ByteData = Uint8Array | number[] | ArrayLike<number>;

export const FIXTURE_ROOT = "examples/resources/public";

export function fixturePath(relativePath: string): string {
  let relative = relativePath;
  while (relative.length > 0 && relative.charAt(0) === "/") {
    relative = relative.substring(1);
  }
  return FIXTURE_ROOT + "/" + relative;
}

export function isByteData(value: unknown): value is ByteData {
  if (value instanceof Uint8Array) {
    return true;
  }
  if (Array.isArray(value)) {
    return true;
  }
  if (value !== null && typeof value === "object") {
    const candidate = value as { length?: unknown };
    return typeof candidate.length === "number";
  }
  return false;
}

export function toBytes(data: ByteData | null | undefined, name: string): Uint8Array {
  if (data === null || data === undefined) {
    throw new InvalidArgumentError(name + " must not be null.");
  }
  if (data instanceof Uint8Array) {
    return data;
  }
  if (typeof data === "string") {
    throw new InvalidArgumentError(name + " must be a Uint8Array or byte array.");
  }
  const candidate = data as { length?: unknown };
  if (
    typeof candidate.length !== "number" ||
    !isFinite(candidate.length) ||
    Math.floor(candidate.length) !== candidate.length ||
    candidate.length < 0
  ) {
    throw new InvalidArgumentError(name + " must be a Uint8Array or byte array.");
  }
  const arrayLike = data as ArrayLike<number>;
  const result = new Uint8Array(candidate.length);
  for (let index = 0; index < candidate.length; index++) {
    result[index] = arrayLike[index] & 0xff;
  }
  return result;
}

export function bytesEqual(first: ArrayLike<number>, second: ArrayLike<number>): boolean {
  if (first.length !== second.length) {
    return false;
  }
  for (let index = 0; index < first.length; index++) {
    if ((first[index] & 0xff) !== (second[index] & 0xff)) {
      return false;
    }
  }
  return true;
}

export function validateInt32(value: number): number {
  if (
    typeof value !== "number" ||
    !isFinite(value) ||
    Math.floor(value) !== value ||
    value < -2147483648 ||
    value > 2147483647
  ) {
    throw new InvalidArgumentError("Varint value is out of int range.");
  }
  return value;
}

export function clampInt16(value: number): number {
  if (value === 0) {
    return 0;
  }
  if (value < -32768) {
    return -32768;
  }
  if (value > 32767) {
    return 32767;
  }
  return value;
}
