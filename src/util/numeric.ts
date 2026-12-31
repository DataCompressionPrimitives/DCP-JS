import { InvalidArgumentError } from "../errors.js";

/** Rounds half-up like Java Math.round for finite numbers. */
export function javaRound(value: number): number {
  if (isNaN(value)) return 0;
  if (value >= 4503599627370496) return value;
  if (value <= -4503599627370496) return value;
  return Math.floor(value + 0.5);
}

/** Truncates division toward zero, matching Java integer division. */
export function truncDiv(dividend: number, divisor: number): number {
  if (divisor === 0) throw new InvalidArgumentError("Division by zero.");
  return dividend < 0 !== divisor < 0 ? -Math.floor(Math.abs(dividend) / Math.abs(divisor)) : Math.floor(Math.abs(dividend) / Math.abs(divisor));
}

/** Truncates remainder with the sign of the dividend, matching Java %. */
export function truncMod(dividend: number, divisor: number): number {
  return dividend - truncDiv(dividend, divisor) * divisor;
}

export function isInteger(value: number): boolean {
  return typeof value === "number" && isFinite(value) && Math.floor(value) === value;
}

export function isSafeInteger(value: number): boolean {
  return isInteger(value) && Math.abs(value) <= 9007199254740991;
}

export function assertSafeInteger(value: number, name: string): number {
  if (!isSafeInteger(value)) {
    throw new InvalidArgumentError(name + " must be a safe integer. Value: " + value);
  }
  return value;
}

export function toInt32(value: number): number {
  return value | 0;
}

export function toUint32(value: number): number {
  return value >>> 0;
}

/** Formats an unsigned 32-bit integer as 8 hex characters. */
export function uint32Hex(value: number): string {
  let hex = (value >>> 0).toString(16);
  while (hex.length < 8) hex = "0" + hex;
  return hex;
}

export function pow2(exponent: number): number {
  return Math.pow(2, exponent);
}

export function safeMultiply(a: number, b: number): number {
  const result = a * b;
  if (!isSafeInteger(result)) throw new InvalidArgumentError("Integer overflow: " + a + " * " + b);
  return result;
}
