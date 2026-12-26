---
'@inlay-ts/core': minor
'@inlay-ts/test-support': minor
---

`FormQuestions`: people write the questions of a form in the document. A question has a text, a type
(short text, long text, number, choice or date) and a mark that says if it needs an answer. The
questions and the options of a choice are records, so the changes of two people merge. A form from an
older version opens with its two answers, `title` and `place`, as questions.
