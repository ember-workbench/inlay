# Meeting setup demo

This is the setup page of a meeting, `<MeetingSetup>`. Tell the agent about the meeting, or fill
the form by hand. Both write the same draft. The scripted agent reads the message with fixed rules.
It calls no model and uses no network.

## Try it

1. Type the meeting in the box under the interview, as you would in an email. For example:
   **Q1 planning, Thursday 14 January at 10 for 45 minutes. Agenda: Q4 numbers 10 min, hiring
   15, next steps. Open a board for notes.** Press **Enter** to send. The interview shows the
   meeting so far.
2. The agent asks only for what is missing. Answer, or type **no** to go to the next question.
   You can also ask for a change, for example **make it an hour**.
3. Select a sample drop, or paste hex codes. Then click **Check the meeting**. The page shows the
   summary and what the guest sees.
4. Click **Open the room**. The room below the page shows the title, the time, the agenda with
   minutes and the documents, in the colours of the livery.

A document of the meeting is an Inlay document that exists, or a new empty document. The page
does not read outside files.

## The demo

<MeetingSetupDemo />
