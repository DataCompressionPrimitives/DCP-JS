import { InvalidArgumentError } from "../errors.js";
import { isIntegerNumber } from "./graphics_support.js";

/** Mutual-exclusion validation and enforcement for blendshape bitmasks. */
export class BlendshapeMask {
  private static readonly MASK_BITS = 32;
  private static readonly MAXIMUM_BLENDSHAPE_COUNT = BlendshapeMask.MASK_BITS - 1;

  private constructor() {}

  private static validate(
    mask: number,
    exclusiveGroups: ArrayLike<ArrayLike<number> | null | undefined> | null | undefined
  ): void {
    if (!isIntegerNumber(mask) || mask < 0 || mask > 2147483647) {
      throw new InvalidArgumentError("Mask must be non-negative.");
    }
    if (exclusiveGroups === null || exclusiveGroups === undefined) {
      throw new InvalidArgumentError("Exclusive groups must not be null.");
    }
    for (let groupIndex = 0; groupIndex < exclusiveGroups.length; groupIndex++) {
      const group = exclusiveGroups[groupIndex];
      if (group === null || group === undefined || group.length === 0) {
        throw new InvalidArgumentError("Exclusive group must be non-empty.");
      }
      const seen: boolean[] = [];
      for (let index = 0; index < group.length; index++) {
        const blendshapeIndex = group[index];
        if (
          !isIntegerNumber(blendshapeIndex) ||
          blendshapeIndex < 0 ||
          blendshapeIndex >= BlendshapeMask.MAXIMUM_BLENDSHAPE_COUNT
        ) {
          throw new InvalidArgumentError(
            "Blendshape index out of range: " + blendshapeIndex
          );
        }
        if (seen[blendshapeIndex]) {
          throw new InvalidArgumentError(
            "Duplicate index in exclusive group: " + blendshapeIndex
          );
        }
        seen[blendshapeIndex] = true;
      }
    }
  }

  /** Reports whether no mutual-exclusion group has more than one active blendshape. */
  public static isValid(
    mask: number,
    exclusiveGroups: ArrayLike<ArrayLike<number> | null | undefined> | null | undefined
  ): boolean {
    BlendshapeMask.validate(mask, exclusiveGroups);
    const groups = exclusiveGroups as ArrayLike<ArrayLike<number>>;
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      const group = groups[groupIndex];
      let active = 0;
      for (let index = 0; index < group.length; index++) {
        if ((mask & (1 << group[index])) !== 0) active++;
      }
      if (active > 1) return false;
    }
    return true;
  }

  /** Clears conflicting higher-index blendshapes within each mutual-exclusion group. */
  public static enforce(
    mask: number,
    exclusiveGroups: ArrayLike<ArrayLike<number> | null | undefined> | null | undefined
  ): number {
    BlendshapeMask.validate(mask, exclusiveGroups);
    const groups = exclusiveGroups as ArrayLike<ArrayLike<number>>;
    let result = mask;
    for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
      const group = groups[groupIndex];
      let selected = -1;
      for (let index = 0; index < group.length; index++) {
        const blendshapeIndex = group[index];
        if ((result & (1 << blendshapeIndex)) !== 0) {
          if (selected === -1) {
            selected = blendshapeIndex;
          } else {
            result &= ~(1 << blendshapeIndex);
          }
        }
      }
    }
    return result;
  }

  /** Combines two masks and enforces mutual exclusion within each group. */
  public static combine(
    firstMask: number,
    secondMask: number,
    exclusiveGroups: ArrayLike<ArrayLike<number> | null | undefined> | null | undefined
  ): number {
    if (firstMask < 0 || secondMask < 0) {
      throw new InvalidArgumentError("Masks must be non-negative.");
    }
    return BlendshapeMask.enforce(firstMask | secondMask, exclusiveGroups);
  }
}

export default BlendshapeMask;
