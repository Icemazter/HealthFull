import AsyncStorage from '@react-native-async-storage/async-storage';
import { findFoodByBarcode, getFoodLibrary, rememberFood, searchFoods } from '@/utils/food-library';

const per100 = { calories: 100, protein: 10, carbs: 10, fat: 1, fiber: 1 };

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('food library', () => {
  it('dedupes by barcode and counts uses', async () => {
    await rememberFood({ name: 'Kvarg', per100, unit: 'g', barcode: '7310865004703' });
    await rememberFood({ name: 'Kvarg Vanilj', per100, unit: 'g', barcode: '7310865004703' });
    const lib = await getFoodLibrary();
    expect(lib).toHaveLength(1);
    expect(lib[0]).toMatchObject({ name: 'Kvarg Vanilj', uses: 2 });
    expect((await findFoodByBarcode('7310865004703'))?.name).toBe('Kvarg Vanilj');
    expect(await findFoodByBarcode('000')).toBeNull();
  });

  it('dedupes typed foods by name, case-insensitively', async () => {
    await rememberFood({ name: 'Crushed tomatoes', per100, unit: 'g' });
    await rememberFood({ name: 'crushed Tomatoes ', per100, unit: 'g' });
    expect(await getFoodLibrary()).toHaveLength(1);
  });

  it('attaches a barcode to a food typed in by name, without duplicates, even when saves overlap', async () => {
    await Promise.all([
      rememberFood({ name: 'Local bun', per100, unit: 'g' }),
      rememberFood({ name: 'Local bun', per100, unit: 'g', barcode: '123' }),
    ]);
    const lib = await getFoodLibrary();
    expect(lib).toHaveLength(1);
    expect(lib[0]).toMatchObject({ name: 'Local bun', barcode: '123', uses: 2 });
  });

  it('keeps different products with the same name apart when both have barcodes', async () => {
    await rememberFood({ name: 'Milk', per100, unit: 'ml', barcode: '1' });
    await rememberFood({ name: 'Milk', per100, unit: 'ml', barcode: '2' });
    expect(await getFoodLibrary()).toHaveLength(2);
  });

  it('searches every word and ranks frequent foods first', () => {
    const foods = [
      { name: 'Greek yoghurt 10%', uses: 1, lastUsed: 1 },
      { name: 'Yoghurt natural', uses: 9, lastUsed: 1 },
      { name: 'Oat milk', uses: 3, lastUsed: 1 },
    ];
    expect(searchFoods(foods, 'yog').map((f) => f.name)).toEqual(['Yoghurt natural', 'Greek yoghurt 10%']);
    expect(searchFoods(foods, 'greek yog')).toHaveLength(1);
  });
});
