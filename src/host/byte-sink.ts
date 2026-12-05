// Collects bytes in blocks of its own.

/** The bytes of a block that a sink allocates at most. */
const blockBytes = 64 * 1024

/**
 * Creates a sink that copies the bytes written to it into blocks of its own, keeping the first `maxBytes`.
 *
 * Copying lets the writer's buffers go, such as the chunks of a child process's output that the sink keeps a part of, and blocks keep many small writes from holding a buffer each.
 */
export function createByteSink(maxBytes = Infinity) {
  const blocks: Buffer[] = []
  let size = 0
  // The bytes of the last block in use.
  let used = 0
  return {
    /** The bytes kept. */
    get size() {
      return size
    },
    /** Copies `bytes` into the sink, as far as they fit in `maxBytes`. */
    write(bytes: Buffer) {
      const end = Math.min(bytes.length, maxBytes - size)
      let offset = 0
      while (offset < end) {
        let block = blocks.at(-1)
        if (block === undefined || used === block.length) {
          block = Buffer.allocUnsafe(Math.min(blockBytes, maxBytes - size))
          blocks.push(block)
          used = 0
        }
        const copied = bytes.copy(block, used, offset, end)
        used += copied
        offset += copied
        size += copied
      }
    },
    /** Returns the kept bytes as one buffer. */
    toBuffer() {
      return Buffer.concat(blocks, size)
    },
  }
}
