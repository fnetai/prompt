# Developer Guide for @fnet/prompt

## Overview

The `@fnet/prompt` library provides a streamlined interface for creating interactive command-line prompts in Node.js applications. It wraps the powerful `enquirer` library, offering simplified configuration and sensible defaults while maintaining full access to Enquirer's capabilities.

## Installation

```bash
npm install @fnet/prompt
# or
yarn add @fnet/prompt
```

## Usage

The library exports a single async function that handles both single prompts and arrays of prompts.

### Basic Usage

Single prompt:
```javascript
import prompt from '@fnet/prompt';

const response = await prompt({
    message: 'What is your name?'
    // type defaults to 'input'
    // name defaults to 'input'
});
console.log(response); // { input: 'John' }
```

Multiple prompts:
```javascript
const responses = await prompt([
    {
        message: 'Username?',
        // name defaults to 'input_0'
    },
    {
        type: 'password',
        message: 'Password?',
        // name defaults to 'input_1'
    }
]);
```

### Prompt Types

The library supports all Enquirer prompt types:

#### Text Input
```javascript
await prompt({
    type: 'input',
    name: 'username',
    message: 'Enter username:',
    initial: 'guest'
});
```

#### Password
```javascript
await prompt({
    type: 'password',
    name: 'secret',
    message: 'Enter password:'
});
```

#### Selection
```javascript
await prompt({
    type: 'select',
    name: 'color',
    message: 'Choose color:',
    choices: ['red', 'blue', 'green']
});
```

#### Multiple Selection
```javascript
await prompt({
    type: 'multiselect',
    name: 'toppings',
    message: 'Select toppings:',
    choices: [
        { name: 'cheese', value: 'cheese' },
        { name: 'pepperoni', value: 'pepperoni' },
        { name: 'mushrooms', value: 'mushrooms' }
    ]
});
```

#### Confirmation
```javascript
await prompt({
    type: 'confirm',
    name: 'proceed',
    message: 'Continue?',
    initial: true
});
```

#### Number Input
```javascript
await prompt({
    type: 'number',
    name: 'age',
    message: 'Enter age:',
    initial: 18
});
```

### Advanced Features

#### Input Validation
```javascript
await prompt({
    type: 'input',
    name: 'email',
    message: 'Enter email:',
    validate: value => {
        return value.includes('@') || 'Please enter a valid email';
    }
});
```

#### Custom Formatting
```javascript
await prompt({
    type: 'input',
    name: 'username',
    message: 'Username:',
    format: value => value.toLowerCase(),
    result: value => value.trim()
});
```

#### Conditional Prompts
```javascript
await prompt([
    {
        type: 'confirm',
        name: 'hasAccount',
        message: 'Do you have an account?'
    },
    {
        type: 'input',
        name: 'email',
        message: 'Enter email:',
        // `this` is the question; the answers so far are in this.enquirer.answers
        skip() { return !this.enquirer.answers.hasAccount; }
    }
]);
```

enquirer calls `skip` with the name and the value of the question, not with the answers, so
the function reads the earlier answers from `this.enquirer.answers`. A skipped question
still has its key in the response, with an empty string.

## Response Handling

The prompt function returns a Promise that resolves to an object containing the responses:

- Single prompt: `{ [name]: value }`
- Multiple prompts: `{ [name1]: value1, [name2]: value2, ... }`

## Notes

- The library automatically assigns defaults:
  - `type` defaults to 'input'
  - `name` defaults to 'input' for single prompts or 'input_n' for arrays
- All Enquirer options are supported through direct pass-through
- Custom prompt types from Enquirer can be used directly

## Cancel and no terminal

A question can end without an answer: the user cancels it (ctrl+c or escape), or the input
ends before an answer came, as in a program that runs without a terminal. From 0.2.17 on,
both reject the promise with an `Error` that has a `code`:

| Case | `error.code` | `error.message` |
| --- | --- | --- |
| ctrl+c, escape | `PROMPT_CANCELLED` | `The question was cancelled.` |
| the input ended | `PROMPT_INPUT_ENDED` | `The input ended before the question "..." was answered. A prompt needs a terminal.` |

```javascript
try {
    const response = await prompt({ message: 'Enter data:', required: true });
} catch (error) {
    if (error.code === 'PROMPT_CANCELLED') process.exit(130);
    throw error;
}
```

An answer that comes through a pipe (`echo Ada | my-program`) is accepted for one question.

## In a Flownet flow

A flow asks with the `prompt` step; the build adds this package to the project.

```yaml
main:
  steps:
    - ask:
        prompt: What is your name?
        result: answer

    - finish:
        return: e::'Hello, ' + v::answer.input + '!'
```

The value of `prompt` is the question as a text, one question as an object, or several
questions as a list inside a list (`- - name: ...`). A function is written after `e::`:

```yaml
    - ask:
        prompt:
          name: email
          message: Email?
          validate: "e::(value) => value.includes('@') || 'Enter an email address'"
        result: answer
```

`examples/` in the repository has one flow for each prompt type.
