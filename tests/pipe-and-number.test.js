import { describe, test, expect } from 'bun:test';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dir, '..');
const SRC = path.join(ROOT, 'src', 'index.js');
const HAS_PYTHON = spawnSync('python3', ['--version'], { encoding: 'utf8' }).status === 0;

function runPipe(code, stdin) {
  return spawnSync('bun', ['-e', code], {
    cwd: ROOT,
    input: stdin,
    encoding: 'utf8',
    timeout: 8_000,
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
# The terminal closes a moment before the program can be collected, so wait for it.
try:
    proc.wait(timeout=max(0.0, deadline - time.time()))
except subprocess.TimeoutExpired:
    proc.kill(); proc.wait()
    print("TIMEOUT")
    sys.exit(99)
print(f"RC={proc.returncode}")
sys.stdout.buffer.write(buf)
`;
  return spawnSync('python3', ['-c', py, jsCode, JSON.stringify(inputs)], {
    cwd: ROOT,
    env: { ...process.env, TERM: 'xterm-256color' },
    encoding: 'utf8',
    timeout: 15_000,
  });
}

function parseMarker(stdout) {
  const parts = stdout.split('__JSON__:');
  return JSON.parse(parts[parts.length - 1].trim().split(/\r?\n/)[0]);
}

function mustPass(r, label) {
  if (r.status !== 0) {
    throw new Error(`${label} failed (status=${r.status})\nstdout=${r.stdout}\nstderr=${r.stderr}`);
  }
  return r;
}

describe('@fnet/prompt non-TTY key queue (#5)', () => {
  test('single question reads from pipe', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       console.log('\\n__JSON__:' + JSON.stringify(await prompt({ message: 'Name?' })));`,
      'Ada\n'
    ), 'single');
    expect(parseMarker(r.stdout)).toEqual({ input: 'Ada' });
  });

  test('array of questions gets one line per question across prompt types', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { name: 'first', message: 'First?' },
         { type: 'password', name: 'pw', message: 'PW?' },
         { type: 'invisible', name: 'inv', message: 'Inv?' },
         { type: 'number', name: 'num', message: 'Num?', initial: 18 },
         { type: 'confirm', name: 'ok', message: 'OK?' },
         { type: 'toggle', name: 'tog', message: 'Tog?', initial: false },
         { type: 'list', name: 'items', message: 'List?' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'Ada\ns3cr3t\nhidden\n42\ny\n\na, b, c\n'
    ), 'array');
    expect(parseMarker(r.stdout)).toEqual({
      first: 'Ada',
      pw: 's3cr3t',
      inv: 'hidden',
      num: 42,
      ok: true,
      tog: false,
      items: ['a', 'b', 'c'],
    });
  });

  test('sequential prompt() calls share the key queue', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const a = await prompt({ name: 'first', message: 'First?' });
       const b = await prompt({ name: 'second', message: 'Second?' });
       const c = await prompt({ type: 'confirm', name: 'ok', message: 'OK?' });
       console.log('\\n__JSON__:' + JSON.stringify({ ...a, ...b, ...c }));`,
      'Ada\nLovelace\ny\n'
    ), 'sequential');
    expect(parseMarker(r.stdout)).toEqual({ first: 'Ada', second: 'Lovelace', ok: true });
  });

  test('CRLF is treated as one Enter and does not skip the next question', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { name: 'a', message: 'A?' },
         { name: 'b', message: 'B?' },
         { name: 'c', message: 'C?' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'one\r\ntwo\r\nthree\r\n'
    ), 'crlf');
    expect(parseMarker(r.stdout)).toEqual({ a: 'one', b: 'two', c: 'three' });
  });

  test('confirm ending mid-line (y of yes\\n) drops the rest of that line including newline', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { type: 'confirm', name: 'ok', message: 'OK?' },
         { name: 'next', message: 'Next?' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'yes\nsecond-line\n'
    ), 'midline-confirm');
    expect(parseMarker(r.stdout)).toEqual({ ok: true, next: 'second-line' });
  });

  test('form navigates with Enquirer keys (down/tab/return)', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         type: 'form',
         name: 'user',
         message: 'User?',
         choices: [
           { name: 'first', message: 'First' },
           { name: 'last', message: 'Last' },
         ],
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'Ada\tLovelace\r'
    ), 'form');
    expect(parseMarker(r.stdout)).toEqual({ user: { first: 'Ada', last: 'Lovelace' } });
  });

  test('empty pipe and partial pipe throw PROMPT_INPUT_ENDED', () => {
    for (const [label, stdin, expectedMsg] of [
      ['empty', '', 'Name?'],
      ['partial', 'Ada\n', 'Last?'],
    ]) {
      const r = mustPass(runPipe(
        `import prompt from ${JSON.stringify(SRC)};
         try {
           await prompt([
             { name: 'first', message: 'Name?' },
             { name: 'last', message: 'Last?' },
           ]);
           console.log('\\n__JSON__:UNEXPECTED');
         } catch (e) {
           console.log('\\n__JSON__:' + JSON.stringify({ code: e.code, message: e.message }));
         }`,
        stdin
      ), label);
      expect(parseMarker(r.stdout)).toEqual({
        code: 'PROMPT_INPUT_ENDED',
        message: `The input ended before the question "${expectedMsg}" was answered. A prompt needs a terminal.`,
      });
    }
  });

  test('async validate finishing at EOF is not prematurely cancelled', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         name: 'code',
         message: 'Code?',
         validate: async (v) => {
           await new Promise((r) => setTimeout(r, 80));
           return v === 'ok' || 'bad';
         },
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'ok\n'
    ), 'async-validate-eof');
    expect(parseMarker(r.stdout)).toEqual({ code: 'ok' });
  });

  test('select/multiselect match name/value/message, keep initial on empty line, keep raw escape keys, and refuse unknown names', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { type: 'select', name: 'byVal', message: 'ByVal?', choices: [{ name: 'red', value: 'r', message: 'Red Color' }, { name: 'blue', value: 'b', message: 'Blue Color' }] },
         { type: 'select', name: 'byMsg', message: 'ByMsg?', choices: [{ name: 'red', value: 'r', message: 'Red Color' }, { name: 'green', value: 'g', message: 'Green Color' }] },
         { type: 'select', name: 'init', message: 'Init?', initial: 1, choices: ['one', 'two', 'three'] },
         { type: 'select', name: 'arrow', message: 'Arrow?', choices: ['x', 'y', 'z'] },
         { type: 'multiselect', name: 'multi', message: 'Multi?', choices: ['a', 'b', 'c'] },
         { type: 'multiselect', name: 'multiKeys', message: 'MultiKeys?', choices: ['p', 'q', 'r'] },
         { type: 'select', name: 'retrySel', message: 'RetrySel?', choices: ['alpha', 'beta'] },
         { type: 'multiselect', name: 'retryMulti', message: 'RetryMulti?', choices: ['m1', 'm2'] },
         { name: 'after', message: 'After?', skip: false, validate: (v) => v.includes('@') || 'need @' },
         { name: 'skipped', message: 'Skip?', skip: true, initial: 'def' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'b\nGreen Color\n\n\x1b[B\rA, c\n\x1b[B \runknown\nbeta\nm1, nope\nm2\nbad\nok@x.com\n'
    ), 'select-multi-all');
    expect(r.stdout).toContain('Invalid choice: "unknown"');
    expect(r.stdout).toContain('Invalid choice: "nope"');
    expect(parseMarker(r.stdout)).toEqual({
      byVal: 'blue',
      byMsg: 'green',
      init: 'two',
      arrow: 'y',
      multi: ['a', 'c'],
      multiKeys: ['q'],
      retrySel: 'beta',
      retryMulti: ['m2'],
      after: 'ok@x.com',
      skipped: 'def',
    });
  });

  test('select unknown choice followed by EOF throws PROMPT_INPUT_ENDED', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       try {
         await prompt({ type: 'select', name: 'c', message: 'Pick?', choices: ['a', 'b'] });
         console.log('\\n__JSON__:UNEXPECTED');
       } catch (e) {
         console.log('\\n__JSON__:' + JSON.stringify({ code: e.code }));
       }`,
      'nope\n'
    ), 'select-unknown-eof');
    expect(r.stdout).toContain('Invalid choice: "nope"');
    expect(parseMarker(r.stdout)).toEqual({ code: 'PROMPT_INPUT_ENDED' });
  });

  test('last line without trailing newline is submitted; empty rest throws PROMPT_INPUT_ENDED', () => {
    const r1 = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       console.log('\\n__JSON__:' + JSON.stringify(await prompt({ message: 'Name?' })));`,
      'Ada'
    ), 'no-newline-single');
    expect(parseMarker(r1.stdout)).toEqual({ input: 'Ada' });

    const r2 = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       console.log('\\n__JSON__:' + JSON.stringify(await prompt({ type: 'select', name: 'c', message: 'Pick?', choices: ['alpha', 'beta'] })));`,
      'beta'
    ), 'no-newline-select');
    expect(parseMarker(r2.stdout)).toEqual({ c: 'beta' });

    const r3 = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       try {
         await prompt([
           { name: 'a', message: 'A?' },
           { name: 'b', message: 'B?' },
         ]);
         console.log('\\n__JSON__:UNEXPECTED');
       } catch (e) {
         console.log('\\n__JSON__:' + JSON.stringify({ code: e.code }));
       }`,
      'Ada'
    ), 'no-newline-second-eof');
    expect(parseMarker(r3.stdout)).toEqual({ code: 'PROMPT_INPUT_ENDED' });
  });

  test('refused line from validate is replaced by the next piped line (not appended)', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         name: 'word',
         message: 'Word?',
         validate: (v) => v.length > 2 || 'short',
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'x\nlong\n'
    ), 'validate-replace-line');
    expect(r.stdout).toContain('short');
    expect(parseMarker(r.stdout)).toEqual({ word: 'long' });
  });

  test('select/multiselect digits act as 0-based enquirer keys unless a choice is named that digit', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { type: 'select', name: 'idx', message: 'Idx?', choices: ['zero', 'one', 'two'] },
         { type: 'select', name: 'named', message: 'Named?', choices: ['2', 'other'] },
         { type: 'multiselect', name: 'midx', message: 'MIdx?', choices: ['zero', 'one', 'two'] },
         { type: 'multiselect', name: 'mnamed', message: 'MNamed?', choices: ['other', '2'] },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      '2\n2\n2\n2\n'
    ), 'digits-select-multi');
    expect(parseMarker(r.stdout)).toEqual({
      idx: 'two',
      named: '2',
      midx: ['two'],
      mnamed: ['2'],
    });
  });

  test('multiselect by names from pipe enforces maxSelected', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         type: 'multiselect',
         name: 'j',
         message: 'Pick?',
         maxSelected: 3,
         choices: ['red', 'green', 'cyan', 'pink'],
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'red, green, cyan, pink\n'
    ), 'multiselect-maxSelected-pipe');
    expect(parseMarker(r.stdout)).toEqual({ j: ['red', 'green', 'cyan'] });
  });

  test('select digit ignores disabled choices and separators', () => {
    const rPipe = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         type: 'select',
         name: 'i',
         message: 'Sel?',
         initial: 1,
         choices: ['red', 'green', { role: 'separator', name: 'sep' }, { name: 'blue', disabled: true }, 'cyan'],
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      '3\n'
    ), 'select-digit-disabled-pipe');
    expect(parseMarker(rPipe.stdout)).toEqual({ i: 'green' });

    const rSep = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt({
         type: 'select',
         name: 'i',
         message: 'Sel?',
         initial: 1,
         choices: ['red', 'green', { role: 'separator', name: 'sep' }, { name: 'blue', disabled: true }, 'cyan'],
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      '2\n'
    ), 'select-digit-separator-pipe');
    expect(parseMarker(rSep.stdout)).toEqual({ i: 'green' });

    const rTwelve = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const choices = Array.from({ length: 12 }, (_, idx) => (idx === 2 ? { name: 'c2', disabled: true } : 'c' + idx));
       const res = await prompt({
         type: 'select',
         name: 'i',
         message: 'Sel12?',
         choices,
       });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      '2\n'
    ), 'select-digit-disabled-12-pipe');
    expect(parseMarker(rTwelve.stdout)).toEqual({ i: 'c0' });
  });

  test('confirm followed by toggle with piped "y\\ntrue\\n" returns true', () => {
    const r = mustPass(runPipe(
      `import prompt from ${JSON.stringify(SRC)};
       const res = await prompt([
         { type: 'confirm', name: 'f', message: 'Conf?', initial: true },
         { type: 'toggle', name: 'g', message: 'Tog?', enabled: 'On', disabled: 'Off' },
       ]);
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      'y\ntrue\n'
    ), 'confirm-toggle-pipe-true');
    expect(parseMarker(r.stdout)).toEqual({ f: true, g: true });
  });
});

describe.skipIf(!HAS_PYTHON || process.platform === 'win32')('@fnet/prompt PTY number initial (#10) and 0.2.17 transcript parity', () => {
  test('number with initial: 18 keeps 18 on Enter, replaces with 42 or -5 on typing, and increments to 19 on Up', () => {
    const cases = [
      [[['\r', 0.2]], 18],
      [[['42\r', 0.2]], 42],
      [[['-5\r', 0.2]], -5],
      [[['\x1b[A', 0.15], ['\r', 0.2]], 19],
    ];
    for (const [inputs, expected] of cases) {
      const r = mustPass(runPty(
        `import prompt from ${JSON.stringify(SRC)};
         const res = await prompt({ type: 'number', name: 'age', message: 'Age?', initial: 18 });
         console.log('\\n__JSON__:' + JSON.stringify(res));`,
        inputs
      ), `number-pty-${expected}`);
      expect(parseMarker(r.stdout)).toEqual({ age: expected });
    }
  }, 30_000);

  test('number moves cursor to end after up/down so subsequent digit appends', () => {
    const cases = [
      [0, [['\x1b[B', 0.15], ['5\r', 0.2]], -15],
      [18, [['\x1b[B', 0.15], ['5\r', 0.2]], 175],
    ];
    for (const [initial, inputs, expected] of cases) {
      const r = mustPass(runPty(
        `import prompt from ${JSON.stringify(SRC)};
         const res = await prompt({ type: 'number', name: 'n', message: 'Num?', initial: ${initial} });
         console.log('\\n__JSON__:' + JSON.stringify(res));`,
        inputs
      ), `number-arrow-cursor-${initial}`);
      expect(parseMarker(r.stdout)).toEqual({ n: expected });
    }
  }, 20_000);

  test('number treats unfinished input ("-", ".") as 0 on arrow press instead of "NaN"', () => {
    const cases = [
      [[['-', 0.1], ['\x1b[A', 0.15], ['\r', 0.2]], 1],
      [[['.', 0.1], ['\x1b[B', 0.15], ['\r', 0.2]], -1],
    ];
    for (const [inputs, expected] of cases) {
      const r = mustPass(runPty(
        `import prompt from ${JSON.stringify(SRC)};
         const res = await prompt({ type: 'number', name: 'n', message: 'Num?', initial: 18 });
         console.log('\\n__JSON__:' + JSON.stringify(res));`,
        inputs
      ), `number-unfinished-arrow-${expected}`);
      expect(r.stdout).not.toContain('NaN');
      expect(parseMarker(r.stdout)).toEqual({ n: expected });
    }
  }, 20_000);

  test('select with 12 or 45 choices ignores digit keys for disabled choices (delayed timer path)', () => {
    const r12 = mustPass(runPty(
      `import prompt from ${JSON.stringify(SRC)};
       const choices = Array.from({ length: 12 }, (_, idx) => (idx === 1 ? { name: 'c1', disabled: true } : 'c' + idx));
       const res = await prompt({ type: 'select', name: 'i', message: 'Sel12?', choices });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      [['1', 0.15], ['\r', 0.2]]
    ), 'select-12-disabled-c1-pty');
    expect(parseMarker(r12.stdout)).toEqual({ i: 'c0' });

    const r12TwoDigit = mustPass(runPty(
      `import prompt from ${JSON.stringify(SRC)};
       const choices = Array.from({ length: 12 }, (_, idx) => (idx === 10 ? { name: 'c10', disabled: true } : 'c' + idx));
       const res = await prompt({ type: 'select', name: 'i', message: 'Sel12b?', choices });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      [['1', 0.05], ['0', 0.15], ['\r', 0.2]]
    ), 'select-12-disabled-c10-pty');
    expect(parseMarker(r12TwoDigit.stdout)).toEqual({ i: 'c0' });

    const r45 = mustPass(runPty(
      `import prompt from ${JSON.stringify(SRC)};
       const choices = Array.from({ length: 45 }, (_, idx) => (idx === 2 ? { name: 'c2', disabled: true } : 'c' + idx));
       const res = await prompt({ type: 'select', name: 'i', message: 'Sel45?', choices });
       console.log('\\n__JSON__:' + JSON.stringify(res));`,
      [['2', 0.15], ['\r', 0.2]]
    ), 'select-45-disabled-c2-pty');
    expect(parseMarker(r45.stdout)).toEqual({ i: 'c0' });
  }, 20_000);

  test('Ctrl+C rejects with PROMPT_CANCELLED', () => {
    const r = mustPass(runPty(
      `import prompt from ${JSON.stringify(SRC)};
       try {
         await prompt({ message: 'Name?' });
         console.log('\\n__JSON__:UNEXPECTED');
       } catch (e) {
         console.log('\\n__JSON__:' + JSON.stringify({ code: e.code, message: e.message }));
       }`,
      [['\x03', 0.2]]
    ), 'ctrl-c');
    expect(parseMarker(r.stdout)).toEqual({
      code: 'PROMPT_CANCELLED',
      message: 'The question was cancelled.',
    });
  }, 15_000);

  test('PTY transcripts match main (0.2.17) byte-for-byte for input, password, confirm, select, multiselect, list, form', () => {
    const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'fnet-prompt-0217-')));
    try {
      const oldPath = path.join(tmp, 'old.js');
      const oldSrc = spawnSync('git', ['show', 'main:src/index.js'], { cwd: ROOT, encoding: 'utf8' });
      mustPass(oldSrc, 'git show main:src/index.js');
      fs.writeFileSync(oldPath, oldSrc.stdout, 'utf8');

      const scenarios = [
        ['input', `{ name: 'n', message: 'Name?' }`, [['Ada\r', 0.2]]],
        ['password', `{ type: 'password', name: 'p', message: 'PW?' }`, [['sec\r', 0.2]]],
        ['confirm', `{ type: 'confirm', name: 'c', message: 'OK?' }`, [['y', 0.2]]],
        ['select', `{ type: 'select', name: 's', message: 'Pick?', choices: ['a', 'b', 'c'] }`, [['\x1b[B', 0.15], ['\r', 0.2]]],
        ['multiselect', `{ type: 'multiselect', name: 'm', message: 'Multi?', choices: ['a', 'b', 'c'] }`, [['\x1b[B', 0.15], [' ', 0.15], ['\r', 0.2]]],
        ['list', `{ type: 'list', name: 'l', message: 'List?' }`, [['a, b\r', 0.2]]],
        ['form', `{ type: 'form', name: 'f', message: 'Form?', choices: [{ name: 'x', message: 'X' }, { name: 'y', message: 'Y' }] }`, [['1', 0.1], ['\x1b[B', 0.15], ['2', 0.1], ['\r', 0.2]]],
      ];

      for (const [label, cfg, inputs] of scenarios) {
        const runFor = (modPath) => mustPass(runPty(
          `import prompt from ${JSON.stringify(modPath)};
           const res = await prompt(${cfg});
           console.log('\\n__JSON__:' + JSON.stringify(res));`,
          inputs
        ), `${label}-${path.basename(modPath)}`).stdout;

        const oldOut = runFor(oldPath);
        const newOut = runFor(SRC);
        expect(newOut).toBe(oldOut);
      }
    } finally {
      try { fs.rmSync(tmp, { recursive: true, force: true }); } catch {}
    }
  }, 60_000);
});
