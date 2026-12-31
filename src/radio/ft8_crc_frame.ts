import { BITS_IN_A_BYTE } from "../constants.js";
import { InvalidArgumentError } from "../errors.js";
import { Crc } from "../integrity/crc.js";

const PAYLOAD_BITS_VALUE = 77;
const CRC_BITS_VALUE = 14;
const MESSAGE_BITS_VALUE = PAYLOAD_BITS_VALUE + CRC_BITS_VALUE;
const CRC_ZERO_PADDING_BITS = 5;
const CRC_ZERO_PADDED_BITS = PAYLOAD_BITS_VALUE + CRC_ZERO_PADDING_BITS;
const MOST_SIGNIFICANT_BIT = 0x80;

/**
 * FT8/FT4 77-bit source payload + 14-bit CRC framing (CRC polynomial 0x6757).
 *
 * <p>The CRC is computed over the 77 payload bits padded with five zero bits (82 bits total), then
 * appended MSB-first to form the 91-bit message. LDPC parity generation is kept separate.
 */
export class Ft8CrcFrame {
  /** Number of source payload bits. */
  public static readonly PAYLOAD_BITS = PAYLOAD_BITS_VALUE;
  /** Number of CRC bits appended to the payload. */
  public static readonly CRC_BITS = CRC_BITS_VALUE;
  /** Total framed message bits (payload plus CRC). */
  public static readonly MESSAGE_BITS = MESSAGE_BITS_VALUE;

  private constructor() {}

  /** Computes the 14-bit FT8 CRC over a 77-bit payload. */
  public static computeCrc(
    payloadBits: ArrayLike<boolean> | null | undefined
  ): number {
    if (payloadBits === null || payloadBits === undefined || payloadBits.length !== PAYLOAD_BITS_VALUE) {
      throw new InvalidArgumentError("FT8 payload must contain 77 bits.");
    }
    const paddedBytes = Math.floor(
      (CRC_ZERO_PADDED_BITS + BITS_IN_A_BYTE - 1) / BITS_IN_A_BYTE
    );
    const padded: number[] = [];
    for (let index = 0; index < paddedBytes; index++) padded.push(0);
    for (let bit = 0; bit < PAYLOAD_BITS_VALUE; bit++) {
      if (payloadBits[bit]) {
        const byteIndex = Math.floor(bit / BITS_IN_A_BYTE);
        padded[byteIndex] |= MOST_SIGNIFICANT_BIT >>> bit % BITS_IN_A_BYTE;
      }
    }
    return Crc.ft8().computeBits(padded, CRC_ZERO_PADDED_BITS);
  }

  /** Appends the computed CRC bits to a 77-bit payload, producing 91 message bits. */
  public static appendCrc(
    payloadBits: ArrayLike<boolean> | null | undefined
  ): boolean[] {
    const crc = Ft8CrcFrame.computeCrc(payloadBits);
    const message: boolean[] = [];
    for (let bit = 0; bit < MESSAGE_BITS_VALUE; bit++) message.push(false);
    const payload = payloadBits as ArrayLike<boolean>;
    for (let bit = 0; bit < PAYLOAD_BITS_VALUE; bit++) {
      message[bit] = payload[bit];
    }
    for (let bit = 0; bit < CRC_BITS_VALUE; bit++) {
      message[PAYLOAD_BITS_VALUE + bit] =
        ((crc >>> (CRC_BITS_VALUE - 1 - bit)) & 1) !== 0;
    }
    return message;
  }

  /** Verifies the appended CRC bits of a 91-bit message. */
  public static verify(messageBits: ArrayLike<boolean> | null | undefined): boolean {
    if (messageBits === null || messageBits === undefined || messageBits.length !== MESSAGE_BITS_VALUE) {
      throw new InvalidArgumentError("FT8 message must contain 91 bits.");
    }
    const payload: boolean[] = [];
    for (let bit = 0; bit < PAYLOAD_BITS_VALUE; bit++) {
      payload.push(messageBits[bit]);
    }
    const crc = Ft8CrcFrame.computeCrc(payload);
    for (let bit = 0; bit < CRC_BITS_VALUE; bit++) {
      const expected = ((crc >>> (CRC_BITS_VALUE - 1 - bit)) & 1) !== 0;
      if (messageBits[PAYLOAD_BITS_VALUE + bit] !== expected) {
        return false;
      }
    }
    return true;
  }
}

export default Ft8CrcFrame;
