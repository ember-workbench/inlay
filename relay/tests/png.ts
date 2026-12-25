// The card picture of the relay tests.

/** A PNG of 1200 x 630: the signature and the IHDR chunk are what the relay checks. */
export function png(width = 1200, height = 630): Buffer {
  const head = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(25)
  ihdr.writeUInt32BE(13, 0)
  ihdr.write('IHDR', 4, 'ascii')
  ihdr.writeUInt32BE(width, 8)
  ihdr.writeUInt32BE(height, 12)
  return Buffer.concat([head, ihdr, Buffer.alloc(40)])
}
