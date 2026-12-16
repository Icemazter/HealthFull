import {
  activeCredential,
  analyzePhotoFood,
  checkGeminiKey,
  cleanEntries,
  parseJsonResponse,
  parseNaturalLanguageFood,
  pickGeminiModel,
} from '@/utils/ai';

const KEY = 'AIzaTEST';
const models = {
  models: [
    { name: 'models/gemini-2.0-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-flash-lite', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] },
    { name: 'models/text-embedding-004', supportedGenerationMethods: ['embedContent'] },
  ],
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response;
const fail = (status: number, message: string) => ({ ok: false, status, json: async () => ({ error: { message } }) }) as unknown as Response;
const answer = (text: string) => ok({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });

afterEach(() => {
  (global as any).fetch = undefined;
});

describe('choosing the provider', () => {
  it('uses the chosen provider when its key is set, else whichever key exists', () => {
    expect(activeCredential({ provider: 'openai', geminiKey: 'g', openaiKey: 'o' })).toEqual({ provider: 'openai', key: 'o' });
    expect(activeCredential({ provider: 'openai', geminiKey: 'g', openaiKey: '' })).toEqual({ provider: 'gemini', key: 'g' });
    expect(activeCredential({ geminiKey: ' g ', openaiKey: 'o' })).toEqual({ provider: 'gemini', key: 'g' });
    expect(activeCredential({ openaiKey: 'o' })).toEqual({ provider: 'openai', key: 'o' });
    expect(activeCredential({})).toBeNull();
  });

  it('picks the newest stable flash model the key can use', () => {
    expect(pickGeminiModel(models.models)).toBe('gemini-2.5-flash');
    expect(pickGeminiModel([...models.models, { name: 'models/gemini-3.0-flash', supportedGenerationMethods: ['generateContent'] }])).toBe('gemini-3.0-flash');
    expect(pickGeminiModel([{ name: 'models/gemini-3-flash-preview', supportedGenerationMethods: ['generateContent'] }])).toBe('gemini-3-flash-preview');
    expect(pickGeminiModel([{ name: 'models/gemini-2.5-pro', supportedGenerationMethods: ['generateContent'] }])).toBeNull();
  });
});

describe('Gemini requests', () => {
  it('sends the photo inline with the key in a header and reads the JSON answer', async () => {
    const calls: { url: string; init: any }[] = [];
    (global as any).fetch = jest.fn(async (url: string, init: any) => {
      calls.push({ url, init });
      return url.includes(':generateContent')
        ? answer('[{"name":"Chicken ~150g","calories":"248","protein":46.5,"carbs":0,"fat":5.4,"fiber":0,"mealType":"Dinner"}]')
        : ok(models);
    });
    await checkGeminiKey(KEY);
    const entries = await analyzePhotoFood('QUJD', 'image/jpeg', { provider: 'gemini', key: KEY });
    expect(entries).toEqual([{ name: 'Chicken ~150g', calories: 248, protein: 46.5, carbs: 0, fat: 5.4, fiber: 0, mealType: 'Dinner' }]);
    const gen = calls.find((c) => c.url.includes(':generateContent'))!;
    expect(gen.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent');
    expect(gen.url).not.toContain(KEY);
    expect(gen.init.headers['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(gen.init.body);
    expect(body.contents[0].parts[0]).toEqual({ inline_data: { mime_type: 'image/jpeg', data: 'QUJD' } });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.systemInstruction.parts[0].text).toMatch(/nutrition expert/);
  });

  it('explains rate limits and bad keys in plain words', async () => {
    (global as any).fetch = jest.fn(async () => fail(429, 'Resource has been exhausted'));
    await expect(parseNaturalLanguageFood('2 eggs', { provider: 'gemini', key: 'k1' })).rejects.toThrow(/free limit reached/);
    (global as any).fetch = jest.fn(async () => fail(400, 'API key not valid. Please pass a valid API key.'));
    await expect(checkGeminiKey('k2')).rejects.toThrow(/not valid/);
  });

  it('skips thought parts and reports an empty answer', async () => {
    (global as any).fetch = jest.fn(async (url: string) =>
      url.includes(':generateContent')
        ? ok({ candidates: [{ content: { parts: [{ text: 'thinking…', thought: true }, { text: '[]' }] } }] })
        : ok(models),
    );
    expect(await parseNaturalLanguageFood('nothing', { provider: 'gemini', key: 'k3' })).toEqual([]);
    (global as any).fetch = jest.fn(async (url: string) =>
      url.includes(':generateContent') ? ok({ candidates: [{ finishReason: 'SAFETY' }] }) : ok(models),
    );
    await expect(parseNaturalLanguageFood('x', { provider: 'gemini', key: 'k4' })).rejects.toThrow(/declined/);
  });

  it('still supports a bare OpenAI key', async () => {
    (global as any).fetch = jest.fn(async () => ok({ choices: [{ message: { content: '[{"name":"Toast","calories":80,"protein":3,"carbs":15,"fat":1,"fiber":1}]' } }] }));
    expect(await parseNaturalLanguageFood('toast', 'sk-test')).toHaveLength(1);
    expect((global as any).fetch.mock.calls[0][0]).toBe('https://api.openai.com/v1/chat/completions');
  });
});

describe('cleaning answers', () => {
  it('keeps well-formed entries and sane numbers', () => {
    expect(
      cleanEntries([
        { name: ' Rice ', calories: 205.4, protein: '4,3', carbs: 45, fat: -2, fiber: null, mealType: 'Brunch' },
        { name: '', calories: 10 },
        null,
      ]),
    ).toEqual([{ name: 'Rice', calories: 205, protein: 4.3, carbs: 45, fat: 0, fiber: 0, mealType: 'Snack' }]);
    expect(cleanEntries({ items: [{ name: 'Egg', calories: 70 }] })).toHaveLength(1);
  });

  it('reads JSON wrapped in fences or text', () => {
    expect(parseJsonResponse('```json\n[1]\n```')).toEqual([1]);
    expect(parseJsonResponse('Here you go: [{"a":1}] enjoy')).toEqual([{ a: 1 }]);
    expect(() => parseJsonResponse('no json')).toThrow(/could not be read/);
  });
});
