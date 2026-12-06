---
tags:
  - prompt
  - flownet
  - index
  - terminal
  - cli

summary: |
  The index for `@fnet/prompt` (repo `fnetai/prompt`): the Flownet node that asks a question in
  a terminal, and the `prompt` step of a flow that calls it. It names the reference document
  and the folder of runnable examples.

queries:
  # Questions
  - "What is the fnetai/prompt repo?"
  - "Where is the documentation of @fnet/prompt?"
  - "Where are examples of the prompt step?"
  - "Which version of @fnet/prompt do these documents describe?"

  # Noun/keyword phrases
  - "Index of @fnet/prompt documents"
  - "fnetai/prompt documents"
  - "prompt step examples"

  # Imperative/task forms
  - "Find the document for asking questions in a terminal"
  - "Run an example of the prompt step"
---

# `@fnet/prompt`

The Flownet node that asks a question in a terminal and gives the answer back. A flow calls it
with the `prompt` step; a node imports it. It is a thin layer over enquirer: the question
object is passed on as it is, so every prompt type and option of enquirer is available.

The documents describe `@fnet/prompt` 0.2.17 with enquirer 2.4.1, run with the Flownet CLI
1.28.0 on Bun 1.4.5 and Node.js 24.12. 0.2.17 differs from 0.2.16 in what a cancelled question
does, and in that the package installs a command named `prompt`.

## Documents

| Document | Holds |
| --- | --- |
| `expert/reference/prompt.md` | the reference: what the node is for, the forms of the `prompt` step, the answer, the options of a question, functions with `e::`, every prompt type, choices, keys, several questions, a question that depends on an answer, cancel and no terminal, the call from JavaScript, limits, symptoms |

## Examples

`examples/` is a flow project. Each file in `examples/flows/` is one flow that shows one thing,
headed by `$meta` with the questions it answers, the keys to press and what the flow returns.

```text
cd examples
frun ask --name select       # builds flows/select.yml and runs it in this terminal
```

| Subject | Files in `examples/flows/` |
| --- | --- |
| the forms of the step | `question.yml`, `question-with-args.yml`, `question-as-object.yml`, `several-questions.yml` |
| flow control | `question-only-when.yml`, `cancel.yml` |
| text and numbers | `password.yml`, `invisible.yml`, `multiline.yml`, `numeral.yml` |
| yes or no | `confirm.yml`, `toggle.yml` |
| choices | `select.yml`, `select-value.yml`, `multiselect.yml`, `multiselect-values.yml`, `multiselect-groups.yml`, `autocomplete.yml`, `sort.yml`, `choices-separator.yml` |
| other types | `list.yml`, `scale.yml`, `survey.yml`, `snippet.yml`, `form.yml`, `basicauth.yml`, `quiz.yml` |
| options and functions | `validate.yml`, `result.yml`, `format.yml`, `skip.yml`, `initial-from-earlier-answer.yml`, `required.yml`, `header-footer-hint.yml` |

## Related

- `fnetai/cli`, `.justai/expert/reference/flows.md`: flows, steps, `e::` and `v::`, `if`, `try`
- `fnetai/cli`, `.justai/expert/call-a-published-node-from-a-flow.md`: `call: npm:<package>`,
  which is what the `prompt` step becomes
