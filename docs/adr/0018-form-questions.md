# 0018: The questions of a form are records

Status: proposed (2026-12-26). The maintainer approved the design of the form and that it changes the
data of the document. The form of the data below is for his review. This ADR adds to
[ADR 0001](0001-record-documents.md).

## Context

- A form document keeps only answers: one key of the map `answers` for each field. The fields were
  in the code of the app, so each form of a meeting had the same two: "Title" and "Place".
- People must write their own questions: short text, long text, number, choice and date.
- Two people edit the questions of one form at the same time, while others fill it in.

## Decisions

- A question is a record of the map `records:questions`, with a rank. Its fields are `type`, `label`
  and `required`. The id of the question is the key of its answer in the map `answers`, so the
  answers do not change.
- An option of a choice is a record inside its question. So two people who add two options keep the
  two. The answer of a choice is the id of the option, so a new label keeps the answers.
- The title of the form is the key `title` of the map `form`.
- `FormQuestions` of `@inlay-ts/core` reads and writes them. Each change of a field is a field write
  ([ADR 0013](0013-field-writes.md)), so two changes of one question stay.
- A question that a person deletes leaves its answer in the document. An undo gives the question
  back with its answer. An answer of a different type stays also, but it does not show and does not
  count.
- A record of a peer is not trusted: a record with no known type is not a question.

## Old documents

- A form with an answer in `title` or `place`, and with no question, is a form from before this
  ADR. It opens with the questions "Title" and "Place". To open it writes nothing.
- The first change of its questions writes these two questions as records, with the ids `title` and
  `place`. The ids are the same for each person, so two people who do it at the same time write the
  same records. The key `questions` of the map `form` says that it is done. This write is not a step
  of the undo.
- The version of the kinds stays 1. An older app opens a new form, and shows only its own two
  fields. It does not remove the questions or the other answers.

## Consequences

- `formAnswers` of `@inlay-ts/formwright` does not change: an app that has its fields in code uses
  the map `answers` as before.
- An answer is one value: when two people type in one field at the same time, the last write wins.
  A long text that merges each character is not in this decision.

## Alternatives

- **One key with the list of the questions.** Two people who add a question at the same time lose
  one of them.
- **The options as a list in the question.** Two people who add an option at the same time lose one
  of them.
