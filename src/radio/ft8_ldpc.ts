import { InvalidArgumentError } from "../errors.js";

const MESSAGE_BITS_VALUE = 91;
const PARITY_BITS_VALUE = 83;
const CODEWORD_BITS_VALUE = MESSAGE_BITS_VALUE + PARITY_BITS_VALUE;

const ROW_BITS: number[][] = [
  [3, 30, 58, 90, 91, 95, 152],
  [4, 31, 59, 92, 114, 145],
  [5, 23, 60, 93, 121, 150],
  [6, 32, 61, 94, 95, 142],
  [7, 24, 62, 82, 92, 95, 147],
  [5, 31, 63, 96, 125, 137],
  [4, 33, 64, 77, 97, 106, 153],
  [8, 34, 65, 98, 138, 145],
  [9, 35, 66, 99, 106, 125],
  [10, 36, 66, 86, 100, 138, 157],
  [11, 37, 67, 101, 104, 154],
  [12, 38, 68, 102, 148, 161],
  [7, 39, 69, 81, 103, 113, 144],
  [13, 40, 70, 87, 101, 122, 155],
  [14, 41, 58, 105, 122, 158],
  [0, 32, 71, 105, 106, 156],
  [15, 42, 72, 107, 140, 159],
  [16, 36, 73, 80, 108, 130, 153],
  [10, 43, 74, 109, 120, 165],
  [44, 54, 63, 110, 129, 160, 172],
  [7, 45, 70, 111, 118, 165],
  [17, 35, 75, 88, 112, 113, 142],
  [18, 37, 76, 103, 115, 162],
  [19, 46, 69, 91, 137, 164],
  [1, 47, 73, 112, 127, 159],
  [20, 44, 77, 82, 116, 120, 150],
  [21, 46, 57, 117, 126, 163],
  [15, 38, 61, 111, 133, 157],
  [22, 42, 78, 119, 130, 144],
  [18, 34, 58, 72, 109, 124, 160],
  [19, 35, 62, 93, 135, 160],
  [13, 30, 78, 97, 131, 163],
  [2, 43, 79, 123, 126, 168],
  [18, 45, 80, 116, 134, 166],
  [6, 48, 57, 89, 99, 104, 167],
  [11, 49, 60, 117, 118, 143],
  [12, 50, 63, 113, 117, 156],
  [23, 51, 75, 128, 147, 148],
  [24, 52, 68, 89, 100, 129, 155],
  [19, 45, 64, 79, 119, 139, 169],
  [20, 53, 76, 99, 139, 170],
  [34, 81, 132, 141, 170, 173],
  [13, 29, 82, 112, 124, 169],
  [3, 28, 67, 119, 133, 172],
  [0, 3, 51, 56, 85, 135, 151],
  [25, 50, 55, 90, 121, 136, 167],
  [51, 83, 109, 114, 144, 167],
  [6, 49, 80, 98, 131, 172],
  [22, 54, 66, 94, 171, 173],
  [25, 40, 76, 108, 140, 147],
  [1, 26, 40, 60, 61, 114, 132],
  [26, 39, 55, 123, 124, 125],
  [17, 48, 54, 123, 140, 166],
  [5, 32, 84, 107, 115, 155],
  [27, 47, 69, 84, 104, 128, 157],
  [8, 53, 62, 130, 146, 154],
  [21, 52, 67, 108, 120, 173],
  [2, 12, 47, 77, 94, 122],
  [30, 68, 132, 149, 154, 168],
  [11, 42, 65, 88, 96, 134, 158],
  [4, 38, 74, 101, 135, 166],
  [1, 53, 85, 100, 134, 163],
  [14, 55, 86, 107, 118, 170],
  [9, 43, 81, 90, 110, 143, 148],
  [22, 33, 70, 93, 126, 152],
  [10, 48, 87, 91, 141, 156],
  [28, 33, 86, 96, 146, 161],
  [29, 49, 59, 85, 136, 141, 161],
  [9, 52, 65, 83, 111, 127, 164],
  [21, 56, 84, 92, 139, 158],
  [27, 31, 71, 102, 131, 165],
  [27, 28, 83, 87, 116, 142, 149],
  [0, 25, 44, 79, 127, 146],
  [16, 26, 88, 102, 115, 152],
  [50, 56, 97, 162, 164, 171],
  [20, 36, 72, 137, 151, 168],
  [15, 46, 75, 129, 136, 153],
  [2, 23, 29, 71, 103, 138],
  [8, 39, 89, 105, 133, 150],
  [14, 57, 59, 73, 110, 149, 162],
  [17, 41, 78, 143, 145, 151],
  [24, 37, 64, 98, 121, 159],
  [16, 41, 74, 128, 169, 171]
];

const GENERATOR: number[][] = [
  [0x00000000, 0x04194e70, 0x8df98f57, 0xa84f93fe],
  [0x00000000, 0x03b0e132, 0x712e12c9, 0x9aa49899],
  [0x00000000, 0x06e132c8, 0x17d93be3, 0x20850dee],
  [0x00000000, 0x00d9fa0b, 0xc2c6696e, 0x99f63fb1],
  [0x00000000, 0x004fed27, 0xf7020caf, 0xe81a3c1d],
  [0x00000000, 0x003be666, 0x08dc439f, 0x6ae1ea45],
  [0x00000000, 0x014db157, 0xf1e501b7, 0xa7f0d4ed],
  [0x00000000, 0x0302a7d7, 0xaf9aecb6, 0x9d86461f],
  [0x00000000, 0x07103cc7, 0x21887769, 0x3c425748],
  [0x00000000, 0x03bae4e0, 0x47407136, 0xed72b18c],
  [0x00000000, 0x0585c088, 0x14615fcc, 0xb909a43e],
  [0x00000000, 0x00c50649, 0x18fe3056, 0xfae2f519],
  [0x00000000, 0x03b238f4, 0x18150390, 0xf00d895c],
  [0x00000000, 0x07fde65c, 0x06541a0f, 0xd7da3d97],
  [0x00000000, 0x03353950, 0xac7c992d, 0x15fb38b8],
  [0x00000000, 0x062121b4, 0x4ff42d8e, 0x289b1d0c],
  [0x00000000, 0x006ffb9c, 0xa0a68d0d, 0x9a58e138],
  [0x00000000, 0x00ada441, 0x831b645c, 0xcc4a4b97],
  [0x00000000, 0x014d44e0, 0x69ef40eb, 0x32a44d87],
  [0x00000000, 0x02789379, 0xbfd28e5f, 0x30deb5ca],
  [0x00000000, 0x04ce2391, 0xce86cbe9, 0xe42704a0],
  [0x00000000, 0x00c8cdba, 0x88cbb2b1, 0x0dda78f4],
  [0x00000000, 0x004ed896, 0xb98fd770, 0x5c36fb5c],
  [0x00000000, 0x02447e19, 0xefa1fdef, 0x752757da],
  [0x00000000, 0x0413a11f, 0x7205b3af, 0xbab75aff],
  [0x00000000, 0x055f0cbe, 0x24265ba3, 0xab8a254d],
  [0x00000000, 0x015a8072, 0x5e0762d3, 0x695edee8],
  [0x00000000, 0x0623a552, 0x9eb810c3, 0xb0b349b0],
  [0x00000000, 0x0475d0d0, 0x9ed99c85, 0xeb38c676],
  [0x00000000, 0x03a9c223, 0x39d13bc1, 0x66210097],
  [0x00000000, 0x0037fc1d, 0x0a2e1b81, 0xad2e0934],
  [0x00000000, 0x01d9ba0b, 0xc2c6616e, 0x99f61fb1],
  [0x00000000, 0x04d252d1, 0x4770be54, 0xe1924216],
  [0x00000000, 0x05e14fa3, 0x2984e4bb, 0xf44b0852],
  [0x00000000, 0x01331d73, 0x6efc5ae7, 0x15d94a44],
  [0x00000000, 0x0237918f, 0x7f22b81a, 0x60c0a20c],
  [0x00000000, 0x01fd9674, 0x2d5f4d86, 0x397037df],
  [0x00000000, 0x06f43a40, 0xf94160a9, 0xcb8d0517],
  [0x00000000, 0x07e6be67, 0x91e34fd4, 0xcddd0a09],
  [0x00000000, 0x078130a2, 0x3f4a4865, 0x4723a676],
  [0x00000000, 0x0220808a, 0xc0c0cb7c, 0xae6eb809],
  [0x00000000, 0x00447e18, 0xefa5fdef, 0x152757da],
  [0x00000000, 0x05c7f78d, 0xb183b94f, 0xd8503c60],
  [0x00000000, 0x02d7f53d, 0x6665bbdd, 0xe4eccd48],
  [0x00000000, 0x024d380b, 0x56329fb2, 0xf66e483b],
  [0x00000000, 0x00ca2684, 0x2df273ed, 0x46b663e8],
  [0x00000000, 0x0128fb15, 0x6e201978, 0x7738a001],
  [0x00000000, 0x02b238fc, 0x38150390, 0xf005895c],
  [0x00000000, 0x015c7249, 0x1f96ea8f, 0x16a9bfd0],
  [0x00000000, 0x035aa852, 0x05337a3a, 0xaef4ae13],
  [0x00000000, 0x050c5694, 0x6a713ff4, 0x9527b642],
  [0x00000000, 0x0086172c, 0x31c465c1, 0x51ec03ac],
  [0x00000000, 0x0779a520, 0xc0bf7010, 0x99ed9758],
  [0x00000000, 0x03f4e062, 0xa192d4e0, 0xac1b7000],
  [0x00000000, 0x01b49f2b, 0x968fef26, 0x6f83cf43],
  [0x00000000, 0x05fd9676, 0x2d5f0d86, 0x39703fdf],
  [0x00000000, 0x03f70c11, 0x862c1e66, 0x62bea584],
  [0x00000000, 0x05033659, 0x7f6d7e4f, 0xa9332093],
  [0x00000000, 0x05d91b92, 0xd5e23e62, 0xfa662669],
  [0x00000000, 0x06f6cedd, 0x1df72062, 0xcdab04da],
  [0x00000000, 0x06cd380b, 0x56329f36, 0xf66e481b],
  [0x00000000, 0x04d6a357, 0x6afb83f9, 0x4055afe2],
  [0x00000000, 0x072c90e3, 0xbc112c39, 0x8b6be9e1],
  [0x00000000, 0x0278a6d4, 0x121545c3, 0x6e5399a9],
  [0x00000000, 0x045c5a83, 0xd6a33ea2, 0x20efbb87],
  [0x00000000, 0x011418e4, 0xe788b4a3, 0x3d6825b4],
  [0x00000000, 0x0109dc1c, 0x7f1572a6, 0x1c7738c0],
  [0x00000000, 0x02ec935b, 0x6eb8f842, 0x8c0d2709],
  [0x00000000, 0x03355bce, 0xa594f737, 0x34a84f2b],
  [0x00000000, 0x04ac0a43, 0x416ba451, 0xc6eb45d5],
  [0x00000000, 0x05c67010, 0x67834e19, 0x5391d58a],
  [0x00000000, 0x07a198eb, 0x6a30b03f, 0x4aba93a3],
  [0x00000000, 0x036d11dd, 0x2125cacb, 0x099e7ce4],
  [0x00000000, 0x0531b5e5, 0xe3d9862f, 0xdf5733ff],
  [0x00000000, 0x02e586c3, 0x503efb2a, 0x54844d10],
  [0x00000000, 0x0788f883, 0x4243c07e, 0x4f66ec05],
  [0x00000000, 0x00fdda9b, 0x27dc6964, 0xeb986add],
  [0x00000000, 0x07e5c35e, 0x3852864e, 0x8152e81a],
  [0x00000000, 0x0529a219, 0x814f560a, 0xf99171a6],
  [0x00000000, 0x064c4ece, 0x3e1e9dc6, 0x2aeba898],
  [0x00000000, 0x03dd9c59, 0x780c36a3, 0x321d74b1],
  [0x00000000, 0x0132275d, 0x6f5a25ca, 0x33e8fa16],
  [0x00000000, 0x03046642, 0xbaca5fdd, 0xaaeb4b00]
];

function parity32(value: number): number {
  let bits = value >>> 0;
  bits ^= bits >>> 16;
  bits ^= bits >>> 8;
  bits ^= bits >>> 4;
  bits ^= bits >>> 2;
  bits ^= bits >>> 1;
  return bits & 1;
}

/**
 * FT8/FT4 LDPC(174,91) systematic encoder and parity-check verifier.
 *
 * <p>The 91-bit message (77-bit payload plus 14-bit CRC) is followed by 83 parity bits generated
 * from the standard FT8/FT4 generator matrix. The sparse parity-check matrix (83 rows, 6 or 7 bits
 * per row) verifies every codeword by requiring each row XOR to zero. Tables follow the WSJT-X
 * FT8/FT4 LDPC definitions.
 */
export class Ft8Ldpc {
  /** Number of systematic message bits. */
  public static readonly MESSAGE_BITS = MESSAGE_BITS_VALUE;
  /** Number of generated parity bits. */
  public static readonly PARITY_BITS = PARITY_BITS_VALUE;
  /** Total codeword bits (message plus parity). */
  public static readonly CODEWORD_BITS = CODEWORD_BITS_VALUE;

  private constructor() {}

  /** Generates the 83 parity bits for a 91-bit message. */
  public static parityBits(
    messageBits: ArrayLike<boolean> | null | undefined
  ): boolean[] {
    validateMessage(messageBits);
    const message = messageBits as ArrayLike<boolean>;
    let highLow = 0;
    let lowHigh = 0;
    let lowLow = 0;
    for (let bit = 0; bit < MESSAGE_BITS_VALUE; bit++) {
      if (!message[bit]) continue;
      const position = MESSAGE_BITS_VALUE - 1 - bit;
      if (position >= 64) {
        highLow = (highLow | (1 << (position - 64))) >>> 0;
      } else if (position >= 32) {
        lowHigh = (lowHigh | (1 << (position - 32))) >>> 0;
      } else {
        lowLow = (lowLow | (1 << position)) >>> 0;
      }
    }
    const parity: boolean[] = [];
    for (let row = 0; row < PARITY_BITS_VALUE; row++) {
      const generator = GENERATOR[row];
      const combined =
        (highLow & generator[1]) ^
        (lowHigh & generator[2]) ^
        (lowLow & generator[3]);
      parity.push(parity32(combined) !== 0);
    }
    return parity;
  }

  /** Encodes a 91-bit message into a 174-bit systematic LDPC codeword. */
  public static encode(
    messageBits: ArrayLike<boolean> | null | undefined
  ): boolean[] {
    const parity = Ft8Ldpc.parityBits(messageBits);
    const message = messageBits as ArrayLike<boolean>;
    const codeword: boolean[] = [];
    for (let bit = 0; bit < MESSAGE_BITS_VALUE; bit++) {
      codeword.push(message[bit]);
    }
    for (let bit = 0; bit < PARITY_BITS_VALUE; bit++) {
      codeword.push(parity[bit]);
    }
    return codeword;
  }

  /** Verifies all sparse parity-check rows of a 174-bit codeword. */
  public static verify(codewordBits: ArrayLike<boolean> | null | undefined): boolean {
    if (
      codewordBits === null ||
      codewordBits === undefined ||
      codewordBits.length !== CODEWORD_BITS_VALUE
    ) {
      throw new InvalidArgumentError("FT8 codeword must contain 174 bits.");
    }
    for (let rowIndex = 0; rowIndex < ROW_BITS.length; rowIndex++) {
      const row = ROW_BITS[rowIndex];
      let parity = false;
      for (let index = 0; index < row.length; index++) {
        if (codewordBits[row[index]]) parity = !parity;
      }
      if (parity) return false;
    }
    return true;
  }
}

function validateMessage(messageBits: ArrayLike<boolean> | null | undefined): void {
  if (
    messageBits === null ||
    messageBits === undefined ||
    messageBits.length !== MESSAGE_BITS_VALUE
  ) {
    throw new InvalidArgumentError("FT8 LDPC message must contain 91 bits.");
  }
}

export default Ft8Ldpc;
