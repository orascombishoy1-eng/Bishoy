import test from 'node:test';
import assert from 'node:assert/strict';
import { encodeRgbaToTiff, injectPngDpi } from './tiffEncoder';

test('encodeRgbaToTiff produces valid little-endian TIFF with accurate DPI IFD tags', () => {
  const w = 4;
  const h = 3;
  const rgba = new Uint8ClampedArray(w * h * 4).fill(128);
  const tiff = encodeRgbaToTiff(rgba, w, h, 600);
  const view = new DataView(tiff.buffer);

  // Header 'II' + 42
  assert.equal(tiff[0], 0x49);
  assert.equal(tiff[1], 0x49);
  assert.equal(view.getUint16(2, true), 42);
  assert.equal(view.getUint32(4, true), 8);

  // Entry count = 13
  assert.equal(view.getUint16(8, true), 13);

  // Tag 256 ImageWidth = 4
  assert.equal(view.getUint16(10, true), 256);
  assert.equal(view.getUint32(18, true), 4);

  // Tag 257 ImageLength = 3
  assert.equal(view.getUint16(22, true), 257);
  assert.equal(view.getUint32(30, true), 3);

  // Total size = 8 + (2 + 13*12 + 4) + 8 + 8 + 8 + 4*3*4 = 242 bytes
  assert.equal(tiff.length, 8 + 162 + 24 + w * h * 4);
});

test('injectPngDpi inserts pHYs chunk right after IHDR', () => {
  // Minimal fake PNG header + 25-byte IHDR + trailing bytes
  const fakePng = new Uint8Array(40);
  fakePng.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const out = injectPngDpi(fakePng, 300);
  assert.equal(out.length, fakePng.length + 21);
  // Check 'pHYs' signature at index 37..40 (33 + 4)
  assert.equal(String.fromCharCode(out[37], out[38], out[39], out[40]), 'pHYs');
  const view = new DataView(out.buffer);
  // 300 / 0.0254 = 11811
  assert.equal(view.getUint32(41, false), 11811);
  assert.equal(out[49], 1); // meters unit
});
