import { InvalidArgumentError } from "../errors.js";
import { base64Decode, base64Encode } from "./codec_support.js";
import { Sha256 } from "./sha256.js";

const WINDOW_SIZE = 32;
const ROLLING_BASE = 257;

interface LongPair {
  hi: number;
  lo: number;
}

function multiplyBySmall(value: LongPair, factor: number): LongPair {
  const lowProduct = value.lo * factor;
  const lo = lowProduct % 4294967296;
  const carry = Math.floor(lowProduct / 4294967296);
  const hi = (value.hi * factor + carry) % 4294967296;
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

function appendByte(hash: LongPair, byteValue: number): LongPair {
  const lowProduct = hash.lo * ROLLING_BASE + (byteValue & 0xff);
  const lo = lowProduct % 4294967296;
  const carry = Math.floor(lowProduct / 4294967296);
  const hi = (hash.hi * ROLLING_BASE + carry) % 4294967296;
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

function slideWindow(hash: LongPair, outgoingByte: number, incomingByte: number, basePower: LongPair): LongPair {
  const outgoing = multiplyBySmall(basePower, outgoingByte & 0xff);
  const diffLo = (hash.lo - outgoing.lo) >>> 0;
  const borrow = hash.lo < outgoing.lo ? 1 : 0;
  const diffHi = (hash.hi - outgoing.hi - borrow) >>> 0;
  const lowProduct = diffLo * ROLLING_BASE + (incomingByte & 0xff);
  const lo = lowProduct % 4294967296;
  const carry = Math.floor(lowProduct / 4294967296);
  const hi = (diffHi * ROLLING_BASE + carry) % 4294967296;
  return { hi: hi >>> 0, lo: lo >>> 0 };
}

function keyOf(hash: LongPair): string {
  return String(hash.hi) + ":" + String(hash.lo);
}

function requireBytes(value: ArrayLike<number> | null | undefined, message: string): ArrayLike<number> {
  if (value === null || value === undefined) {
    throw new InvalidArgumentError(message);
  }
  return value;
}

/** HTTP header formatting, matching and rolling-hash coverage helpers for RFC 9842 shared dictionaries. */
export class DictionaryTransportSupport {
  private constructor() {}

  /** Builds the Available-Dictionary value :base64(sha256(dictionary)):. */
  public static availableDictionaryHeader(dictionary: ArrayLike<number> | null | undefined): string {
    const bytes = requireBytes(dictionary, "Dictionary must not be null.");
    return ":" + base64Encode(Sha256.digest(bytes)) + ":";
  }

  /** Returns whether an Available-Dictionary header carries the dictionary's digest. */
  public static matchesAvailableDictionary(
    availableDictionaryHeader: string | null | undefined,
    dictionary: ArrayLike<number> | null | undefined
  ): boolean {
    if (availableDictionaryHeader === null || availableDictionaryHeader === undefined ||
      dictionary === null || dictionary === undefined) {
      throw new InvalidArgumentError("Header and dictionary must not be null.");
    }
    const trimmed = availableDictionaryHeader.trim();
    if (trimmed.length < 2 ||
      trimmed.charAt(0) !== ":" ||
      trimmed.charAt(trimmed.length - 1) !== ":") {
      return false;
    }
    const advertised = base64Decode(trimmed.substring(1, trimmed.length - 1));
    if (advertised === null) return false;
    return Sha256.matches(Sha256.digest(dictionary), advertised);
  }

  /** Builds a simple Use-As-Dictionary header with a match pattern. */
  public static useAsDictionaryHeader(matchPattern: string | null | undefined): string {
    if (matchPattern === null || matchPattern === undefined || matchPattern.length === 0) {
      throw new InvalidArgumentError("Match pattern must not be null or empty.");
    }
    if (matchPattern.indexOf('"') >= 0) {
      throw new InvalidArgumentError("Match pattern must not contain quotes.");
    }
    return 'match="' + matchPattern + '"';
  }

  /** Checks whether a Use-As-Dictionary header matches the requested path. */
  public static useAsDictionaryMatches(
    useAsDictionaryHeader: string | null | undefined,
    requestPath: string | null | undefined
  ): boolean {
    if (useAsDictionaryHeader === null || useAsDictionaryHeader === undefined ||
      requestPath === null || requestPath === undefined) {
      throw new InvalidArgumentError("Header and request path must not be null.");
    }
    const pattern = DictionaryTransportSupport.parseMatch(useAsDictionaryHeader);
    if (pattern === null) return false;
    if (pattern.length > 0 && pattern.charAt(pattern.length - 1) === "*") {
      const prefix = pattern.substring(0, pattern.length - 1);
      return requestPath.indexOf(prefix) === 0;
    }
    return requestPath === pattern;
  }

  /** Estimates how much of content is covered by rolling-hash windows present in dictionary. */
  public static dictionaryMatchRatio(
    dictionary: ArrayLike<number> | null | undefined,
    content: ArrayLike<number> | null | undefined
  ): number {
    const dictionaryBytes = requireBytes(dictionary, "Dictionary and content must not be null.");
    const contentBytes = requireBytes(content, "Dictionary and content must not be null.");
    if (dictionaryBytes.length < WINDOW_SIZE || contentBytes.length < WINDOW_SIZE) return 0.0;
    let basePower: LongPair = { hi: 0, lo: 1 };
    for (let index = 0; index < WINDOW_SIZE - 1; index++) {
      basePower = multiplyBySmall(basePower, ROLLING_BASE);
    }
    const dictionaryHashes: { [key: string]: boolean } = Object.create(null) as { [key: string]: boolean };
    let rolling: LongPair = { hi: 0, lo: 0 };
    for (let index = 0; index < WINDOW_SIZE; index++) {
      rolling = appendByte(rolling, dictionaryBytes[index]);
    }
    dictionaryHashes[keyOf(rolling)] = true;
    for (let index = WINDOW_SIZE; index < dictionaryBytes.length; index++) {
      rolling = slideWindow(rolling, dictionaryBytes[index - WINDOW_SIZE], dictionaryBytes[index], basePower);
      dictionaryHashes[keyOf(rolling)] = true;
    }
    rolling = { hi: 0, lo: 0 };
    for (let index = 0; index < WINDOW_SIZE; index++) {
      rolling = appendByte(rolling, contentBytes[index]);
    }
    let matchedWindows = dictionaryHashes[keyOf(rolling)] ? 1 : 0;
    let totalWindows = 1;
    for (let index = WINDOW_SIZE; index < contentBytes.length; index++) {
      rolling = slideWindow(rolling, contentBytes[index - WINDOW_SIZE], contentBytes[index], basePower);
      if (dictionaryHashes[keyOf(rolling)]) {
        matchedWindows++;
      }
      totalWindows++;
    }
    return matchedWindows / totalWindows;
  }

  private static parseMatch(header: string): string | null {
    const marker = 'match="';
    const start = header.indexOf(marker);
    if (start < 0) return null;
    const valueStart = start + marker.length;
    const end = header.indexOf('"', valueStart);
    if (end < 0) return null;
    return header.substring(valueStart, end);
  }
}

export default DictionaryTransportSupport;
