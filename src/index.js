import Enquirer from 'enquirer';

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

/**
 * Creates and handles interactive command-line prompts
 * @param {Input} args - Prompt configuration object or array of configurations
 * @returns {Promise<Output>} Object containing prompt responses
 * @throws {Error} When prompt validation fails or user cancels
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

    return await prompt(args);
};
