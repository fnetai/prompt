import readline from 'node:readline';
import Enquirer from 'enquirer';
import keypress from 'enquirer/lib/keypress.js';
import ArrayPrompt from 'enquirer/lib/types/array.js';
import NumberPrompt from 'enquirer/lib/types/number.js';
import utils from 'enquirer/lib/utils.js';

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
const ASKER_KEY = Symbol.for('fnet.asker');

// ── Where enquirer is helped ─────────────────────────────────────────────────────────────
//
// enquirer reads keys through a readline interface, and readline closes that interface by
// itself in two cases: on ctrl+c, and when the input ends (a pipe that is read to its end, a
// program started without a terminal). Three things followed:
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
//   3. When stdin is not a terminal (a pipe or redirected file), creating and destroying a
//      fresh readline interface per question buffers and drops keys meant for later questions
//      (#5). Keep one key queue per non-TTY stream and feed Enquirer's own onKeypress one
//      key at a time so every prompt type, validate, skip, result, and form stay Enquirer's.
//
//   4. A `number` prompt with an `initial` value seeds `this.input` with it and appends
//      typed digits (18 + "42" -> 1842). Clear `initial` on the first typed digit/sign so
//      typing replaces it while Enter keeps `initial` and arrows/backspace edit it (#10).
//
// enquirer is not maintained at the moment (2.4.1, 2023). This file is the one place that
// knows it, so that it can be mended here, or replaced, without a change for the callers.

// Set when the input ended under an open prompt; it is the reason that prompt was cancelled.
let inputEnded;

function makeRunStoppedError() {
    const err = new Error('The run was stopped.');
    err.code = 'RUN_STOPPED';
    return err;
}

function cancelQuestionOnAbort(question) {
    if (!question || question.state?.closed || question.state?.cancelled) return;
    question.state.cancelled = question.state.submitted = true;
    try {
        if (question.stdout?.isTTY && typeof question.clear === 'function') {
            question.clear(question.state?.size || 0);
        }
    } catch { /* ignore output errors during abort */ }
    try {
        question.state.closed = true;
        question.emit('close');
    } catch { /* ignore close errors during abort */ }
    try {
        question.emit('cancel', '');
    } catch { /* ignore cancel errors during abort */ }
}

function setInputEnded(question) {
    const asked = typeof question.options?.message === 'string' ? ` "${question.options.message}"` : '';
    inputEnded = new Error(`The input ended before the question${asked} was answered. A prompt needs a terminal.`);
    inputEnded.code = 'PROMPT_INPUT_ENDED';
}

const RAW_NAV_KEYS = new Set([
    'up', 'down', 'left', 'right', 'escape', 'tab',
    'home', 'end', 'pageup', 'pagedown', 'delete', 'insert',
]);

function matchChoice(choices, raw) {
    const exact = choices.find((c) => {
        if (typeof c === 'string') return c === raw;
        return c?.name === raw || String(c?.value ?? '') === raw || c?.message === raw;
    });
    if (exact !== undefined) return exact;
    const lower = raw.toLowerCase();
    return choices.find((c) => {
        if (typeof c === 'string') return c.toLowerCase() === lower;
        return String(c?.name ?? '').toLowerCase() === lower
            || String(c?.value ?? '').toLowerCase() === lower
            || String(c?.message ?? '').toLowerCase() === lower;
    });
}

async function showChoiceError(question, text) {
    question.state.error = '\n' + question.styles.danger(`\n${question.symbols.pointer} ${text}`);
    await question.render();
    await question.alert();
    question.state.error = undefined;
}

const nonTtySources = new WeakMap();
const ttySessions = new WeakMap();

class NonTtyKeySource {
    constructor(stream) {
        this.stream = stream;
        this.queue = [];
        this.ended = Boolean(stream.readableEnded || stream.destroyed);
        this.lastWasCR = false;
        this.discardUntilNewline = false;
        this.midLine = false;
        this.activeListeners = [];

        readline.emitKeypressEvents(stream);

        this.handleKeypress = (str, rawKey) => {
            const key = keypress(str, rawKey);
            const isCR = key.name === 'return' || str === '\r';
            const isLF = key.name === 'enter' || str === '\n';
            if (isLF && this.lastWasCR) {
                this.lastWasCR = false;
                return;
            }
            this.lastWasCR = isCR;
            const isEnter = isCR || isLF;

            if (this.discardUntilNewline) {
                if (isEnter) this.discardUntilNewline = false;
                return;
            }
            this.queue.push({ str, key, isEnter });
            this.notifyAvailable();
        };

        this.handleEnd = () => {
            this.ended = true;
            this.notifyAvailable();
        };

        if (!this.ended) {
            stream.on('keypress', this.handleKeypress);
            stream.once('end', this.handleEnd);
            stream.once('close', this.handleEnd);
        }
    }

    notifyAvailable() {
        const fn = this.activeListeners[this.activeListeners.length - 1];
        if (fn) fn();
    }

    discardRestOfLine() {
        while (this.queue.length > 0) {
            const next = this.queue.shift();
            if (next.isEnter) {
                this.discardUntilNewline = false;
                return;
            }
        }
        this.discardUntilNewline = true;
    }

    attach(question, onKeypress) {
        const isChoicePrompt = question.type === 'select' || question.type === 'multiselect';
        const clearsOnRefusal = !isChoicePrompt && question.type !== 'form';
        let active = true;
        let pumping = false;
        let eofTimer = null;
        let usedRawKeys = false;
        let lineBuf = '';
        let sentEofEnter = false;
        let resetBeforeNextKey = false;

        const clearEofTimer = () => {
            if (eofTimer) {
                clearTimeout(eofTimer);
                eofTimer = null;
            }
        };

        const checkEof = () => {
            if (!active) return;
            const { state } = question;
            if (state.cancelled || state.closed) return;
            if (this.queue.length > 0 || pumping) {
                eofTimer = setTimeout(checkEof, 15);
                return;
            }
            if (state.submitted || state.validating) {
                eofTimer = setTimeout(checkEof, 25);
                return;
            }
            if (this.midLine && !sentEofEnter) {
                sentEofEnter = true;
                this.midLine = false;
                this.queue.push({ str: '\r', key: keypress('\r', { name: 'return' }), isEnter: true });
                void pump();
                return;
            }
            setInputEnded(question);
            question.cancel();
        };

        const dispatchEntry = async (entry) => {
            const { str, key, isEnter } = entry;
            if (!isChoicePrompt || usedRawKeys) {
                if (resetBeforeNextKey) {
                    resetBeforeNextKey = false;
                    if (typeof question.input === 'string') {
                        question.input = '';
                        question.cursor = 0;
                    }
                }
                await onKeypress(str, key);
                if (
                    isEnter &&
                    clearsOnRefusal &&
                    !question.state.submitted &&
                    !question.state.closed &&
                    !question.state.cancelled
                ) {
                    resetBeforeNextKey = true;
                }
                return;
            }

            const isNavOrSpecial = Boolean(key.ctrl || key.meta || key.option || RAW_NAV_KEYS.has(key.name));
            const isLeadingSpace = question.type === 'multiselect' && lineBuf === '' && key.name === 'space';
            if (isNavOrSpecial || isLeadingSpace) {
                usedRawKeys = true;
                await onKeypress(str, key);
                return;
            }

            if (isEnter) {
                const rawLine = lineBuf;
                lineBuf = '';
                if (rawLine === '') {
                    await onKeypress('\r', keypress('\r', { name: 'return' }));
                    return;
                }
                const choices = question.choices || [];
                const selectable = choices.filter((c) => !c.disabled && c.role !== 'separator' && c.role !== 'heading');
                const trimmed = rawLine.trim();

                if (question.type === 'select') {
                    const found = matchChoice(selectable, trimmed);
                    if (!found) {
                        if (/^\d+$/.test(trimmed)) {
                            for (const ch of trimmed) {
                                await onKeypress(ch, keypress(ch));
                            }
                            await onKeypress('\r', keypress('\r', { name: 'return' }));
                            return;
                        }
                        await showChoiceError(question, `Invalid choice: "${trimmed}"`);
                        return;
                    }
                    question.index = choices.indexOf(found);
                    await onKeypress('\r', keypress('\r', { name: 'return' }));
                    return;
                }

                const tokens = trimmed.split(',').map((s) => s.trim()).filter(Boolean);
                if (tokens.length === 0) {
                    await showChoiceError(question, 'Invalid choice: ""');
                    return;
                }
                const exactSingle = matchChoice(selectable, trimmed);
                if (/^\d+$/.test(trimmed) && !exactSingle) {
                    for (const ch of trimmed) {
                        await onKeypress(ch, keypress(ch));
                    }
                    await onKeypress('\r', keypress('\r', { name: 'return' }));
                    return;
                }
                const matched = [];
                for (const tok of tokens) {
                    const found = matchChoice(selectable, tok);
                    if (!found) {
                        await showChoiceError(question, `Invalid choice: "${tok}"`);
                        return;
                    }
                    matched.push(found);
                }
                const max = Number.isFinite(question.maxSelected) ? question.maxSelected : Infinity;
                for (const c of selectable) c.enabled = false;
                let count = 0;
                for (const c of matched) {
                    if (!c.enabled && count < max) {
                        c.enabled = true;
                        count++;
                    }
                }
                await onKeypress('\r', keypress('\r', { name: 'return' }));
                return;
            }

            if (key.name === 'backspace') {
                lineBuf = lineBuf.slice(0, -1);
                return;
            }

            if (typeof str === 'string' && str.length > 0 && str >= ' ') {
                lineBuf += str;
            }
        };

        const pump = async () => {
            if (pumping || !active) return;
            pumping = true;
            clearEofTimer();
            try {
                while (active && this.queue.length > 0) {
                    const { state } = question;
                    if (state.cancelled || state.closed || state.submitted) break;
                    const entry = this.queue.shift();
                    this.midLine = !entry.isEnter;
                    await dispatchEntry(entry);
                }
            } finally {
                pumping = false;
                if (active && this.ended && this.queue.length === 0) {
                    clearEofTimer();
                    eofTimer = setTimeout(checkEof, 15);
                }
            }
        };

        const listener = () => {
            if (!active) return;
            if (this.queue.length > 0) void pump();
            else if (this.ended) {
                clearEofTimer();
                eofTimer = setTimeout(checkEof, 15);
            }
        };
        this.activeListeners.push(listener);

        if (typeof this.stream.resume === 'function' && !this.ended) {
            this.stream.resume();
        }
        // Defer the initial pump by one turn so async initialize() (e.g. TogglePrompt)
        // finishes setting initial value before queued keys are delivered.
        const kick = () => {
            if (!active) return;
            if (this.queue.length > 0) void pump();
            else if (this.ended) eofTimer = setTimeout(checkEof, 15);
        };
        if (this.queue.length > 0 || this.ended) {
            setImmediate(kick);
        }

        return () => {
            active = false;
            clearEofTimer();
            const idx = this.activeListeners.lastIndexOf(listener);
            if (idx !== -1) this.activeListeners.splice(idx, 1);
            if (this.midLine && !question.state.cancelled) {
                this.discardRestOfLine();
            }
            this.midLine = false;
            if (this.activeListeners.length === 0) {
                if (typeof this.stream.pause === 'function' && !this.ended) {
                    this.stream.pause();
                }
            } else if (this.queue.length > 0 || this.ended) {
                this.notifyAvailable();
            }
        };
    }
}

function getNonTtySource(stream) {
    let source = nonTtySources.get(stream);
    if (!source) {
        source = new NonTtyKeySource(stream);
        nonTtySources.set(stream, source);
    }
    return source;
}

const listen = keypress.listen;
keypress.listen = (question, onKeypress) => {
    const { stdin } = question;
    if (stdin && !stdin.isTTY) {
        return getNonTtySource(stdin).attach(question, onKeypress);
    }

    let ttySession = null;
    if (stdin && stdin.isTTY) {
        ttySession = ttySessions.get(stdin);
        if (!ttySession) {
            ttySession = { count: 0, initialRaw: Boolean(stdin.isRaw) };
            ttySessions.set(stdin, ttySession);
        }
        ttySession.count++;
        if (ttySession.count > 1) ttySession.shared = true;
    }

    const stop = listen(question, onKeypress);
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
        setInputEnded(question);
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
        if (ttySession) {
            ttySession.count = Math.max(0, ttySession.count - 1);
            if (ttySession.count > 0) {
                try {
                    stdin.setRawMode(true);
                    if (typeof stdin.resume === 'function') stdin.resume();
                } catch { /* ignore closed tty */ }
            } else {
                ttySessions.delete(stdin);
                // A question that was alone leaves the terminal as enquirer leaves it.
                if (ttySession.shared) {
                    try {
                        stdin.setRawMode(ttySession.initialRaw);
                    } catch { /* ignore closed tty */ }
                }
            }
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
            if ((method === 'up' || method === 'down') && !Number.isFinite(this.toNumber(this.input))) {
                this.input = '0';
            }
            const res = orig.apply(this, rest);
            if (method === 'up' || method === 'down') {
                this.cursor = String(this.input).length;
            }
            return res;
        };
    }
}

// Patch ArrayPrompt.prototype.number once so digit keys cannot select/toggle disabled
// choices or separators (on both immediate and delayed multi-digit timer paths).
const ARRAY_NUM_PATCHED = Symbol.for('@fnet/prompt.arrayNumberDisabledPatched');
if (!ArrayPrompt.prototype[ARRAY_NUM_PATCHED]) {
    ArrayPrompt.prototype[ARRAY_NUM_PATCHED] = true;
    ArrayPrompt.prototype.number = function patchedArrayNumber(n) {
        this.num += n;

        const applyNumber = (num) => {
            const i = Number(num);
            if (i > this.choices.length - 1) return this.alert();

            const focused = this.focused;
            const choice = this.choices.find((ch) => i === ch.index);
            if (!choice || this.isDisabled(choice) || choice.role === 'separator') {
                return this.alert();
            }

            if (!choice.enabled && this.selected.length >= this.maxSelected) {
                return this.alert();
            }

            if (this.visible.indexOf(choice) === -1) {
                const choices = utils.reorder(this.choices);
                const actualIdx = choices.indexOf(choice);

                if (focused.index > actualIdx) {
                    const start = choices.slice(actualIdx, actualIdx + this.limit);
                    const end = choices.filter((ch) => !start.includes(ch));
                    this.choices = start.concat(end);
                } else {
                    const pos = actualIdx - this.limit + 1;
                    this.choices = choices.slice(pos).concat(choices.slice(0, pos));
                }
            }

            this.index = this.choices.indexOf(choice);
            this.toggle(this.focused);
            return this.render();
        };

        clearTimeout(this.numberTimeout);

        return new Promise((resolve) => {
            const len = this.choices.length;
            const num = this.num;

            const handle = (val = false, res) => {
                clearTimeout(this.numberTimeout);
                if (val) res = applyNumber(num);
                this.num = '';
                resolve(res);
            };

            if (num === '0' || (num.length === 1 && Number(num + '0') > len)) {
                return handle(true);
            }

            if (Number(num) > len) {
                return handle(false, this.alert());
            }

            this.numberTimeout = setTimeout(() => handle(true), this.delay);
        });
    };
}

/**
 * Creates and handles interactive command-line prompts
 * @param {Input} args - Prompt configuration object or array of configurations
 * @param {Object} [options] - Optional execution options
 * @param {AbortSignal} [options.signal] - Optional signal that aborts the open prompt with code RUN_STOPPED
 * @returns {Promise<Output>} Object containing prompt responses
 * @throws {Error} With code RUN_STOPPED when aborted via options.signal, PROMPT_CANCELLED when
 *   the user cancels (ctrl+c), and PROMPT_INPUT_ENDED when the input ends before an answer (no terminal)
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
export default async (args, options = {}) => {
    const signal = options?.signal;
    if (signal?.aborted) {
        throw makeRunStoppedError();
    }

    if (Array.isArray(args)) {
        args = args.map((item, index) => {
            if (typeof item === 'object' && item !== null) {
                item.type = item.type || 'input';
                item.name = item.name || `input_${index}`;
            }
            return item;
        });
    } else if (typeof args === 'object' && args !== null) {
        args.type = args.type || 'input';
        args.name = args.name || 'input';
    }

    const asker = globalThis[ASKER_KEY]?.getStore?.();
    if (asker && typeof asker.ask === 'function') {
        if (!signal) {
            return await asker.ask(args, options);
        }
        let onAbort;
        let aborted = false;
        const askPromise = Promise.resolve().then(() => asker.ask(args, options));
        const abortPromise = new Promise((_, reject) => {
            onAbort = () => {
                aborted = true;
                askPromise.catch(() => {});
                reject(makeRunStoppedError());
            };
            signal.addEventListener('abort', onAbort, { once: true });
        });
        try {
            return await Promise.race([askPromise, abortPromise]);
        } catch (error) {
            if (aborted || signal.aborted) throw makeRunStoppedError();
            throw error;
        } finally {
            signal.removeEventListener('abort', onAbort);
        }
    }

    const abortState = signal ? { signal, aborted: false, question: null } : null;
    const onAbort = abortState ? () => {
        if (abortState.aborted) return;
        abortState.aborted = true;
        const question = abortState.question;
        abortState.question = null;
        if (question && !question.state?.closed && !question.state?.cancelled) {
            cancelQuestionOnAbort(question);
        }
    } : null;

    if (abortState) {
        signal.addEventListener('abort', onAbort, { once: true });
    }

    inputEnded = undefined;
    try {
        let res;
        if (abortState) {
            // Dedicated Enquirer instance per signalled call so concurrent prompts
            // never overwrite each other's abort state.
            const enquirer = new Enquirer();
            enquirer.on('prompt', (question) => {
                abortState.question = question;
                const origInit = question.initialize?.bind(question);
                if (origInit) {
                    question.initialize = async () => {
                        if (abortState.aborted) {
                            cancelQuestionOnAbort(question);
                            return;
                        }
                        return origInit();
                    };
                }
                const origStart = question.start?.bind(question);
                if (origStart) {
                    question.start = (...startArgs) => {
                        if (abortState.aborted) {
                            cancelQuestionOnAbort(question);
                            return;
                        }
                        return origStart(...startArgs);
                    };
                }
                const origRender = question.render?.bind(question);
                if (origRender) {
                    question.render = (...renderArgs) => {
                        if (abortState.aborted) return;
                        return origRender(...renderArgs);
                    };
                }
                if (abortState.aborted) {
                    queueMicrotask(() => cancelQuestionOnAbort(question));
                }
            });
            res = await enquirer.prompt(args);
        } else {
            res = await prompt(args);
        }
        if (abortState?.aborted) throw makeRunStoppedError();
        return res;
    } catch (error) {
        if (abortState?.aborted) throw makeRunStoppedError();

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
    } finally {
        if (abortState) {
            abortState.question = null;
            signal.removeEventListener('abort', onAbort);
        }
    }
};
