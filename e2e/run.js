/**
 * Runs every e2e/*.e2e.js against a production export, several at a time.
 *
 *   npm run export:web && npm run e2e            all of them
 *   npm run e2e -- scan recipes                  only files whose name matches
 *
 * Serves dist/ itself and makes the test pictures (needs Python with Pillow).
 * DIST, PORT, BASE_URL (skip the built-in server) and JOBS can be set.
 */
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');

const DIST = path.resolve(process.env.DIST || 'dist');
const JOBS = Number(process.env.JOBS) || Math.min(4, os.cpus().length);
const TIMEOUT_MS = 120_000;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.png': 'image/png', '.ics': 'text/calendar' };

/** Static files with the same fallback to index.html as vercel.json. */
function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split('?')[0]);
    const candidates = [url, `${url}.html`, `${url}/index.html`].map((p) => path.join(DIST, p));
    const file = candidates.find((f) => f.startsWith(DIST) && fs.existsSync(f) && fs.statSync(f).isFile()) || path.join(DIST, 'index.html');
    res.setHeader('content-type', TYPES[path.extname(file)] || 'application/octet-stream');
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(Number(process.env.PORT) || 0, () => resolve(server)));
}

function run(file, env) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [path.join(__dirname, file)], { env, timeout: TIMEOUT_MS });
    let output = '';
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    child.on('close', (code) => {
      const ok = code === 0;
      console.log(`${ok ? '✔' : '✘'} ${file} (${((Date.now() - started) / 1000).toFixed(1)} s)`);
      if (!ok) console.log(output.replace(/^/gm, '    '));
      resolve(ok);
    });
  });
}

(async () => {
  const wanted = process.argv.slice(2);
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.e2e.js') && (!wanted.length || wanted.some((w) => f.includes(w))));
  if (!files.length) throw new Error(`No e2e test matches ${wanted.join(', ')}`);

  let server;
  let base = process.env.BASE_URL;
  if (!base) {
    if (!fs.existsSync(path.join(DIST, 'index.html'))) throw new Error(`No web export in ${DIST}: run npm run export:web first`);
    server = await serve();
    base = `http://localhost:${server.address().port}`;
  }

  const fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'healthfull-e2e-'));
  execFileSync('python3', [path.join(__dirname, 'make-fixtures.py'), fixtures], { stdio: 'inherit' });
  const env = {
    ...process.env,
    BASE_URL: base,
    BARCODE_Y4M: path.join(fixtures, 'barcode.y4m'),
    MEAL_PNG: path.join(fixtures, 'meal.png'),
  };

  const queue = [...files];
  const failed = [];
  await Promise.all(
    Array.from({ length: Math.min(JOBS, files.length) }, async () => {
      for (let file = queue.shift(); file; file = queue.shift()) if (!(await run(file, env))) failed.push(file);
    }),
  );
  server?.close();
  fs.rmSync(fixtures, { recursive: true, force: true });
  console.log(failed.length ? `\n${failed.length} of ${files.length} failed: ${failed.join(', ')}` : `\nAll ${files.length} passed`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
