import Enquirer from 'enquirer';
import keypress from 'enquirer/lib/keypress.js';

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
// Both are mended where enquirer starts to listen for keys. Stopping no longer throws for an
// interface that is closed, and the end of the input cancels a prompt that is still open,
// with an error that says so.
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

    inputEnded = undefined;
    try {
        return await prompt(args);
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
