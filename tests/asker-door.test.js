import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '..');
const SRC = path.join(ROOT, 'src', 'index.js');
const DIST = path.join(ROOT, '.workspace', 'bun', 'dist', 'default', 'esm', 'index.js');

function runScript(code, stdin = '') {
  return spawnSync(
    'bun',
    [
      '-e',
      `import { AsyncLocalStorage } from 'node:async_hooks';
       import prompt from ${JSON.stringify(SRC)};
       const ASKER_KEY = Symbol.for('fnet.asker');
       const emit = (value) => console.log('\\n__JSON__:' + JSON.stringify(value));
       ${code}`,
    ],
    {
      cwd: ROOT,
      input: stdin,
      encoding: 'utf8',
      timeout: 8_000,
    }
  );
}

function parseMarker(stdout) {
  const idx = stdout.lastIndexOf('__JSON__:');
  if (idx === -1) {
    throw new Error(`Missing __JSON__ marker in stdout:\n${stdout}`);
  }
  return JSON.parse(stdout.slice(idx + '__JSON__:'.length).trim().split(/\r?\n/)[0]);
}

describe('@fnet/prompt asker door (globalThis[Symbol.for("fnet.asker")])', () => {
  test('single question with defaults filled goes to store.ask without touching terminal', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      const seen = [];
      const store = {
        version: 1,
        async ask(questions, options) {
          seen.push({ questions, hasOptions: Boolean(options) });
          return { input: 'Ada' };
        },
      };
      const result = await als.run(store, () => prompt({ message: 'Name?' }));
      emit({ result, seen });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      result: { input: 'Ada' },
      seen: [{ questions: { type: 'input', name: 'input', message: 'Name?' }, hasOptions: true }],
    });
  });

  test('array of questions gets default type and input_N names before calling store.ask', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      const seen = [];
      const store = {
        version: 1,
        async ask(questions) {
          seen.push(questions);
          return { input_0: 'Ada', port: 8080, input_2: 'yes' };
        },
      };
      const result = await als.run(store, () =>
        prompt([
          { message: 'Name?' },
          { type: 'number', name: 'port', message: 'Port?' },
          { message: 'Confirm?' },
        ])
      );
      emit({ result, seen });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      result: { input_0: 'Ada', port: 8080, input_2: 'yes' },
      seen: [[
        { type: 'input', name: 'input_0', message: 'Name?' },
        { type: 'number', name: 'port', message: 'Port?' },
        { type: 'input', name: 'input_2', message: 'Confirm?' },
      ]],
    });
  });

  test('two concurrent AsyncLocalStorage runs stay isolated', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      const runCall = (label, delayMs) =>
        als.run(
          {
            version: 1,
            async ask(q) {
              await new Promise((resolve) => setTimeout(resolve, delayMs));
              return { [q.name]: label + ':' + q.message };
            },
          },
          () => prompt({ name: 'who', message: label })
        );
      const [first, second] = await Promise.all([
        runCall('alpha', 35),
        runCall('beta', 5),
      ]);
      emit({ first, second });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      first: { who: 'alpha:alpha' },
      second: { who: 'beta:beta' },
    });
  });

  test('already-aborted signal throws RUN_STOPPED without calling store.ask', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      let called = false;
      const store = {
        version: 1,
        async ask() {
          called = true;
          return { input: 'should-not-happen' };
        },
      };
      const ac = new AbortController();
      ac.abort();
      let code;
      try {
        await als.run(store, () => prompt({ message: 'Name?' }, { signal: ac.signal }));
      } catch (err) {
        code = err?.code;
      }
      emit({ called, code });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ called: false, code: 'RUN_STOPPED' });
  });

  test('signal abort while store.ask is pending throws RUN_STOPPED (hanging asker)', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      let sameSignal = false;
      const ac = new AbortController();
      const store = {
        version: 1,
        ask(_questions, options) {
          sameSignal = options?.signal === ac.signal;
          return new Promise(() => {});
        },
      };
      const pending = als.run(store, () =>
        prompt({ message: 'Wait?' }, { signal: ac.signal })
      );
      setTimeout(() => ac.abort(), 20);
      let code;
      try {
        await pending;
      } catch (err) {
        code = err?.code;
      }
      emit({ sameSignal, code });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ sameSignal: true, code: 'RUN_STOPPED' });
  });

  test('signal abort while store.ask rejects with custom error maps to RUN_STOPPED with no unhandled rejection', () => {
    const r = runScript(`
      const als = new AsyncLocalStorage();
      globalThis[ASKER_KEY] = als;
      const unhandled = [];
      process.on('unhandledRejection', (reason) => unhandled.push(String(reason)));
      let called = false;
      const ac = new AbortController();
      const store = {
        version: 1,
        ask(_questions, options) {
          called = true;
          return new Promise((_, reject) => {
            options?.signal?.addEventListener(
              'abort',
              () => {
                setTimeout(() => reject(new Error('late custom abort error')), 10);
              },
              { once: true }
            );
          });
        },
      };
      const pending = als.run(store, () =>
        prompt({ message: 'Wait?' }, { signal: ac.signal })
      );
      setTimeout(() => ac.abort(), 15);
      let code;
      try {
        await pending;
      } catch (err) {
        code = err?.code;
      }
      await new Promise((resolve) => setTimeout(resolve, 40));
      emit({ called, code, unhandledCount: unhandled.length });
    `);
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ called: true, code: 'RUN_STOPPED', unhandledCount: 0 });
  });

  test('falls back to pipe/terminal when asker global is absent, store is undefined, or ask is not a function', () => {
    const cases = [
      `emit(await prompt({ message: 'Name?' }));`,
      `globalThis[ASKER_KEY] = new AsyncLocalStorage();
       emit(await prompt({ message: 'Name?' }));`,
      `const als = new AsyncLocalStorage();
       globalThis[ASKER_KEY] = als;
       await als.run({ version: 1, ask: 'not-a-function' }, async () => {
         emit(await prompt({ message: 'Name?' }));
       });`,
    ];

    for (const setup of cases) {
      const r = runScript(setup, 'Ada\n');
      expect(r.status).toBe(0);
      expect(parseMarker(r.stdout)).toEqual({ input: 'Ada' });
    }
  });

  test('src and built dist never import async_hooks', () => {
    const srcText = fs.readFileSync(SRC, 'utf8');
    expect(srcText).not.toMatch(/async_hooks/);
    expect(fs.existsSync(DIST)).toBe(true);
    const distText = fs.readFileSync(DIST, 'utf8');
    expect(distText).not.toMatch(/async_hooks/);
  });
});
