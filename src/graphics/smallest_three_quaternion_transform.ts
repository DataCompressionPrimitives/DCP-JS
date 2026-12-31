import { BitInputStream } from "../io/bit_input_stream.js";
import { BitOutputStream } from "../io/bit_output_stream.js";
import type { BitStreamTransform } from "../transform/bit_stream_transform.js";
import { GraphicsTransformStreamSupport } from "./graphics_transform_stream_support.js";
import { SmallestThreeQuaternion } from "./smallest_three_quaternion.js";

/** Streaming transform between float quaternions and smallest-three packed integers. */
export class SmallestThreeQuaternionTransform
  implements BitStreamTransform<number | null | undefined>
{
  constructor() {}

  /** Packs each of the hinted number of quaternion float quadruples. */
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
      const w = GraphicsTransformStreamSupport.readFloat(input);
      GraphicsTransformStreamSupport.writeInt(output, SmallestThreeQuaternion.pack(x, y, z, w));
    }
  }

  /** Unpacks each of the hinted number of packed quaternions to float quadruples. */
  public inverse(
    output: BitOutputStream,
    input: BitInputStream,
    hint: number | null | undefined
  ): void {
    const count = GraphicsTransformStreamSupport.checkedCount(hint, output, input);
    for (let index = 0; index < count; index++) {
      const packed = GraphicsTransformStreamSupport.readInt(input);
      const quaternion = SmallestThreeQuaternion.unpack(packed);
      for (let component = 0; component < quaternion.length; component++) {
        GraphicsTransformStreamSupport.writeFloat(output, quaternion[component]);
      }
    }
  }
}

export default SmallestThreeQuaternionTransform;
