/**
 * Pure lossless uncompressed Baseline TIFF encoder (RGBA / RGB) with accurate DPI resolution IFD tags,
 * plus PNG pHYs chunk DPI injector so exported PNGs and TIFFs store exact target DPI metadata.
 */

export function encodeRgbaToTiff(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  dpi = 300
): Uint8Array {
  const numEntries = 13;
  const headerSize = 8;
  const ifdSize = 2 + numEntries * 12 + 4;
  // Extra data block: BitsPerSample (4 * 2 bytes = 8), XResolution (8 bytes), YResolution (8 bytes)
  const bitsOffset = headerSize + ifdSize;
  const xResOffset = bitsOffset + 8;
  const yResOffset = xResOffset + 8;
  const pixelOffset = yResOffset + 8;
  const stripByteCount = width * height * 4;
  const totalSize = pixelOffset + stripByteCount;

  const buf = new ArrayBuffer(totalSize);
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);

  // TIFF Header (Little-Endian 'II', magic 42, IFD offset = 8)
  view.setUint8(0, 0x49);
  view.setUint8(1, 0x49);
  view.setUint16(2, 42, true);
  view.setUint32(4, headerSize, true);

  let pos = headerSize;
  view.setUint16(pos, numEntries, true);
  pos += 2;

  const writeTag = (tag: number, type: number, count: number, valueOrOffset: number) => {
    view.setUint16(pos, tag, true);
    view.setUint16(pos + 2, type, true);
    view.setUint32(pos + 4, count, true);
    view.setUint32(pos + 8, valueOrOffset, true);
    pos += 12;
  };

  // Type IDs: 3 = SHORT (2 bytes), 4 = LONG (4 bytes), 5 = RATIONAL (8 bytes)
  // Tags MUST be sorted in ascending order per TIFF 6.0 spec!
  writeTag(256, 4, 1, width); // ImageWidth
  writeTag(257, 4, 1, height); // ImageLength
  writeTag(258, 3, 4, bitsOffset); // BitsPerSample [8,8,8,8]
  writeTag(259, 3, 1, 1); // Compression = 1 (None / Lossless)
  writeTag(262, 3, 1, 2); // PhotometricInterpretation = 2 (RGB)
  writeTag(273, 4, 1, pixelOffset); // StripOffsets
  writeTag(277, 3, 1, 4); // SamplesPerPixel = 4 (RGBA)
  writeTag(278, 4, 1, height); // RowsPerStrip
  writeTag(279, 4, 1, stripByteCount); // StripByteCounts
  writeTag(282, 5, 1, xResOffset); // XResolution
  writeTag(283, 5, 1, yResOffset); // YResolution
  writeTag(296, 3, 1, 2); // ResolutionUnit = 2 (Inch)
  writeTag(338, 3, 1, 2); // ExtraSamples = 2 (Unassociated Alpha)

  // Next IFD offset = 0
  view.setUint32(pos, 0, true);

  // BitsPerSample values: 8, 8, 8, 8
  view.setUint16(bitsOffset, 8, true);
  view.setUint16(bitsOffset + 2, 8, true);
  view.setUint16(bitsOffset + 4, 8, true);
  view.setUint16(bitsOffset + 6, 8, true);

  // XResolution & YResolution (RATIONAL = numerator / denominator)
  const safeDpi = Math.max(1, Math.round(dpi));
  view.setUint32(xResOffset, safeDpi, true);
  view.setUint32(xResOffset + 4, 1, true);
  view.setUint32(yResOffset, safeDpi, true);
  view.setUint32(yResOffset + 4, 1, true);

  // Copy RGBA pixels
  bytes.set(rgba, pixelOffset);
  return bytes;
}

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    c = crcTable[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * Injects a pHYs chunk immediately after IHDR in a PNG byte buffer so the exported PNG
 * embeds the exact DPI (pixels per meter = round(dpi / 0.0254)).
 */
export function injectPngDpi(pngBytes: Uint8Array, dpi: number): Uint8Array {
  // Verify PNG signature (8 bytes) + IHDR chunk (25 bytes)
  if (pngBytes.length < 33 || pngBytes[0] !== 0x89 || pngBytes[1] !== 0x50) {
    return pngBytes;
  }
  const ppm = Math.max(1, Math.round(dpi / 0.0254));
  // pHYs chunk: 4B len (9) + 4B type ('pHYs') + 9B data + 4B crc = 21 bytes
  const phys = new Uint8Array(21);
  const view = new DataView(phys.buffer);
  view.setUint32(0, 9, false); // length = 9
  phys[4] = 0x70; // p
  phys[5] = 0x48; // H
  phys[6] = 0x59; // Y
  phys[7] = 0x73; // s
  view.setUint32(8, ppm, false); // X pixels per unit
  view.setUint32(12, ppm, false); // Y pixels per unit
  phys[16] = 1; // unit = meter
  const crc = crc32(phys.subarray(4, 17));
  view.setUint32(17, crc, false);

  const insertPos = 33; // Right after 8-byte PNG signature + 25-byte IHDR
  const out = new Uint8Array(pngBytes.length + phys.length);
  out.set(pngBytes.subarray(0, insertPos), 0);
  out.set(phys, insertPos);
  out.set(pngBytes.subarray(insertPos), insertPos + phys.length);
  return out;
}
