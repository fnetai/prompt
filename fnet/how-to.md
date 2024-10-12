# Developer Guide for @fnet/prompt

## Overview

The `@fnet/prompt` library is designed to simplify the process of gathering user input in Node.js applications. By leveraging the `enquirer` module, it allows developers to easily create interactive command-line prompts. The library automates setting up default configurations for user prompts, making it easier to gather input with minimal setup.

## Installation

To install the library, use either npm or yarn:

```bash
npm install @fnet/prompt
```

or

```bash
yarn add @fnet/prompt
```

## Usage

The primary functionality of `@fnet/prompt` is encapsulated in a default exported function. This function takes an argument or an array of arguments to specify the prompts you wish to display. Let's dive into how you can use it in your projects.

### Basic Usage

Here is a basic example of how to use the library:

```javascript
import prompt from '@fnet/prompt';

async function gatherInput() {
    // Define the prompt questions
    const questions = [
        {
            type: 'input',
            name: 'username',
            message: 'What is your username?'
        },
        {
            type: 'password',
            name: 'password',
            message: 'Enter your password'
        }
    ];

    // Execute the prompt
    const responses = await prompt(questions);

    console.log('User Responses:', responses);
}

gatherInput();
```

### Single Prompt

For a single prompt, you can pass an object directly:

```javascript
import prompt from '@fnet/prompt';

async function singlePrompt() {
    const response = await prompt({
        type: 'input',
        message: 'Please enter your email:',
        name: 'email'
    });

    console.log('Email:', response.email);
}

singlePrompt();
```

## Examples

Below are some example scenarios showcasing how to use `@fnet/prompt` for typical use cases:

### Multiple Choice

To gather input for a multiple-choice question:

```javascript
import prompt from '@fnet/prompt';

async function multipleChoicePrompt() {
    const response = await prompt({
        type: 'select',
        name: 'favoriteColor',
        message: 'What is your favorite color?',
        choices: ['Red', 'Green', 'Blue']
    });

    console.log('Selected Color:', response.favoriteColor);
}

multipleChoicePrompt();
```

### Confirm Prompt

Prompting the user for a yes/no confirmation:

```javascript
import prompt from '@fnet/prompt';

async function confirmAction() {
    const response = await prompt({
        type: 'confirm',
        name: 'confirm',
        message: 'Do you want to proceed?'
    });

    console.log('Confirmed:', response.confirm);
}

confirmAction();
```

## Acknowledgement

This library utilizes the `enquirer` library, ensuring a robust and flexible way to create prompts for user input in command-line applications.