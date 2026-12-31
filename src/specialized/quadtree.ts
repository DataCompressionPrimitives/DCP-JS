import { InvalidArgumentError } from "../errors.js";

type BlockPredicate = (block: Quadtree.Block) => boolean;

/** Generic square quadtree partitioner for image/video block layouts. */
export class Quadtree {
  private constructor() {}

  /** Partitions an image into square blocks, splitting blocks accepted by the predicate. */
  public static partition(
    width: number,
    height: number,
    minimumBlockSize: number,
    maximumBlockSize: number,
    splitPredicate: BlockPredicate | null | undefined
  ): Quadtree.Block[] {
    if (width <= 0 || height <= 0 || minimumBlockSize < 1 ||
        maximumBlockSize < minimumBlockSize) {
      throw new InvalidArgumentError("Invalid quadtree dimensions.");
    }
    if (!Quadtree.isPowerOfTwo(minimumBlockSize) || !Quadtree.isPowerOfTwo(maximumBlockSize)) {
      throw new InvalidArgumentError("Quadtree block sizes must be powers of two.");
    }
    if (width % maximumBlockSize !== 0 || height % maximumBlockSize !== 0 ||
        maximumBlockSize % minimumBlockSize !== 0) {
      throw new InvalidArgumentError("Quadtree image dimensions must align to block sizes.");
    }
    if (splitPredicate === null || splitPredicate === undefined) {
      throw new InvalidArgumentError("Split predicate must not be null.");
    }
    const predicate = splitPredicate;
    const blocks: Quadtree.Block[] = [];
    for (let y = 0; y < height; y += maximumBlockSize) {
      for (let x = 0; x < width; x += maximumBlockSize) {
        Quadtree.split(
          new Quadtree.Block(x, y, maximumBlockSize),
          minimumBlockSize,
          predicate,
          blocks
        );
      }
    }
    return blocks;
  }

  private static split(
    block: Quadtree.Block,
    minimumBlockSize: number,
    splitPredicate: BlockPredicate,
    blocks: Quadtree.Block[]
  ): void {
    if (block.size > minimumBlockSize && splitPredicate(block)) {
      const half = block.size / 2;
      Quadtree.split(new Quadtree.Block(block.x, block.y, half), minimumBlockSize, splitPredicate, blocks);
      Quadtree.split(new Quadtree.Block(block.x + half, block.y, half), minimumBlockSize, splitPredicate, blocks);
      Quadtree.split(new Quadtree.Block(block.x, block.y + half, half), minimumBlockSize, splitPredicate, blocks);
      Quadtree.split(
        new Quadtree.Block(block.x + half, block.y + half, half),
        minimumBlockSize,
        splitPredicate,
        blocks
      );
    } else {
      blocks.push(block);
    }
  }

  private static isPowerOfTwo(value: number): boolean {
    return value > 0 && (value & (value - 1)) === 0;
  }
}

export namespace Quadtree {
  /** Square block descriptor in pixel coordinates. */
  export class Block {
    public readonly x: number;
    public readonly y: number;
    public readonly size: number;

    constructor(x: number, y: number, size: number) {
      this.x = x;
      this.y = y;
      this.size = size;
    }
  }
}

export default Quadtree;
