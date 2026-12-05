import { describe, expect, test } from "vitest"

import { createByteSink } from "./byte-sink"

describe("createByteSink", () => {
  test("keeps a copy of the writes in order across blocks", () => {
    const sink = createByteSink()
    // Bytes that differ on each side of the 64 KiB block boundary.
    const large = Buffer.from(Array.from({ length: 100 * 1024 }, (_, index) => index % 251))
    const expected = Buffer.concat([Buffer.from("start "), large, Buffer.from(" end")])
    sink.write(Buffer.from("start "))
    sink.write(large)
    sink.write(Buffer.from(" end"))
    large.fill(0)
    expect(sink.toBuffer()).toEqual(expected)
  })

  test("keeps the first bytes up to the limit when a write crosses it", () => {
    const sink = createByteSink(5)
    sink.write(Buffer.from("abcd"))
    sink.write(Buffer.from("efgh"))
    sink.write(Buffer.from("ijkl"))
    expect({ size: sink.size, bytes: sink.toBuffer().toString() }).toEqual({
      size: 5,
      bytes: "abcde",
    })
  })
})
