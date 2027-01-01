# @fnet/prompt

The `@fnet/prompt` project offers a straightforward way to gather user input through command-line prompts. Built on top of the Enquirer library, it simplifies the process of defining and collecting responses, making it useful for developers who need a quick and easy solution for interactive command-line applications.

## How It Works

This project leverages the Enquirer library to present prompts to users in the command line. By defining the prompts in an array or object, users can specify the type and name of each prompt. If not provided, default values are assigned. Once configured, the prompts are displayed, and the user's input is collected for further processing.

## Key Features

- **Type Flexibility**: Automatically assigns a default type of 'input' if not specified, ensuring a smoother user experience.
- **Dynamic Prompt Naming**: Generates default names for prompts, allowing for consistent identification of responses.
- **Enquirer Integration**: Utilizes the Enquirer library to manage and display prompts, offering reliability and ease of use.
- **Cancellation Support**: Accepts an optional second argument `{ signal }` (`AbortSignal`) that closes the prompt, clears the line, restores terminal raw mode, removes its listener on completion, and rejects with `code: 'RUN_STOPPED'`.
- **Host Asker Routing**: When run inside an active `AsyncLocalStorage` at `globalThis[Symbol.for('fnet.asker')]` whose store provides `{ version: 1, ask(questions, options) }`, questions (with default `type` and `name` filled in) are routed to `store.ask` instead of the terminal, forwarding `options.signal` and rejecting with `code: 'RUN_STOPPED'` on abort.

## Conclusion

The `@fnet/prompt` project serves as a helpful tool for developers when user input is needed in command-line applications. Its integration with Enquirer provides a simple and reliable interface, handling user prompts effectively with minimal setup.