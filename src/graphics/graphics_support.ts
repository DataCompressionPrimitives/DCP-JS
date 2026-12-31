import { normalizeFloat } from "../codec/int64.js";

/** Rounds a number to the nearest IEEE-754 single-precision value. */
export function toFloat32(value: number): number {
  return normalizeFloat(value);
}

/** Reports whether a value is a finite number. */
export function isFiniteNumber(value: unknown): boolean {
  return typeof value === "number" && isFinite(value);
}

/** Reports whether a value is a finite integer number. */
export function isIntegerNumber(value: unknown): boolean {
  return isFiniteNumber(value) && Math.floor(value as number) === value;
}

/** Creates a defensive copy of an integer-like array. */
export function copyIntArray(values: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let index = 0; index < values.length; index++) {
    result.push(values[index] | 0);
  }
  return result;
}

/** Creates a defensive float copy of an array. */
export function copyFloatArray(values: ArrayLike<number>): number[] {
  const result: number[] = [];
  for (let index = 0; index < values.length; index++) {
    result.push(toFloat32(values[index]));
  }
  return result;
}
