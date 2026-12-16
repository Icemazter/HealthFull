import { convertAmount, estimateDensity } from '@/utils/units';

describe('convertAmount', () => {
  it('converts between volume units without density', () => {
    expect(convertAmount('1', 'dl', 'ml')).toBe('100');
    expect(convertAmount('3', 'tsp', 'tbsp')).toBe('1');
    expect(convertAmount('30', 'ml', 'tbsp')).toBe('2');
  });

  it('uses density for volume <-> weight', () => {
    expect(convertAmount('1', 'tbsp', 'g', 'Olive oil')).toBe('13.8'); // 15 ml * 0.92
    expect(convertAmount('1', 'tbsp', 'g', 'Honung')).toBe('21.3'); // 15 * 1.42
    expect(convertAmount('100', 'g', 'ml', 'Water')).toBe('96.2'); // drinks 1.04
    expect(convertAmount('1', 'dl', 'g', 'Havregryn')).toBe('47');
  });

  it('round-trips g -> tbsp -> g', () => {
    const tbsp = convertAmount('60', 'g', 'tbsp', 'Protein bar');
    expect(convertAmount(tbsp, 'tbsp', 'g', 'Protein bar')).toBe('60');
  });

  it('leaves invalid input alone', () => {
    expect(convertAmount('', 'g', 'ml')).toBe('');
    expect(convertAmount('abc', 'g', 'ml')).toBe('abc');
  });
});

describe('estimateDensity', () => {
  it('recognises milk before oats (havremjölk)', () => {
    expect(estimateDensity('Havremjölk')).toBe(1.03);
    expect(estimateDensity('Havregryn')).toBe(0.47);
  });
  it('does not treat vegetables as oil', () => {
    expect(estimateDensity('Vegetable soup')).not.toBe(0.92);
    expect(estimateDensity('Vegetable oil')).toBe(0.92);
  });
});
