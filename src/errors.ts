function fixPrototype(target: object, ctor: unknown): void {
  const proto = (ctor as { prototype: object }).prototype;
  const candidate = target as { __proto__?: object };
  if (candidate.__proto__ || Object.prototype.hasOwnProperty.call(target, "__proto__")) {
    candidate.__proto__ = proto;
  }
}

/** Provides the DCPError operation. */
export class DCPError extends Error {
  public readonly code: string;

  constructor(message: string, code: string) {
    super(message);
    this.name = "DCPError";
    this.code = code;
    this.message = message;
    fixPrototype(this, DCPError);
  }

  override toString(): string {
    return this.name + ": " + this.message;
  }
}

/** Provides the InvalidArgumentError operation. */
export class InvalidArgumentError extends DCPError {
  constructor(message: string) {
    super(message, "INVALID_ARGUMENT");
    this.name = "InvalidArgumentError";
    this.message = message;
    fixPrototype(this, InvalidArgumentError);
  }
}

/** Provides the IndexOutOfBoundsError operation. */
export class IndexOutOfBoundsError extends DCPError {
  constructor(message: string) {
    super(message, "INDEX_OUT_OF_BOUNDS");
    this.name = "IndexOutOfBoundsError";
    this.message = message;
    fixPrototype(this, IndexOutOfBoundsError);
  }
}

/** Provides the InvalidStateError operation. */
export class InvalidStateError extends DCPError {
  constructor(message: string) {
    super(message, "INVALID_STATE");
    this.name = "InvalidStateError";
    this.message = message;
    fixPrototype(this, InvalidStateError);
  }
}

/** Provides the invalidArgument operation. */
export function invalidArgument(format: string, ...args: Array<string | number>): InvalidArgumentError {
  return new InvalidArgumentError(formatMessage(format, args));
}

/** Provides the indexOutOfBounds operation. */
export function indexOutOfBounds(format: string, ...args: Array<string | number>): IndexOutOfBoundsError {
  return new IndexOutOfBoundsError(formatMessage(format, args));
}

/** Provides the invalidState operation. */
export function invalidState(format: string, ...args: Array<string | number>): InvalidStateError {
  return new InvalidStateError(formatMessage(format, args));
}

function formatMessage(format: string, args: Array<string | number>): string {
  let index = 0;
  return format.replace(/%[sd]/g, function (_match: string): string {
    if (index >= args.length) {
      return _match;
    }
    const value = args[index++];
    return String(value);
  });
}
