// @ts-nocheck
import { Bit, ByteArrayBitInputStream, ByteArrayBitOutputStream, VERSION } from "../dist/esm/index.js";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

check(/^\d+\.\d+\.\d+$/.test(VERSION), "semver version");
const output = new ByteArrayBitOutputStream();
output.writeBits([Bit.TRUE, Bit.FALSE, Bit.TRUE, Bit.TRUE]);
const input = new ByteArrayBitInputStream(output.toBytes());
check(input.readBit() === Bit.TRUE, "first bit");
check(input.readBit() === Bit.FALSE, "second bit");
check(input.readBit() === Bit.TRUE, "third bit");
check(input.readBit() === Bit.TRUE, "fourth bit");
console.log("runtime-smoke OK " + VERSION);
