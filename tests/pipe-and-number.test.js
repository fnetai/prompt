import { describe, test, expect } from 'bun:test';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '..');
const SRC = path.join(ROOT, 'src', 'index.js');
const HAS_PYTHON = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;

function runPipe(code, stdin) {
  return spawnSync('bun', ['-e', code], {
    cwd: ROOT,
    input: stdin,
    encoding: 'utf8',
    timeout: 5_000,
  });
}

function runPty(jsCode, inputs) {
  const py = `
import fcntl, json, os, pty, select, subprocess, sys, termios, time
master, slave = pty.openpty()
def setup_ctty():
    os.setsid()
    fcntl.ioctl(slave, termios.TIOCSCTTY, 0)
proc = subprocess.Popen(["bun", "-e", sys.argv[1]], stdin=slave, stdout=slave, stderr=slave, preexec_fn=setup_ctty)
os.close(slave)
steps = json.loads(sys.argv[2])
buf = b""
idx = 0
start = time.time()
next_at = start + 0.35
deadline = start + 6.0
while time.time() < deadline:
    r, _, _ = select.select([master], [], [], 0.05)
    if r:
        try:
            c = os.read(master, 4096)
            if not c: break
            buf += c
        except OSError:
            break
    if idx < len(steps) and time.time() >= next_at:
        data, delay = steps[idx]
        try:
            os.write(master, data.encode("latin1"))
        except OSError:
            pass
        idx += 1
        next_at = time.time() + delay
    if proc.poll() is not None:
        while True:
            r2, _, _ = select.select([master], [], [], 0.05)
            if not r2: break
            try:
                c = os.read(master, 4096)
                if not c: break
                buf += c
            except OSError:
                break
        break
os.close(master)
if proc.poll() is None:
    proc.kill(); proc.wait()
    print("TIMEOUT")
    sys.exit(99)
print(f"RC={proc.returncode}")
print(buf.decode("utf-8", "replace"))
`;
  return spawnSync('python3', ['-c', py, jsCode, JSON.stringify(inputs)], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 12_000,
  });
}

function parseMarker(stdout) {
  const parts = stdout.split('__JSON__:');
  return JSON.parse(parts[parts.length - 1].trim().split(/\r?\n/)[0]);
}

describe('@fnet/prompt non-TTY pipe reading (#5)', () => {
  test('single question reads from pipe', () => {
    const r = runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       console.log('\\n__JSON__:' + JSON.stringify(await prompt({ message: 'Name?' })));`,
      'Ada\n'
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ input: 'Ada' });
  });

  test('array of questions gets one line per question', () => {
    const r = runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { name: 'first', message: 'First?' },
         { name: 'second', message: 'Second?' },
         { type: 'confirm', name: 'ok', message: 'OK?' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'Ada\nLovelace\ny\n'
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ first: 'Ada', second: 'Lovelace', ok: true });
  });

  test('sequential prompt() calls in the same process share the pipe reader', () => {
    const r = runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const a = await prompt({ name: 'first', message: 'First?' });
       const b = await prompt({ name: 'second', message: 'Second?' });
       const c = await prompt({ type: 'confirm', name: 'ok', message: 'OK?' });
       console.log('\\n__JSON__:' + JSON.stringify({ ...a, ...b, ...c }));`,
      'Ada\nLovelace\ny\n'
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({ first: 'Ada', second: 'Lovelace', ok: true });
  });

  test('empty pipe throws PROMPT_INPUT_ENDED', () => {
    const r = runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       try {
         await prompt({ message: 'Name?' });
         console.log('\\n__JSON__:UNEXPECTED');
       } catch (e) {
         console.log('\\n__JSON__:' + JSON.stringify({ code: e.code, message: e.message }));
       }`,
      ''
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      code: 'PROMPT_INPUT_ENDED',
      message: 'The input ended before the question "Name?" was answered. A prompt needs a terminal.',
    });
  });

  test('select, multiselect, confirm default, number initial/replace, validate retry, and skip work over a pipe', () => {
    const r = runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { type: 'select', name: 'color', message: 'Color?', choices: ['red', { name: 'blue', value: 'b' }, 'green'] },
         { type: 'multiselect', name: 'tags', message: 'Tags?', choices: ['a', 'b', 'c'] },
         { type: 'confirm', name: 'go', message: 'Go?', initial: true },
         { type: 'number', name: 'keep', message: 'Keep?', initial: 18 },
         { type: 'number', name: 'replace', message: 'Replace?', initial: 18 },
         { name: 'email', message: 'Email?', validate: (v) => v.includes('@') || 'need @' },
         { name: 'skipped', message: 'Skip?', skip: true, initial: 'def' },
         { name: 'after', message: 'After?' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'BLUE\na, c\n\n\n42\nbad\nok@x.com\ndone\n'
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      color: 'blue',
      tags: ['a', 'c'],
      go: true,
      keep: 18,
      replace: 42,
      email: 'ok@x.com',
      skipped: 'def',
      after: 'done',
    });
  });
});

describe.skipIf(!HAS_PYTHON || process.platform === 'win32')('@fnet/prompt PTY number initial (#10) and interactive checks', () => {
  test('number with initial: 18 keeps 18 on Enter, replaces with 42 or -5 on typing, and increments to 19 on Up', () => {
    const cases = [
      [[['\r', 0.2]], 18],
      [[['42\r', 0.2]], 42],
      [[['-5\r', 0.2]], -5],
      [[['\x1b[A', 0.15], ['\r', 0.2]], 19],
    ];
    for (const [inputs, expected] of cases) {
      const r = runPty(
        `import prompt from ${JSON.stringify(SRC)};
         const res = await prompt({ type: 'number', name: 'age', message: 'Age?', initial: 18 });
         console.log('\\n__JSON__:' + JSON.stringify(res));`,
        inputs
      );
      if (r.status !== 0) {
        throw new Error(`PTY failed (status=${r.status}):\n${r.stdout}\n${r.stderr}`);
      }
      expect(parseMarker(r.stdout)).toEqual({ age: expected });
    }
  }, 30_000);

  test('Ctrl+C rejects with PROMPT_CANCELLED', () => {
    const r = runPty(
      `import prompt from ${JSON.stringify(SRC)};
       try {
         await prompt({ message: 'Name?' });
         console.log('\\n__JSON__:UNEXPECTED');
       } catch (e) {
         console.log('\\n__JSON__:' + JSON.stringify({ code: e.code, message: e.message }));
       }`,
      [['\x03', 0.2]]
    );
    expect(r.status).toBe(0);
    expect(parseMarker(r.stdout)).toEqual({
      code: 'PROMPT_CANCELLED',
      message: 'The question was cancelled.',
    });
  }, 15_000);
});
