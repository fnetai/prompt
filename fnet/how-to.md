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
        skip: ({ hasAccount }) => !hasAccount
    }
]);
```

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

## Error Handling

```javascript
try {
    const response = await prompt({
        message: 'Enter data:',
        validate: value => {
            if (!value) throw new Error('Value required');
            return true;
        }
    });
} catch (error) {
    console.error('Prompt failed:', error);
}
```
