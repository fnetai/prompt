---
tags:
  - prompt
  - flownet
  - flow
  - cli
  - terminal
  - enquirer
  - reference

summary: |
  The reference for `@fnet/prompt` and the `prompt` step of a flow: the Flownet node that asks
  a question in a terminal and gives the answer back. It covers what the node is for, the four
  ways to write the step, the shape of the answer, the options of a question, functions written
  with `e::`, every prompt type with the keys it takes and what it answers, choices, several
  questions in one step, a question that depends on an earlier answer, what happens on ctrl+c
  and without a terminal, the call from JavaScript, and the known limits.

queries:
  # Questions
  - "Does a prompt step work when the flow is an MCP tool?"
  - "Can a prompt step ask an MCP client instead of the terminal?"
  - "Can a prompt step ask in an MCP resource or a prompt-template?"
  - "Can another node that calls @fnet/prompt ask an MCP client or an A2A agent?"
  - "What is globalThis[Symbol.for('fnet.asker')]?"
  - "What happens to a prompt step in a flow that runs as an HTTP server?"
  - "Why do I get PROMPT_NOT_ASKED?"
  - "How do I ask the user a question in a flow?"
  - "What is the prompt step of a flow?"
  - "What is @fnet/prompt?"
  - "What does a prompt step give back?"
  - "Which prompt types does @fnet/prompt support?"
  - "Which options does a question take?"
  - "How do I ask several questions in one step?"
  - "How do I ask a question only when an earlier answer was yes?"
  - "How do I let the user pick from a list in the terminal?"
  - "How do I ask for a password in a flow?"
  - "How do I check an answer and ask again?"
  - "How do I pass a function such as validate to a prompt step?"
  - "How do I get the value of a choice and not its name?"
  - "What happens when the user presses ctrl+c at a question?"
  - "Can a flow that asks questions run without a terminal?"
  - "Can an agent or a script answer the questions of a flow?"
  - "How do I answer several questions of a flow through a pipe?"
  - "How do I choose an option of a select from a script?"
  - "Does @fnet/prompt support everything enquirer supports?"
  - "How do I build an interactive command line program with Flownet?"

  # Noun/keyword phrases
  - "prompt step"
  - "@fnet/prompt"
  - "enquirer in Flownet"
  - "interactive CLI flow"
  - "terminal user interaction"
  - "input password invisible numeral confirm toggle"
  - "select multiselect autocomplete sort"
  - "list scale survey snippet form basicauth quiz"
  - "choices name message value hint disabled"
  - "validate result format skip initial"
  - "PROMPT_CANCELLED"
  - "PROMPT_INPUT_ENDED"
  - "key bindings of a prompt"

  # Imperative/task forms
  - "Ask a question in the terminal from a flow"
  - "Write a prompt step"
  - "Ask for a number"
  - "Ask a yes or no question"
  - "Show a menu in the terminal"
  - "Catch a cancelled question"
  - "Call @fnet/prompt from JavaScript"

  # Symptoms
  - "my prompt step asks only the first question"
  - "the answer is stored under input"
  - "the if key next to prompt is ignored"
  - "select returns the name and not the value"
  - "ERR_USE_AFTER_CLOSE: readline was closed"
  - "The question was cancelled."
  - "The input ended before the question was answered. A prompt needs a terminal."
  - "Browser build cannot require() Node.js builtin: \"readline\""
  - "the flow hangs when it runs without a terminal"
  - "max does not stop a typed number in a numeral prompt"
  - "a skipped question gives an empty text"
  - "Nested mappings are not allowed in compact mappings"
  - "enabled: true on a choice does not preselect it"
---

# `@fnet/prompt` and the `prompt` step

`@fnet/prompt` is the Flownet node that asks a question in a terminal and gives the answer
back. In a flow it is a step of its own: `prompt:`.

```yaml
main:
  steps:
    - ask:
        prompt: What is your name?
        result: answer

    - finish:
        return: e::'Hello, ' + v::answer.input + '!'
```

```text
$ fnet build
$ fnet cli
? What is your name? › Ada
Hello, Ada!
```

## What it is for

A program that runs in a terminal often has to stop and wait for the one in front of it: for a
name, a choice, a yes or a no. That one is the actor of the program. It is a person at a
keyboard, or an agent that drives a terminal. The terminal is a place of interaction as much as
a web page is, and `@fnet/prompt` is how a Flownet flow or node interacts there.

The node is a thin layer over [enquirer](https://github.com/enquirer/enquirer). Whatever
enquirer can ask, the node can ask: the question object is passed on as it is. The layer exists
for three reasons:

- **Defaults.** A question with only a text is enough: the type is `input`, the answer is named
  `input`.
- **Repair.** enquirer 2.4.1 is the latest version (2023) and is not maintained. The node mends
  what breaks on current runtimes; see "Cancel and no terminal".
- **One place.** Flows, nodes and the Flownet CLI itself ask through this node. If enquirer is
  replaced one day, it is replaced here, and nothing that asks has to change.

Where it is used:

| Where | How |
| --- | --- |
| a flow | the `prompt:` step |
| a node, any JavaScript | `import prompt from '@fnet/prompt'` |
| the Flownet CLI | its own questions (`fbin setup`, `fbin install`, `fnode input`, `fnode express` ...) |
| `@fnet/object-from-schema` | asks for a whole object, one question for each property of a JSON Schema |

## The step

A step with the key `prompt` is a call to the node. The build turns it into
`call: npm:@fnet/prompt` and adds `@fnet/prompt` to the dependencies of the project; nothing is
imported or installed by hand.

There are four ways to write it.

**1. A text.** The text is the question.

```yaml
- ask:
    prompt: What is your name?
    result: answer            # { input: "Ada" }
```

**2. A text with `args`.** The text stays the question; `args` adds other options.

```yaml
- ask:
    prompt: Which city?
    args:
      name: city
      initial: Paris
    result: answer            # { city: "Paris" } when the user only presses enter
```

**3. An object.** One question with all its options. An `args` key of the step is not used in
this form.

```yaml
- ask:
    prompt:
      type: select
      name: color
      message: Pick a color
      choices: [red, green, blue]
    result: answer            # { color: "green" }
```

**4. A list inside a list.** Several questions, asked one after another, answered as one object.

```yaml
- ask:
    prompt:
      - - name: first
          message: First name?
        - name: last
          message: Last name?
        - type: confirm
          name: ok
          message: Is that right?
    result: answer            # { first: "Ada", last: "Lovelace", ok: true }
```

The second dash matters. A step passes a plain list as separate arguments, and the node reads
its first argument only: with one dash, the first question is asked and the others are dropped
without a word. The outer list has one item, the list of questions.

The same call can be written out in full, which is what the build makes of all four forms:

```yaml
- ask:
    call: npm:@fnet/prompt
    args:
      type: confirm
      name: ok
      message: Continue?
    result: answer
```

### The answer

The step gives an object with one key for each question: the `name` of the question and its
answer. `result: <variable>` of the step stores that object; later steps read
`v::<variable>.<name>`.

| Question | Key of the answer |
| --- | --- |
| has `name` | that name |
| one question without `name` | `input` |
| a list of questions without `name` | `input_0`, `input_1`, ... by position |

The type of the value depends on the prompt type: a text, a number, `true` or `false`, a list
or an object. The table in "Prompt types" has it for each type.

### Building and running

A flow that asks is built and run like any flow: `fnet build`, then `fnet cli` (or the built
program, `bun ./dist/cli/esm/index.js` in `.workspace/`). The question is drawn in the terminal
the program was started from, also when it is started through `frun`.

With the Bun runtime (`runtime.type: bun`, the default of a new project) the build also tries a
browser version of the flow, the page. A browser has no terminal, so for a flow with a
question the page cannot be built. Since the Flownet CLI 1.29.0 the build leaves it out and
says so, and the library and the program are built:

```text
Warning: the page of this project (dist/app) was not built: Browser build cannot require() Node.js builtin: "readline". ...
```

`features: app: false` leaves the page out without the line. Up to 1.28.0 the whole build
stopped with that error unless the project said `app: false`.

## A question

These options are the same for every prompt type.

| Option | Value | Meaning |
| --- | --- | --- |
| `type` | text | the prompt type; `input` when left out |
| `name` | text | the key of the answer |
| `message` | text | the question; the only option that is required |
| `initial` | a value or a function | the answer when the user only presses enter; for a list of choices, where the pointer starts or what is preselected |
| `required` | `true` | the question stays open while the answer is empty |
| `validate` | function | gets the answer; returns `true`, or a text that is shown as the error while the question stays open |
| `result` | function | gets the submitted answer; what it returns is what the flow gets |
| `format` | function | changes what is shown in the terminal, not the answer |
| `skip` | `true` or a function | the question is not asked; its answer is an empty text |
| `hint` | text | shown after the question until the user types |
| `header`, `footer` | text | a line above and a line below the question |
| `prefix` | text | takes the place of the `?` in front of the question |

Any other key is passed on to enquirer unchanged, so an option of enquirer that is not named
here still works.

### Functions

YAML has no functions, so a function is written as an expression after `e::`. The build
copies it into the generated JavaScript as it stands.

```yaml
- ask:
    prompt:
      name: email
      message: Email?
      validate: "e::(value) => value.includes('@') || 'Enter an email address'"
      result: e::(value) => value.trim().toLowerCase()
    result: answer
```

- Put the whole value in quotes when the expression has `: ` or ` #` in it; otherwise YAML
  takes it apart before Flownet sees it.
- Inside a function written with the word `function`, `this` is the question as enquirer runs
  it. An arrow function has no `this` of its own. `this.focused` is the choice under the
  pointer, `this.map(names)` turns names of choices into `{ name: value }`, and
  `this.enquirer.answers` holds the answers given so far in the same list of questions.
- `result` appears twice in such a step, with two meanings. Inside `prompt:` it is the function
  of the question. On the step it is the name of the variable that takes the answers.

## Prompt types

Every type below was run in a terminal; the last column is what the flow received.

| `type` | What the user does | Answer | Example |
| --- | --- | --- | --- |
| `input` (default) | types a line, enter | text | `{ input: "Ada" }` |
| `password` | types; stars are shown | text | `{ secret: "hunter2" }` |
| `invisible` | types; nothing is shown | text | `{ token: "abc123" }` |
| `numeral`, also `number` | types a number, or steps with up and down | number | `{ seats: 4 }` |
| `confirm` | presses `y` or `n` (no enter), or enter for the default | `true` or `false` | `{ ok: true }` |
| `toggle` | moves a switch between two labels, enter | `true` or `false` | `{ dark: true }` |
| `select` | moves the pointer, enter | the name of the choice | `{ color: "green" }` |
| `multiselect` | space on each choice, enter | list of names | `{ toppings: ["cheese", "ham"] }` |
| `autocomplete` | types to filter the list, enter | the name of the choice | `{ fruit: "Blackberry" }` |
| `sort` | moves choices with shift+up and shift+down, enter | list of names in the new order | `{ order: ["cost", "speed", "quality"] }` |
| `list` | types values on one line, enter | list of texts | `{ tags: ["a", "b", "c"] }` |
| `scale` | sets a point on a scale for each line, enter | object: index of the point for each choice | `{ rating: { service: 1, price: 0 } }` |
| `survey` | the same, drawn another way | the same | `{ feedback: { service: 1, price: 0 } }` |
| `snippet` | fills the blanks of a text, enter | object with `values` and `result` | see below |
| `form` | fills several fields, enter | object: one key for each field | `{ user: { firstname: "Ada", lastname: "Lovelace" } }` |
| `basicauth` | types a user name and a password | `true` when both match | `{ auth: true }` |
| `quiz` | picks one choice, enter | object with `selectedAnswer`, `correctAnswer`, `correct` | see below |

`text` is accepted as a type and behaves like `input`. `editable` exists in enquirer but is not
documented there and gave no usable answer; it is left out.

### Text: `input`, `password`, `invisible`

`initial` is the answer for enter alone. With `multiline: true` enter starts a new line and
enter on an empty line submits; the answer keeps its line ends, the last one too
(`"line1\nline2\n"`).

### Numbers: `numeral`

```yaml
prompt:
  type: numeral
  name: seats
  message: How many seats?
  initial: 2
  min: 1
  max: 10
  float: false
  validate: "e::(value) => value <= 10 || 'At most 10 seats'"
```

| Option | Meaning |
| --- | --- |
| `initial` | the number to start from |
| `float: false` | the answer is rounded to a whole number (`3.7` gives `4`) |
| `round: true` | the same rounding |
| `minor`, `major` | the step of up/down (1) and of shift+up/shift+down (10) |
| `min`, `max` | the limits of the up and down keys |

`min` and `max` do not check what is typed: with `max: 10`, a typed `50` is accepted. A range
needs `validate`, as in the example.

### Yes or no: `confirm`, `toggle`

`confirm` shows `(y/N)` or `(Y/n)`; `initial: true` makes yes the answer for enter. `toggle`
shows two labels, `enabled` and `disabled`; the answer is `true` for the enabled one. Left,
right, up, down, space and tab all move the switch.

### Choices: `select`, `multiselect`, `autocomplete`, `sort`

These types take `choices`. A choice is a text, or an object:

| Key of a choice | Meaning |
| --- | --- |
| `name` | the key of the choice; this is what the answer holds |
| `message` | what is shown; the name when left out |
| `value` | what the choice stands for; reached through a `result` function |
| `hint` | a text shown next to the choice |
| `disabled` | `true`, or a text shown as the reason; the choice cannot be picked |
| `choices` | a list of choices under this one: a group |
| `role: separator` | a line between choices; the pointer steps over it |

Options of the question:

| Option | Types | Meaning |
| --- | --- | --- |
| `initial` | `select`, `autocomplete` | name or index of the choice the pointer starts on |
| `initial` | `multiselect` | list of names that are selected from the start (`enabled: true` on a choice does not do this) |
| `maxSelected` | `multiselect` | the largest number of choices; one more is refused |
| `limit` | all | number of choices shown at once; the list scrolls with the pointer |
| `multiple: true` | `autocomplete` | space selects, the answer is a list |
| `suggest` | `autocomplete` | function `(input, choices) => choices` that does the filtering |
| `numbered: true` | `sort` | shows a number in front of each choice |

The answer holds names. To get values, give the question a `result` function:

```yaml
prompt:
  type: select
  name: color
  message: Pick a color
  choices:
    - { name: red, message: Red, value: "#ff0000" }
    - { name: green, message: Green, value: "#00ff00" }
  result: e::function() { return this.focused.value }       # "#00ff00"
```

```yaml
prompt:
  type: multiselect
  name: colors
  message: Colors?
  choices:
    - { name: red, message: Red, value: "#ff0000" }
    - { name: blue, message: Blue, value: "#0000ff" }
  result: e::function(names) { return Object.values(this.map(names)) }   # ["#ff0000", "#0000ff"]
```

`this.map(names)` alone gives `{ red: "#ff0000", blue: "#0000ff" }`.

In a `multiselect` with groups, space on a group selects all of it, and the answer holds the
name of the group as well as the names of its choices (`["files", "read", "write"]`).

### One line, many values: `list`

The line is split on a comma and the spaces after it. `separator` sets another one
(`separator: ";"`). Spaces before a separator stay in the item (`"a, b ,c"` gives
`["a", "b ", "c"]`); trim in a `result` function when that matters.

### Ratings: `scale`, `survey`

```yaml
prompt:
  type: scale
  name: rating
  message: Rate us
  scale:
    - { name: "1", message: Bad }
    - { name: "2", message: OK }
    - { name: "3", message: Good }
  choices:
    - { name: service, message: The service }
    - { name: price, message: The price }
```

Each choice is a line and each item of `scale` a point on it. Left and right move the point, up
and down change the line. The answer gives, for each choice, the index of its point counted from
0, not the name of the point: `{ service: 1, price: 0 }`. A line starts on index 2 unless the
choice has `initial`.

### Fill the blanks: `snippet`

```yaml
prompt:
  type: snippet
  name: pkg
  message: Fill out the fields
  template: "name: ${name}, version: ${version}"
  fields:
    - { name: version, initial: 0.1.0 }
```

The user fills the `${...}` places in the text itself; tab or down goes to the next one. The
answer has two parts:
`{ values: { name: "demo", version: "0.1.0" }, result: "name: demo, version: 0.1.0" }`.

### Several fields at once: `form`

```yaml
prompt:
  type: form
  name: user
  message: Your details
  choices:
    - { name: firstname, message: First name, initial: Ada }
    - { name: lastname, message: Last name }
```

All fields are on the screen together; down or tab goes to the next field and enter submits all
of them. The answer is one object under the name of the question:
`{ user: { firstname: "Ada", lastname: "Lovelace" } }`. Compared with a list of questions, a
form lets the user go back to a field before submitting.

### A check: `basicauth`, `quiz`

`basicauth` takes `username` and `password`, asks for both and answers `true` when both match
and `false` when not. What was typed is not returned. `showPassword: true` shows the password
while it is typed.

`quiz` is a `select` that knows the right answer: `correctChoice` is its index in `choices`.
The answer is `{ selectedAnswer: "Paris", correctAnswer: "Paris", correct: true }`.

## Keys

| Key | Does |
| --- | --- |
| enter | submits |
| ctrl+c, escape | cancels the question |
| ctrl+g | puts the question back to its first state |
| left, right, ctrl+a, ctrl+e | move the cursor in a text |
| up, down | move the pointer in a list; change a number by 1 |
| shift+up, shift+down | move a choice (`sort`); change a number by 10 |
| space | selects a choice (`multiselect`); moves a `toggle` |
| `a`, `i` | select all, invert the selection (`multiselect`) |
| a digit | moves the pointer to the choice with that index, counted from 0; in a `multiselect` it also selects it |
| tab, shift+tab | next and previous field (`form`, `snippet`, `basicauth`) |
| `y`, `n` | answer a `confirm` at once |

## More than one question

**In one step.** The list inside a list asks the questions one after another and gives one
object. A question can look at the answers before it:

```yaml
- ask:
    prompt:
      - - type: confirm
          name: member
          message: Are you a member?
        - name: number
          message: Member number?
          skip: e::function() { return !this.enquirer.answers.member }
    result: answer            # { member: false, number: "" }
```

A skipped question still has its key in the answer, with an empty text. `initial` can be a
function in the same way, to suggest a value made from an earlier answer.

**In several steps.** Each question is a step, and the flow decides between them with its own
means. The condition of an `if` step is part of its key, and the `prompt` stands under it:

```yaml
- ask-member:
    prompt:
      type: confirm
      name: member
      message: Are you a member?
    result: first

- ask-number:
    if::e::v::first.member:
      prompt: Member number?
      result: second

- finish:
    return:
      member: e::v::first.member
      number: e::v::second?.input
```

A plain `if:` key next to `prompt:` is not Flownet syntax. It is ignored, and the question is
asked every time.

Which one to take: one step when the questions belong together and the flow needs all the
answers at once; several steps when work happens between the questions (a file is read, a
service is called) or when the path through the flow depends on an answer.

## Cancel and no terminal

A question can end without an answer in two ways: the user cancels it (ctrl+c or escape), or
the input ends before an answer came. The second is what happens when the program runs with no
terminal: in a CI job, as a service, with `< /dev/null`.

From `@fnet/prompt` 0.2.17 on, both are an error of the step, with a message and a code:

| Case | `error.code` | `error.message` |
| --- | --- | --- |
| ctrl+c, escape | `PROMPT_CANCELLED` | `The question was cancelled.` |
| the input ended | `PROMPT_INPUT_ENDED` | `The input ended before the question "..." was answered. A prompt needs a terminal.` |
| aborted via `options.signal` (0.2.19 on) | `RUN_STOPPED` | `The run was stopped.` |

### Aborting with `options.signal`

From 0.2.19 on, JavaScript callers can pass an optional second argument `{ signal }` (`AbortSignal`):

```js
const ac = new AbortController();
setTimeout(() => ac.abort(), 5000);
await prompt({ name: 'answer', message: 'Answer?' }, { signal: ac.signal });
```

- When `signal` is already aborted on call, nothing is drawn and the call rejects immediately
  with `code: 'RUN_STOPPED'`.
- When `signal` aborts while the question is open (or still initializing), the prompt is closed,
  terminal raw mode is restored, the drawn lines are cleared, stdin is free for the next
  question, and the promise rejects with `code: 'RUN_STOPPED'`.
- Each signalled call uses its own `Enquirer` instance so concurrent prompts never share or
  overwrite abort state.
- The abort listener is removed when the question ends in any other way. Without `signal`,
  behaviour and terminal output are unchanged.

A flow catches it with `try` and `except`:

```yaml
- ask:
    try:
      steps:
        - question:
            prompt: What is your name?
            result: answer
    except:
      return:
        cancelled: true
        code: e::error.code          # PROMPT_CANCELLED
```

Without a `try`, the flow stops, the message is printed and the program ends with exit code 1.

**In 0.2.16 and before**, on Node.js 24 and Bun 1.4, none of this can be caught: ctrl+c ends
the program with `ERR_USE_AFTER_CLOSE: readline was closed`, a piped answer is read and then the
same error follows (Bun hangs), and with no input Node.js leaves without a word (exit code 13)
while Bun hangs. The cause is in enquirer: it pauses a readline interface that readline has
already closed, outside the promise of the question. The node mends that where enquirer starts
to listen for keys (`fnetai/prompt#2`).

## Answer the questions from a pipe or a script

A flow that asks can be answered without a person: one line per question (since 0.2.18).

```bash
printf 'Ada\nblue\ny\n' | fnet cli
```

The first question gets `Ada`, a `select` after it the choice `blue`, a `confirm` after that `y`.

- **An empty line** takes the `initial` of the question.
- **The last line** needs no newline at its end.
- **No line left** while a question still waits: `PROMPT_INPUT_ENDED`.
- **`select` and `multiselect`** take the choice by its name, value or message, several with commas:
  `red, blue`. A name that is no choice is refused, and the next line is taken as the answer. A line
  of digits that names no choice is the position of the choice, counted from 0, as the digit keys in
  a terminal.
- **`validate` refuses a line:** the next line takes its place.
- **`confirm`** is answered by the first letter; the rest of the line (`es` of `yes`) is dropped.

**In 0.2.17 and before** a pipe answers the first question only, the other lines are lost, and a
`select` answers with its first choice whatever the line says.

## In a tool of an MCP server

When the flow runs as a tool of an MCP server (a flow that says `tool:`, built with the Bun
runtime and the MCP SDK v2, or with the Rust runtime in a CLI newer than 1.73.0), a `prompt`
step does not use the terminal: the question goes to the client of the server as an MCP
elicitation, a form of flat fields, and the step gets the same answer it gets in a terminal. The
same flow asks a person at a terminal, or an assistant and the person behind it. A flow that says
`resource:` or `prompt-template:` asks the client in the same way.

```yaml
order:
  tool: Takes an order for a drink; asks for what it was not told.
  params:
    - drink: ""
  steps:
    - which:
        if::e::!v.drink:
          prompt:
            type: select
            name: drink
            message: Which drink?
            choices: [latte, cappuccino, tea]
          result: picked          # { drink: "tea" }, as in a terminal
```

- The names, `initial` (a number on a `select`: the index of its choice), `skip`, `validate`
  (an answer that does not pass is asked again with its message), `result` and the functions
  of a question behave as in a terminal. Several questions in one step are one form.
- `input`, `numeral`, `confirm`, `toggle`, `select`, `autocomplete`, `multiselect`, `list` and
  `form` are asked; `password`, `invisible` and `basicauth` are not (MCP keeps secrets out of
  its forms), nor `sort`, `scale`, `survey`, `snippet` and `quiz`: such a step fails.
- A declined or closed question fails the step with `PROMPT_CANCELLED`, as ctrl+c does.
- The tool runs its flow again from the start with each answer: ask first, then do what
  changes something.

The tool side, the clients it serves and how to play it: `reference/mcp.md` and
`let-an-mcp-tool-ask-the-user.md` of the Flownet CLI (`fnetai/cli`), and its reference flows
`fnet-reference/fnet/mcp/07.yml` and `08.yml`.

## When a host supplies an asker

A host program (such as an MCP server or an A2A agent built by the Flownet CLI) may install an
`AsyncLocalStorage` at `globalThis[Symbol.for('fnet.asker')]` whose store has the shape
`{ version: 1, ask(questions, options) }`. When `@fnet/prompt` is called inside that active
store — directly or from inside another node — it fills in default `type` and `name` values
just as it does for a terminal and then calls `store.ask(questions, options)` instead of
enquirer.

This needs `@fnet/prompt` 0.2.21 or later and a host that installs the asker: a Flownet CLI newer
than 1.77.1. With an older CLI, or outside a tool or a skill, nothing changes.

- `@fnet/prompt` only reads `globalThis[Symbol.for('fnet.asker')]` and does not import
  `node:async_hooks`, so browser builds stay free of Node built-ins.
- When `options.signal` is supplied, an already-aborted signal rejects immediately with
  `RUN_STOPPED` without calling `store.ask`, and an abort while `store.ask` is pending
  forwards the signal and rejects with `RUN_STOPPED`.
- When the symbol is absent, has no active store, or the store has no `ask` function,
  `@fnet/prompt` asks in the terminal or reads from the pipe as usual.

## Where nobody can answer

A flow can run where there is no person to ask and no client that takes a question. A CLI newer
than 1.73.0 then refuses the question at once, instead of waiting for an answer that cannot come:

```text
Cannot ask 'prompt' in a non-interactive mode; run the flow in a terminal.
```

The error has the code `PROMPT_NOT_ASKED`, and `try` / `except` catches it.

| The flow runs as | Bun runtime | Rust runtime |
| --- | --- | --- |
| a program (the default mode) | asks | asks |
| `tool:`, `resource:`, `prompt-template:` of an MCP server, `skill:` of an A2A agent | the client is asked | the client is asked |
| `http`, `webhook`, `websocket` | asks when the server was started in a terminal, else refuses | refuses |
| `pipeline`, `call` | refuses | refuses |

`PROMPT_NOT_ASKED` says that nobody was asked. `PROMPT_INPUT_ENDED` is another one: the question
was asked, and the input ended before an answer came.

Up to 1.73.0 a Bun flow asked in these places all the same: it waited without an end, or took the
next text on its input for the answer. To give a server its answers, pass them as params
and ask only for what is missing, as `order` does above.

## From JavaScript

```js
import prompt from '@fnet/prompt';

const { name } = await prompt({ name: 'name', message: 'What is your name?' });

const answers = await prompt([
  { name: 'first', message: 'First name?' },
  { type: 'confirm', name: 'ok', message: 'Is that right?' }
]);
```

One argument: a question, or a list of questions. It returns a promise of the answers object
and rejects as described in "Cancel and no terminal". In a node project the import is enough;
the build adds the dependency.

```js
try {
  await prompt({ type: 'confirm', name: 'ok', message: 'Continue?' });
} catch (error) {
  if (error.code === 'PROMPT_CANCELLED') process.exit(130);
  throw error;
}
```

## Limits

- Over a pipe, answers are read one line per question (with `select` and `multiselect` accepting
  choices by name, value, or message; a line of digits that names no choice keeps enquirer's
  0-based index behavior). An empty rest when a question still waits fails with
  `PROMPT_INPUT_ENDED`.
- A plain list of questions under `prompt:` asks only the first; use the list inside a list.
- `select`, `multiselect`, `autocomplete` and `sort` answer with names; values need a `result`
  function.
- `min` and `max` of `numeral` limit the arrow keys, not what is typed.
- `list` does not trim spaces before a separator.
- A skipped question answers with an empty text, not with nothing.
- With the Bun runtime the page of the flow is not built (a browser has no terminal); the build says so.
- enquirer is not maintained. A fault in how a prompt is drawn or reads keys is mended in
  `@fnet/prompt`, not in the flow.

## When something is off

| What you see | Why | What to do |
| --- | --- | --- |
| only the first of several questions is asked | a plain list is passed as separate arguments | write the list inside a list (`- - name: ...`) |
| the answer is under `input` | the question has no `name` | add `name`, or `args: { name: ... }` with the text form |
| the question is asked although `if:` is false | `if:` next to `prompt:` is not syntax | make the condition the key: `if::e::<condition>:` with `prompt` under it |
| `select` gives the name, not the value | the answer of a choice is its name | `result: e::function() { return this.focused.value }` |
| `ERR_USE_AFTER_CLOSE: readline was closed` | ctrl+c or a pipe with `@fnet/prompt` 0.2.16 or before | update `@fnet/prompt` |
| `The input ended before the question ... was answered` | the program has no terminal, or a pipe ran out of answers | run it in a terminal; or catch `PROMPT_INPUT_ENDED`; or take the value as a param |
| `Warning: the page of this project (dist/app) was not built: ... readline` | the Bun build tries a browser version; a question needs a terminal | nothing, or `features: app: false` to leave the page out without the line |
| `Browser build cannot require() Node.js builtin: "readline"` and the build stops | a Flownet CLI up to 1.28.0, or a project that says `app: true` | update the CLI, or `features: app: false` |
| the build fails with a YAML error at a function (`Nested mappings are not allowed in compact mappings`) | YAML read `: ` inside the expression | put the whole `e::...` value in quotes |
| a typed number above `max` is accepted | `max` limits the arrow keys only | add `validate` |

## Examples

`examples/` in this repo is a flow project with one flow for each case in this document, in
`examples/flows/`. Each file is headed by `$meta`: the questions it answers, the keys to press
and what the flow then returns.

```text
cd examples
frun ask --name select       # builds flows/select.yml and runs it in this terminal
```

| Subject | Files |
| --- | --- |
| the forms of the step | `question.yml`, `question-with-args.yml`, `question-as-object.yml`, `several-questions.yml` |
| flow control | `question-only-when.yml`, `cancel.yml` |
| text and numbers | `password.yml`, `invisible.yml`, `multiline.yml`, `numeral.yml` |
| yes or no | `confirm.yml`, `toggle.yml` |
| choices | `select.yml`, `select-value.yml`, `multiselect.yml`, `multiselect-values.yml`, `multiselect-groups.yml`, `autocomplete.yml`, `sort.yml`, `choices-separator.yml` |
| other types | `list.yml`, `scale.yml`, `survey.yml`, `snippet.yml`, `form.yml`, `basicauth.yml`, `quiz.yml` |
| options and functions | `validate.yml`, `result.yml`, `format.yml`, `skip.yml`, `initial-from-earlier-answer.yml`, `required.yml`, `header-footer-hint.yml` |

## What this document was checked with

`@fnet/prompt` 0.2.16 (enquirer 2.4.1), the Flownet CLI 1.28.0, Bun 1.4.5 and Node.js 24.12, on
macOS. Each example was built with `fnet build` and run in a pseudo terminal with the keys its
notes name. The part on cancelling was run with the change of `fnetai/prompt#2`, which is in
0.2.17, and again on the build that was published as 0.2.17 (no terminal, and one piped line,
under Node.js and Bun).
