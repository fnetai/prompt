import Enquirer from 'enquirer';
import keypress from 'enquirer/lib/keypress.js';
import NumberPrompt from 'enquirer/lib/types/number.js';

/**
 * @typedef {Object} PromptConfig
 * @property {('input'|'password'|'invisible'|'number'|'confirm'|'list'|'toggle'|'select'|'multiselect'|'autocomplete'|'survey'|'scale'|'snippet'|'sort'|'quiz')} [type='input'] - Type of the prompt
 * @property {string} [name] - Name of the prompt, used as key in response object
 * @property {string} message - Question or prompt to display to the user
 * @property {(string|number|boolean)} [initial] - Default value for the prompt
 * @property {(string[]|Object[])} [choices] - Options for select, multiselect, autocomplete prompts
 * @property {number} [limit] - Number of items to display at once
 * @property {(boolean|Function)} [skip] - Whether to skip the prompt
 * @property {Function} [validate] - Function to validate the user input
 * @property {Function} [format] - Function to format the user input
 * @property {Function} [result] - Function to format the final value
 */

/**
 * @typedef {Object} PromptResponse
 * @property {*} [key] - Response value where key is the prompt name
 */

/**
 * @typedef {(PromptConfig|PromptConfig[])} Input - Single prompt config or array of configs
 * @typedef {PromptResponse} Output - Object containing prompt responses
 */

const { prompt } = Enquirer;

// ── Where enquirer is helped ─────────────────────────────────────────────────────────────
//
// enquirer reads keys through a readline interface, and readline closes that interface by
// itself in two cases: on ctrl+c, and when the input ends (a pipe that is read to its end, a
// program started without a terminal). Two things followed.
//
//   1. When a prompt stops, enquirer pauses the interface and then closes it. Pausing an
//      interface that is already closed throws in current Node.js and Bun
//      (ERR_USE_AFTER_CLOSE; seen with Node.js 24 and Bun 1.4). It throws outside the
//      promise of the prompt: the program ended with a stack trace, and neither a catch nor
//      the try of a flow could do anything about ctrl+c.
//
//   2. When the input ended before the question was answered, the prompt was not told. It
//      went on waiting for keys that could not come: Node.js left with no word, Bun hung.
//
//   3. A `number` prompt with an `initial` value seeds `this.input` with it and appends
//      typed digits (18 + "42" -> 1842). Clear `initial` on the first typed digit/sign so
//      typing replaces it while Enter keeps `initial` and arrows/backspace edit it.
//
// enquirer is not maintained at the moment (2.4.1, 2023). This file is the one place that
// knows it, so that it can be mended here, or replaced, without a change for the callers.

// Set when the input ended under an open prompt; it is the reason that prompt was cancelled.
let inputEnded;

const listen = keypress.listen;
keypress.listen = (question, onKeypress) => {
    const stop = listen(question, onKeypress);
    const { stdin } = question;
    let timer;

    // Keys that arrived together with the end are handled first, and so is a validation that
    // is under way; only a prompt that is still waiting for keys after that is cancelled.
    const check = () => {
        const { state } = question;
        if (state.cancelled || state.closed) return;
        if (state.submitted || state.validating) {
            timer = setTimeout(check, 50);
            return;
        }
        const asked = typeof question.options?.message === 'string' ? ` "${question.options.message}"` : '';
        inputEnded = new Error(`The input ended before the question${asked} was answered. A prompt needs a terminal.`);
        inputEnded.code = 'PROMPT_INPUT_ENDED';
        question.cancel();
    };
    const onEnd = () => { timer = setTimeout(check, 50); };

    if (stdin.readableEnded || stdin.destroyed) onEnd();
    else stdin.once('end', onEnd);

    return () => {
        clearTimeout(timer);
        stdin.removeListener('end', onEnd);
        try {
            stop();
        } catch (error) {
            if (error?.code !== 'ERR_USE_AFTER_CLOSE') throw error;
        }
    };
};

// Patch NumberPrompt once so typing replaces `initial` instead of appending to it (#10).
const NUMBER_PATCHED = Symbol.for('@fnet/prompt.numberInitialPatched');
const editedNumbers = new WeakSet();
if (!NumberPrompt.prototype[NUMBER_PATCHED]) {
    NumberPrompt.prototype[NUMBER_PATCHED] = true;

    const origNumber = NumberPrompt.prototype.number;
    const origAppend = NumberPrompt.prototype.append;
    const clearInitialOnce = (self) => {
        if (editedNumbers.has(self)) return;
        editedNumbers.add(self);
        if (self.initial !== '' && self.input === String(self.initial)) {
            self.input = '';
            self.cursor = 0;
        }
    };

    NumberPrompt.prototype.number = function patchedNumber(ch) {
        clearInitialOnce(this);
        return origNumber.call(this, ch);
    };

    NumberPrompt.prototype.append = function patchedAppend(ch) {
        if (/[-+.]/.test(ch)) {
            clearInitialOnce(this);
        }
        return origAppend.call(this, ch);
    };

    for (const method of ['up', 'down', 'delete', 'left', 'right']) {
        const orig = NumberPrompt.prototype[method];
        if (typeof orig !== 'function') continue;
        NumberPrompt.prototype[method] = function patchedNav(...rest) {
            editedNumbers.add(this);
            return orig.apply(this, rest);
        };
    }
}

// ── Non-TTY line-by-line pipe reader (#5) ────────────────────────────────────────────────
//
// enquirer creates a new readline interface per question, which buffers and drops lines
// meant for subsequent questions in a pipe. When stdin is not a TTY, reuse one reader per
// stream so every question (in an array or across sequential prompt() calls) gets one line.

const pipeReaders = new WeakMap();

class PipeLineReader {
    constructor(stream) {
        this.stream = stream;
        this.decoder = new TextDecoder('utf-8');
        this.buf = '';
        this.lines = [];
        this.waiters = [];
        this.ended = Boolean(stream.readableEnded || stream.destroyed);
        this.error = null;

        if (!this.ended) {
            stream.on('data', (chunk) => this._onData(chunk));
            stream.once('end', () => this._onEnd());
            stream.once('close', () => this._onEnd());
            stream.once('error', (err) => this._onError(err));
        }
    }

    _onData(chunk) {
        this.buf += typeof chunk === 'string' ? chunk : this.decoder.decode(chunk, { stream: true });
        this._drainLines();
    }

    _drainLines() {
        let idx;
        while ((idx = this.buf.indexOf('\n')) !== -1) {
            let line = this.buf.slice(0, idx);
            this.buf = this.buf.slice(idx + 1);
            if (line.endsWith('\r')) line = line.slice(0, -1);
            this._pushLine(line);
        }
    }

    _pushLine(line) {
        if (this.waiters.length > 0) {
            this.waiters.shift().resolve(line);
        } else {
            this.lines.push(line);
        }
    }

    _onEnd() {
        if (this.ended) return;
        this.ended = true;
        this.buf += this.decoder.decode();
        this._drainLines();
        if (this.buf.length > 0) {
            const tail = this.buf.endsWith('\r') ? this.buf.slice(0, -1) : this.buf;
            this.buf = '';
            this._pushLine(tail);
        }
        while (this.waiters.length > 0) {
            this.waiters.shift().resolve(null);
        }
    }

    _onError(err) {
        this.error = err;
        this.ended = true;
        while (this.waiters.length > 0) {
            this.waiters.shift().reject(err);
        }
    }

    nextLine() {
        if (this.lines.length > 0) return Promise.resolve(this.lines.shift());
        if (this.error) return Promise.reject(this.error);
        if (this.ended) return Promise.resolve(null);
        return new Promise((resolve, reject) => {
            this.waiters.push({ resolve, reject });
        });
    }
}

function getPipeReader(stream) {
    let reader = pipeReaders.get(stream);
    if (!reader) {
        reader = new PipeLineReader(stream);
        pipeReaders.set(stream, reader);
    }
    return reader;
}

function inputEndedError(question) {
    const asked = typeof question?.message === 'string' ? ` "${question.message}"` : '';
    const err = new Error(`The input ended before the question${asked} was answered. A prompt needs a terminal.`);
    err.code = 'PROMPT_INPUT_ENDED';
    return err;
}

function choiceNameOf(choice) {
    if (typeof choice === 'string') return choice;
    return String(choice?.name ?? choice?.value ?? choice?.message ?? '');
}

function matchChoiceName(choices, raw) {
    if (!Array.isArray(choices) || choices.length === 0) return raw;
    const exact = choices.find((c) => {
        if (typeof c === 'string') return c === raw;
        return c?.name === raw || String(c?.value ?? '') === raw || c?.message === raw;
    });
    if (exact !== undefined) return choiceNameOf(exact);
    const lower = raw.toLowerCase();
    const ci = choices.find((c) => {
        if (typeof c === 'string') return c.toLowerCase() === lower;
        return String(c?.name ?? '').toLowerCase() === lower
            || String(c?.value ?? '').toLowerCase() === lower
            || String(c?.message ?? '').toLowerCase() === lower;
    });
    return ci !== undefined ? choiceNameOf(ci) : raw;
}

function resolveInitialChoice(choices, initial) {
    if (!Array.isArray(choices) || choices.length === 0) return initial;
    if (typeof initial === 'number' && choices[initial] !== undefined) {
        return choiceNameOf(choices[initial]);
    }
    if (initial !== undefined) return matchChoiceName(choices, String(initial));
    return choiceNameOf(choices[0]);
}

function resolveInitialMulti(choices, initial) {
    if (!Array.isArray(initial)) return [];
    return initial.map((item) => {
        if (typeof item === 'number' && Array.isArray(choices) && choices[item] !== undefined) {
            return choiceNameOf(choices[item]);
        }
        return matchChoiceName(choices, String(item));
    });
}

function promptContext(item, answers) {
    return { name: item.name, options: item, answers, enquirer: { answers }, state: { answers } };
}

function evalOption(item, key, answers) {
    const val = item[key];
    return typeof val === 'function' ? val.call(promptContext(item, answers), promptContext(item, answers)) : val;
}

function parsePipeValue(type, line, item, answers) {
    const initial = evalOption(item, 'initial', answers);
    const choices = Array.isArray(evalOption(item, 'choices', answers)) ? evalOption(item, 'choices', answers) : [];

    switch (type) {
        case 'input':
        case 'text':
        case 'password':
        case 'invisible':
            return line === '' && initial !== undefined ? String(initial) : line;

        case 'number':
        case 'numeral': {
            const trimmed = line.trim();
            if (trimmed === '') {
                const n = initial !== undefined ? Number(initial) : 0;
                return item.float === false ? Math.round(n) : n;
            }
            const n = Number(trimmed);
            if (!Number.isFinite(n)) return NaN;
            return item.float === false ? Math.round(n) : n;
        }

        case 'confirm':
        case 'toggle': {
            const trimmed = line.trim();
            if (trimmed === '') return Boolean(initial);
            if (/^(y|yes|true|1)$/i.test(trimmed)) return true;
            if (/^(n|no|false|0)$/i.test(trimmed)) return false;
            return Boolean(initial);
        }

        case 'select':
        case 'autocomplete': {
            const trimmed = line.trim();
            if (trimmed === '') return resolveInitialChoice(choices, initial);
            return matchChoiceName(choices, trimmed);
        }

        case 'multiselect': {
            const trimmed = line.trim();
            if (trimmed === '') return resolveInitialMulti(choices, initial);
            return trimmed
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean)
                .map((s) => matchChoiceName(choices, s));
        }

        case 'list': {
            const trimmed = line.trim();
            if (trimmed === '') {
                if (Array.isArray(initial)) return initial;
                if (initial !== undefined && initial !== '') {
                    return String(initial).split(',').map((s) => s.trim()).filter(Boolean);
                }
                return [];
            }
            return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
        }

        default:
            return line === '' && initial !== undefined ? initial : line;
    }
}

async function runPipePrompts(items) {
    const answers = {};
    for (const item of items) {
        if (typeof item !== 'object' || item === null) continue;
        const type = item.type || 'input';
        const name = item.name;
        const stdin = item.stdin || process.stdin;
        const stdout = item.stdout || process.stdout;
        const reader = getPipeReader(stdin);

        if (evalOption(item, 'skip', answers) === true) {
            const initial = evalOption(item, 'initial', answers);
            answers[name] = initial === undefined ? '' : initial;
            continue;
        }

        if (type === 'form') {
            const choices = Array.isArray(evalOption(item, 'choices', answers)) ? evalOption(item, 'choices', answers) : [];
            while (true) {
                const formOut = {};
                for (const rawChoice of choices) {
                    const field = typeof rawChoice === 'string' ? { name: rawChoice } : rawChoice;
                    if (typeof item.message === 'string') {
                        stdout.write(`? ${field.message ?? field.name} `);
                    }
                    const line = await reader.nextLine();
                    if (line === null) throw inputEndedError({ message: field.message ?? field.name });
                    formOut[field.name] = line === '' && field.initial !== undefined ? String(field.initial) : line;
                }
                if (typeof item.validate === 'function') {
                    const ctx = promptContext(item, answers);
                    const verdict = await item.validate.call(ctx, formOut, ctx);
                    if (verdict !== true && verdict !== undefined) {
                        if (typeof verdict === 'string') stdout.write(`${verdict}\n`);
                        continue;
                    }
                }
                answers[name] = typeof item.result === 'function'
                    ? await item.result.call(promptContext(item, answers), formOut)
                    : formOut;
                break;
            }
            continue;
        }

        while (true) {
            if (typeof item.message === 'string') {
                stdout.write(`? ${item.message} `);
            }
            const line = await reader.nextLine();
            if (line === null) throw inputEndedError(item);

            let value = parsePipeValue(type, line, item, answers);
            if ((type === 'number' || type === 'numeral') && Number.isNaN(value)) {
                stdout.write('Invalid number\n');
                continue;
            }
            if (typeof item.validate === 'function') {
                const ctx = promptContext(item, answers);
                const verdict = await item.validate.call(ctx, value, ctx);
                if (verdict !== true && verdict !== undefined) {
                    if (typeof verdict === 'string') stdout.write(`${verdict}\n`);
                    continue;
                }
            }
            if (typeof item.result === 'function') {
                value = await item.result.call(promptContext(item, answers), value);
            }
            answers[name] = value;
            break;
        }
    }
    return answers;
}

/**
 * Creates and handles interactive command-line prompts
 * @param {Input} args - Prompt configuration object or array of configurations
 * @returns {Promise<Output>} Object containing prompt responses
 * @throws {Error} With code PROMPT_CANCELLED when the user cancels (ctrl+c), and with code
 *   PROMPT_INPUT_ENDED when the input ends before an answer (no terminal)
 * @example
 * // Single prompt
 * const response = await prompt({
 *   message: 'What is your name?'
 * });
 *
 * @example
 * // Multiple prompts
 * const response = await prompt([
 *   {
 *     type: 'input',
 *     name: 'username',
 *     message: 'Enter username:'
 *   },
 *   {
 *     type: 'password',
 *     name: 'password',
 *     message: 'Enter password:'
 *   }
 * ]);
 */
export default async (args) => {
    const isArray = Array.isArray(args);
    let normalized;
    if (isArray) {
        normalized = args.map((item, index) => {
            if (typeof item === 'object' && item !== null) {
                item.type = item.type || 'input';
                item.name = item.name || `input_${index}`;
            }
            return item;
        });
    } else if (typeof args === 'object' && args !== null) {
        args.type = args.type || 'input';
        args.name = args.name || 'input';
        normalized = [args];
    } else {
        normalized = [];
    }

    const usesNonTty = normalized.length > 0 && normalized.every((item) => {
        if (typeof item !== 'object' || item === null) return false;
        const stdin = item.stdin || process.stdin;
        return !stdin.isTTY;
    });
    if (usesNonTty) {
        return await runPipePrompts(normalized);
    }

    inputEnded = undefined;
    try {
        return await prompt(isArray ? normalized : args);
    } catch (error) {
        // The input ended: say that, where enquirer gives no reason.
        if (inputEnded) throw inputEnded;

        // A cancelled prompt (ctrl+c): enquirer rejects with an empty text, which a caller
        // can neither print nor tell from another failure.
        if (error === '' || error === undefined) {
            const cancelled = new Error('The question was cancelled.');
            cancelled.code = 'PROMPT_CANCELLED';
            throw cancelled;
        }
        throw error;
    }
};
