# 0017: The strip of people on a phone, and Look around

Status: accepted (2026-12-26). The owner approved the change in the design audit of the apps. This
ADR changes the design of [docs/design/meet-present](../design/meet-present/README.md).

## Context

- On a phone, the audience of a presentation had a document of 359 px in a screen of 844 px, below
  a large picture of the presenter.
- The audience could not leave the stage. Grid, Stage and Workspace were grey, with no reason.
- The presenter had four rows above the document: the tabs, the bar, the title and the tools.

## Decisions

- On a phone, the workspace and the stage show the people as one strip of 88 px. Each person has the
  same width: the large tile of the call is the first one of the strip. The document gets the rest.
- On a phone, the header says who presents. The bar of the stage does not show there.
- The audience has **Look around**. It is in the bar of the stage, and in More on a phone. The page
  goes back to the view of before, with the modes. A line says who presents, with "Back to the
  presentation". This is a new state of the page only: the meeting document does not change, and
  the presenter does not see who looks around.
- A person who looks around cannot change the presented document. Its tab says where to see it.
- A choice in the Present menu while a person looks around first goes back to the stage. Then the
  take-over question shows, as before.
- The bar of the presenter is in the place of the title and the tools of the document. **Tools**
  shows them.

## Consequences

- The modes do not show on the stage, so a disabled control with no reason is gone.
- A meeting of before this change, and a page of an older version in the same call, work as before:
  the presentation in the meeting document is the same.
