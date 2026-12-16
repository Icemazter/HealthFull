import { fitWithin } from '@/utils/image-resize';

describe('fitWithin', () => {
  it('scales a landscape photo so the width is the cap', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1280, height: 960 });
  });
  it('scales a portrait photo so the height is the cap', () => {
    expect(fitWithin(3024, 4032)).toEqual({ width: 960, height: 1280 });
  });
  it('never upscales', () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(1280, 1280)).toEqual({ width: 1280, height: 1280 });
  });
  it('keeps at least one pixel on extreme aspect ratios', () => {
    expect(fitWithin(10000, 2)).toEqual({ width: 1280, height: 1 });
  });
  it('handles bad input', () => {
    expect(fitWithin(0, 100)).toEqual({ width: 0, height: 0 });
  });
});
