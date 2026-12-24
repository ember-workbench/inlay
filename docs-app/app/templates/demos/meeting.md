# Meeting demo

Two people share one meeting. Each pane is one person: Ana has the first pane, and Ben has the
second pane. Each pane has a video call above the side panel. The panel keeps the chat, the
raised hands, the reactions, the agenda and the documents of the meeting.

The call uses `meshCall` of `@dovetail-ts/call`. The audio and the video go directly from one
browser to the other. They are never in the document. Read
[Meeting Components](../kinds/meeting-components.md).

Ana uses the camera and the microphone of your computer. Ben uses a test pattern, because the two
panes of one page cannot both use one camera.

## Try a call in this page

1. In the pane of Ana, let the browser use your camera, then click **Join now**.
2. In the pane of Ben, click **Join now**.
3. The call of Ana shows the test pattern of Ben. The call of Ben shows your camera.

If you refuse the camera, Ana can still join with no video.

## Try the panel in this page

1. Send a chat message from the pane of Ana. The message shows in the pane of Ben.
2. Raise the hand of Ben. The hands tab of Ana shows it.
3. In the pane of Ben, open **Documents** and click **Present**. The pane of Ana shows the plan
   with the mark **View only**: Ana cannot move a card. Ben can, and Ben has **Stop presenting**.

## Try it with a second person

1. Click **Start a room**. The page opens a room on the demo relay.
2. Click **Copy link**, then send the link to the second person.
3. The second person opens the link in a different browser.
4. Each person edits the document. The changes show on both screens.
5. Each person clicks **Join now** in a pane. The call goes through the relay, so the people in the
   two browsers see each other.

A call between two different networks can need a TURN server. The demo relay may not have one.
Then the call works only when the two browsers are on the same network.

The note above the panes tells you where the panes sync. When the relay cannot be reached, or
does not send the room in time, the panes sync in this page only.

## The demo

<MeetingDemo />
