/**
 * AI features (natural-language logging, photo analysis, meal suggestions)
 * with Google Gemini. The key is the user's own and stays on the device;
 * requests go straight from the phone to Google.
 */

export interface ParsedFoodEntry {
  name: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  mealType?: 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack';
}

/** The user's Gemini API key */
export type AiAuth = string;

const FOOD_SYSTEM_PROMPT = `You are a precise nutrition expert. When given a description of food consumed, extract each distinct food item and return a JSON array.

Each item must have these exact fields:
- name: string (concise food name)
- calories: number (kcal, realistic estimate)
- protein: number (grams)
- carbs: number (grams, total carbohydrates)
- fat: number (grams)
- fiber: number (grams)
- mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack" (infer from context or default to "Snack")

Respond ONLY with a valid JSON array, no markdown, no explanation.
Example: [{"name":"2 scrambled eggs","calories":182,"protein":12,"carbs":2,"fat":14,"fiber":0,"mealType":"Breakfast"}]`;

const PHOTO_SYSTEM_PROMPT = `You are a precise nutrition expert. Analyze the food in this image and identify all visible food items. Return a JSON array of each distinct food item.

Estimate portions from visual cues (plate and cutlery size, packaging, hands). If a nutrition label is visible, use its values.

Each item must have these exact fields:
- name: string (concise food name with estimated portion, e.g. "Grilled chicken breast ~150g")
- calories: number (kcal, realistic estimate)
- protein: number (grams)
- carbs: number (grams, total carbohydrates)
- fat: number (grams)
- fiber: number (grams)
- mealType: "Breakfast" | "Lunch" | "Dinner" | "Snack" (infer from context or default to "Snack")

Respond ONLY with a valid JSON array, no markdown, no explanation. If there is no food in the image, respond with [].`;

const MACRO_SUGGESTION_PROMPT = `You are a nutrition expert. Given remaining macro targets for the day, suggest a single realistic meal or snack that closely fits those targets.

Return a JSON object with:
- suggestion: string (human-friendly description, e.g. "Greek yogurt with almonds and berries")
- explanation: string (1 sentence why it fits)
- items: array of food entries, each with: name, calories, protein, carbs, fat, fiber, mealType

The combined macros of all items should stay within 10% of the targets.
Respond ONLY with valid JSON, no markdown.`;

type Part = { text: string } | { image: { mimeType: string; base64: string } };

// ---------------------------------------------------------------- Gemini ---

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
export const GEMINI_FALLBACK_MODEL = 'gemini-2.5-flash';
let geminiModelCache: { key: string; model: string } | null = null;

/**
 * Newest stable "flash" model the key can use: fast, cheap and on the free
 * tier. Chosen from the key's model list so it keeps working as Google
 * retires models.
 */
export function pickGeminiModel(models: { name: string; supportedGenerationMethods?: string[] }[]): string | null {
  const usable = models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''));
  const version = (n: string) => Number(n.match(/^gemini-(\d+(?:\.\d+)?)-/)?.[1] ?? 0);
  const stable = usable.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => version(b) - version(a));
  if (stable.length) return stable[0];
  const anyFlash = usable
    .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !/lite|image|tts|audio|live|thinking|exp/.test(n))
    .sort((a, b) => version(b) - version(a));
  return anyFlash[0] ?? null;
}

async function geminiError(response: Response): Promise<Error> {
  const body = await response.json().catch(() => ({}));
  const msg: string = (body as any)?.error?.message ?? '';
  if (response.status === 429) return new Error('Gemini limit reached for now. Try again in a minute.');
  if (/API key not valid|API_KEY_INVALID/i.test(msg) || response.status === 401 || response.status === 403)
    return new Error('Gemini says this API key is not valid. Check it in Goals → AI Settings.');
  return new Error(msg || `Gemini error ${response.status}`);
}

/** Check a key and find the model to use. Throws a readable error. */
export async function checkGeminiKey(key: string): Promise<string> {
  const response = await fetch(`${GEMINI_BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!response.ok) throw await geminiError(response);
  const data = await response.json();
  const model = pickGeminiModel(data.models ?? []) ?? GEMINI_FALLBACK_MODEL;
  geminiModelCache = { key, model };
  return model;
}

async function geminiModel(key: string): Promise<string> {
  if (geminiModelCache?.key === key) return geminiModelCache.model;
  try {
    return await checkGeminiKey(key);
  } catch {
    return GEMINI_FALLBACK_MODEL; // let the real request report the problem
  }
}

async function callGemini(key: string, system: string, parts: Part[]): Promise<string> {
  const model = await geminiModel(key);
  const response = await fetch(`${GEMINI_BASE}/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [
        {
          role: 'user',
          parts: parts.map((p) =>
            'text' in p ? { text: p.text } : { inline_data: { mime_type: p.image.mimeType, data: p.image.base64 } },
          ),
        },
      ],
      generationConfig: { temperature: 0.2, responseMimeType: 'application/json', maxOutputTokens: 8192 },
    }),
  });
  if (!response.ok) throw await geminiError(response);
  const data = await response.json();
  const candidate = data.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((p: any) => typeof p.text === 'string' && !p.thought)
    .map((p: any) => p.text)
    .join('');
  if (!text) {
    const reason = candidate?.finishReason ?? data.promptFeedback?.blockReason;
    throw new Error(reason === 'SAFETY' ? 'Gemini declined to analyse this.' : 'Gemini returned no answer. Try again.');
  }
  return text;
}

// ---------------------------------------------------------------- shared ---

async function ask(key: AiAuth, system: string, parts: Part[]): Promise<string> {
  return callGemini(key.trim(), system, parts);
}

export function parseJsonResponse<T>(raw: string): T {
  const cleaned = raw.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Pull the first JSON array/object out of surrounding text
    const m = cleaned.match(/[[{][\s\S]*[\]}]/);
    if (m) return JSON.parse(m[0]) as T;
    throw new Error('The AI answer could not be read. Try again.');
  }
}

const num = (v: unknown) => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : 0;
};
const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'] as const;

/** Keep only well-formed entries with sane numbers. */
export function cleanEntries(raw: unknown): ParsedFoodEntry[] {
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' && Array.isArray((raw as any).items) ? (raw as any).items : [];
  return list
    .filter((e: any) => e && typeof e.name === 'string' && e.name.trim())
    .map((e: any) => ({
      name: e.name.trim().slice(0, 120),
      calories: Math.round(num(e.calories)),
      protein: num(e.protein),
      carbs: num(e.carbs),
      fat: num(e.fat),
      fiber: num(e.fiber),
      mealType: MEALS.includes(e.mealType) ? e.mealType : 'Snack',
    }));
}

/** "I had two scrambled eggs and a slice of toast with butter" → entries */
export async function parseNaturalLanguageFood(text: string, auth: AiAuth): Promise<ParsedFoodEntry[]> {
  return cleanEntries(parseJsonResponse(await ask(auth, FOOD_SYSTEM_PROMPT, [{ text }])));
}

/** Analyze a food photo (base64 JPEG/PNG) and return estimated nutrition. */
export async function analyzePhotoFood(base64Image: string, mimeType: string, auth: AiAuth): Promise<ParsedFoodEntry[]> {
  const raw = await ask(
    auth,
    PHOTO_SYSTEM_PROMPT,
    [{ image: { mimeType, base64: base64Image } }, { text: 'Identify all food items and their estimated nutritional values.' }],
  );
  return cleanEntries(parseJsonResponse(raw));
}

/** Suggest a meal/snack that fits the remaining macro budget. */
export async function suggestMealForMacros(
  remaining: { calories: number; protein: number; carbs: number; fat: number; fiber: number },
  auth: AiAuth,
): Promise<{ suggestion: string; explanation: string; items: ParsedFoodEntry[] }> {
  const prompt = `Remaining macro targets:
- Calories: ${Math.round(remaining.calories)} kcal
- Protein: ${Math.round(remaining.protein)}g
- Carbs: ${Math.round(remaining.carbs)}g
- Fat: ${Math.round(remaining.fat)}g
- Fiber: ${Math.round(remaining.fiber)}g

Suggest a snack or small meal that fits these targets.`;
  const parsed = parseJsonResponse<any>(await ask(auth, MACRO_SUGGESTION_PROMPT, [{ text: prompt }]));
  return {
    suggestion: typeof parsed?.suggestion === 'string' ? parsed.suggestion : 'No suggestion',
    explanation: typeof parsed?.explanation === 'string' ? parsed.explanation : '',
    items: cleanEntries(parsed?.items),
  };
}
