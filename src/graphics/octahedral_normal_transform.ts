import { InvalidArgumentError } from "../errors.js";
import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamTransform } from "../transform/bit_stream_transform.js";
import { GraphicsTransformStreamSupport } from "./graphics_transform_stream_support.js";
import { OctahedralNormal } from "./octahedral_normal.js";

/** Streaming transform between float unit normals and packed octahedral coordinates. */
export class OctahedralNormalTransform
  implements BitStreamTransform<number | null | undefined>
{
  private readonly bits: number;

  /** Creates a transform using the default or supplied component bit count. */
  constructor(bitsPerComponent: number = OctahedralNormal.DEFAULT_BITS) {
    if (
      typeof bitsPerComponent !== "number" ||
      Math.floor(bitsPerComponent) !== bitsPerComponent ||
      bitsPerComponent < OctahedralNormal.MINIMUM_BITS ||
      bitsPerComponent > OctahedralNormal.MAXIMUM_BITS
    ) {
      throw new InvalidArgumentError(
        "Octahedral bits must be in range " +
          OctahedralNormal.MINIMUM_BITS +
          "-" +
          OctahedralNormal.MAXIMUM_BITS +
          ": " +
          bitsPerComponent
      );
    }
    this.bits = bitsPerComponent;
  }

  /** Returns the configured number of bits per component. */
  public bitsPerComponent(): number {
    return this.bits;
  }

  /** Packs each of the hinted number of normal float triples. */
  public forward(
    output: BitOutputStream,
    input: BitInputStream,
    hint: number | null | undefined
  ): void {
    const count = GraphicsTransformStreamSupport.checkedCount(hint, output, input);
    for (let index = 0; index < count; index++) {
      const x = GraphicsTransformStreamSupport.readFloat(input);
      const y = GraphicsTransformStreamSupport.readFloat(input);
      const z = GraphicsTransformStreamSupport.readFloat(input);
      GraphicsTransformStreamSupport.writeInt(
        output,
        OctahedralNormal.pack(x, y, z, this.bits)
      );
    }
  }

  /** Unpacks each of the hinted number of packed normals to float triples. */
  public inverse(
    output: BitOutputStream,
    input: BitInputStream,
    hint: number | null | undefined
  ): void {
    const count = GraphicsTransformStreamSupport.checkedCount(hint, output, input);
    for (let index = 0; index < count; index++) {
      const packed = GraphicsTransformStreamSupport.readInt(input);
      const normal = OctahedralNormal.unpack(packed, this.bits);
      for (let component = 0; component < normal.length; component++) {
        GraphicsTransformStreamSupport.writeFloat(output, normal[component]);
      }
    }
  }
}

export default OctahedralNormalTransform;
