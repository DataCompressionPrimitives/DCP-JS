export const BITS_IN_A_BYTE = 8;
/** Provides the BITS_IN_A_SHORT operation. */
export const BITS_IN_A_SHORT = 16;
/** Provides the BYTES_IN_A_SHORT operation. */
export const BYTES_IN_A_SHORT = BITS_IN_A_SHORT / BITS_IN_A_BYTE;
/** Provides the BITS_IN_AN_INT operation. */
export const BITS_IN_AN_INT = 32;
/** Provides the BYTES_IN_AN_INT operation. */
export const BYTES_IN_AN_INT = BITS_IN_AN_INT / BITS_IN_A_BYTE;
/** Provides the BITS_IN_A_LONG operation. */
export const BITS_IN_A_LONG = 64;
/** Provides the BYTES_IN_A_LONG operation. */
export const BYTES_IN_A_LONG = BITS_IN_A_LONG / BITS_IN_A_BYTE;
/** Provides the BYTES_IN_A_INTEGER operation. */
export const BYTES_IN_A_INTEGER = BYTES_IN_A_LONG;
/** Provides the BITS_IN_A_INTEGER operation. */
export const BITS_IN_A_INTEGER = BITS_IN_A_LONG;
/** Provides the BYTES_IN_A_SEGMENT operation. */
export const BYTES_IN_A_SEGMENT = 8;
/** Provides the BITS_IN_A_SEGMENT operation. */
export const BITS_IN_A_SEGMENT = BITS_IN_A_BYTE * BYTES_IN_A_SEGMENT;
/** Provides the SYMBOL_COUNT operation. */
export const SYMBOL_COUNT = 1 << BITS_IN_A_BYTE;
/** Provides the MAXIMUM_SYMBOL_VALUE operation. */
export const MAXIMUM_SYMBOL_VALUE = SYMBOL_COUNT - 1;
/** Provides the BYTES_IN_A_BUFFER operation. */
export const BYTES_IN_A_BUFFER = 4096;
/** Provides the BITS_IN_A_BUFFER operation. */
export const BITS_IN_A_BUFFER = BITS_IN_A_BYTE * BYTES_IN_A_BUFFER;
/** Provides the INTEGER_MAX_VALUE operation. */
export const INTEGER_MAX_VALUE = 2147483647;
/** Provides the INTEGER_MIN_VALUE operation. */
export const INTEGER_MIN_VALUE = -2147483648;
