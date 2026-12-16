import { attemptSize, barcodePhotoAttempts } from '@/utils/image-resize';

describe('barcode photo decode attempts', () => {
  it('tries 1600px, full size, then rotated (1600px, full size)', () => {
    expect(barcodePhotoAttempts()).toEqual([
      { max: 1600, rotate: 0 },
      { max: Infinity, rotate: 0 },
      { max: 1600, rotate: 90 },
      { max: Infinity, rotate: 90 },
    ]);
  });
  it('downscales a 4032x3024 photo to 1600 on the long side', () => {
    expect(attemptSize(4032, 3024, { max: 1600, rotate: 0 })).toEqual({ width: 1600, height: 1200 });
  });
  it('keeps full size', () => {
    expect(attemptSize(4032, 3024, { max: Infinity, rotate: 0 })).toEqual({ width: 4032, height: 3024 });
  });
  it('swaps dimensions when rotated', () => {
    expect(attemptSize(4032, 3024, { max: 1600, rotate: 90 })).toEqual({ width: 1200, height: 1600 });
  });
  it('never upscales small images', () => {
    expect(attemptSize(800, 600, { max: 1600, rotate: 0 })).toEqual({ width: 800, height: 600 });
  });
});
