/**
 * E2E: "Scan from photo" on the scan screen (web). Needs the dev server
 * (`npx expo start --web --port 8081`), Python with Pillow, and for the live
 * comparison nothing else: Chromium runs WITHOUT camera flags so the live camera
 * is unavailable. Usage: BASE_URL=http://localhost:8084 node e2e/scan-photo.e2e.js
 * Set SHOTS_DIR to also save screenshots.
 */
const { chromium, devices } = require('playwright');
const assert = require('assert');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const BASE = process.env.BASE_URL || 'http://localhost:8081';
const SHOTS = process.env.SHOTS_DIR;
const step = (m) => console.log(`✔ ${m}`);

const PY = `
import sys
from PIL import Image, ImageDraw, ImageFilter
import random
L=["0001101","0011001","0010011","0111101","0100011","0110001","0101111","0111011","0110111","0001011"]
G=["0100111","0110011","0011011","0100001","0011101","0111001","0000101","0010001","0001001","0010111"]
R=["1110010","1100110","1101100","1000010","1011100","1001110","1010000","1000100","1001000","1110100"]
P=["LLLLLL","LLGLGG","LLGGLG","LLGGGL","LGLLGG","LGGLLG","LGGGLL","LGLGLG","LGLGGL","LGGLGL"]
d12="731000000001"
s=sum(int(c)*(3 if i%2 else 1) for i,c in enumerate(d12)); d=d12+str((10-s%10)%10)
bits="101"+"".join((L if p=="L" else G)[int(c)] for p,c in zip(P[int(d[0])],d[1:7]))+"01010"+"".join(R[int(c)] for c in d[7:])+"101"
out=sys.argv[1]
def scene(draw_code):
    random.seed(3)
    img=Image.new("RGB",(3000,2000),(196,178,150)); dr=ImageDraw.Draw(img)
    for _ in range(60):
        x,y=random.randint(0,2800),random.randint(0,1800)
        dr.rectangle([x,y,x+random.randint(40,300),y+random.randint(40,200)],fill=tuple(random.randint(120,230) for _ in range(3)))
    if draw_code:
        m=9; w=len(bits)*m; x0=1000; y0=700
        dr.rectangle([x0-60,y0-60,x0+w+60,y0+500],fill="white")
        for i,b in enumerate(bits):
            if b=="1": dr.rectangle([x0+i*m,y0,x0+i*m+m-1,y0+400],fill="black")
    return img.filter(ImageFilter.GaussianBlur(1.2))
scene(True).save(out+"/ean.jpg",quality=90)
scene(True).rotate(90,expand=True).save(out+"/ean-rot.jpg",quality=90)
scene(False).save(out+"/none.jpg",quality=90)
`;

const product = {
  status: 1,
  product: {
    product_name: 'Test Protein Bar', brands: 'Acme,Other', serving_quantity: '30', categories_tags: ['en:snacks'],
    nutriments: { 'energy-kj_100g': 1674, proteins_100g: 30, carbohydrates_100g: 40, fat_100g: 10, fiber_100g: 5, proteins: 9 },
  },
};

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanphoto-'));
  execFileSync('python3', ['-I', '-c', PY, dir]);
  step('generated 3000x2000 test photos');

  const browser = await chromium.launch(); // no camera flags: live camera is unavailable
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 2, acceptDownloads: true });
  const page = await ctx.newPage();
  const lookups = [];
  await page.route('**/world.openfoodfacts.org/**', (route) => {
    lookups.push(route.request().url());
    route.fulfill({ contentType: 'application/json', body: JSON.stringify(product) });
  });
  page.on('dialog', (d) => d.accept());

  await page.goto(BASE + '/');
  await page.evaluate(() => localStorage.clear());
  await page.goto(BASE + '/scan');
  const btn = page.getByText('📷 Scan from photo');
  await btn.waitFor({ timeout: 30000 });
  step('"Scan from photo" is visible with no camera');

  // Primary (accent filled) when the camera isn't usable
  const bg = await btn.evaluate((el) => getComputedStyle(el.parentElement).backgroundColor);
  assert.ok(/0, 102, 204|37, 99, 235/.test(bg), `expected accent background, got ${bg}`);
  step('it is the primary (accent) action when the live camera is unavailable');

  const input = page.getByTestId('scan-photo-input');
  assert.strictEqual(await input.getAttribute('capture'), 'environment');
  assert.strictEqual(await input.getAttribute('accept'), 'image/*');

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, 'denied-light.png') });
  }

  // photo without a barcode -> friendly message
  await input.setInputFiles(path.join(dir, 'none.jpg'));
  await page.getByText("Couldn't read a barcode in that photo. Get closer and keep it sharp, or type it in.").waitFor({ timeout: 30000 });
  assert.strictEqual(lookups.length, 0);
  assert.strictEqual(await input.inputValue().catch(() => ''), '');
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'denied-nobarcode-light.png') });
  step('photo without a barcode shows the friendly message, no lookup');

  // photo with a barcode -> same product result as a live scan
  await input.setInputFiles(path.join(dir, 'ean.jpg'));
  const add = page.getByText(/^✓ Add/);
  await add.waitFor({ timeout: 30000 });
  assert.strictEqual(await add.innerText(), '✓ Add 30g · 120 kcal, 9g P');
  assert.strictEqual(lookups.length, 1);
  assert.ok(lookups[0].includes('7310000000010'));
  step('picked photo -> barcode 7310000000010 -> same product + serving as live scan');
  await add.click();
  await page.waitForTimeout(800);
  const lib = await page.evaluate(() => JSON.parse(localStorage.getItem('food_library')));
  assert.strictEqual(lib[0].barcode, '7310000000010');
  step('product remembered and logged like a live scan');

  // rotated photo decodes via the rotation retry; second scan served from library
  await page.goto(BASE + '/scan');
  await btn.waitFor({ timeout: 30000 });
  await page.getByTestId('scan-photo-input').setInputFiles(path.join(dir, 'ean-rot.jpg'));
  await page.getByText(/^✓ Add/).waitFor({ timeout: 30000 }).catch(async (e) => {
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'fail.png') });
    throw e;
  });
  assert.strictEqual(lookups.length, 1, 'known product served from library');
  step('90°-rotated photo decodes too (retry) and repeat product is offline');

  // dark screenshot
  if (SHOTS) {
    await page.evaluate(() => localStorage.setItem('dark_mode_preference', JSON.stringify('dark')));
    await page.goto(BASE + '/scan');
    await btn.waitFor({ timeout: 30000 });
    await page.screenshot({ path: path.join(SHOTS, 'denied-dark.png') });
  }

  await browser.close();
  console.log('\nAll scan-photo E2E checks passed.');
})().catch((e) => {
  console.error('✘', e.message);
  process.exit(1);
});
