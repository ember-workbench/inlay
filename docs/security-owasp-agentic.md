# OWASP checks of the setup agent

This page records how the setup agent of the meet page (`meet-agent/`), the transcript and voice
server (`transcribe/`) and the page that uses them meet two OWASP lists:

- The OWASP Top 10 for Agentic Applications 2026 (ASI01 to ASI10).
- The OWASP Top 10 for LLM Applications 2025 (LLM01 to LLM10).

Review it again when the agent gets a new tool, a new data source or memory.

## What the agent can do

- The agent has 7 tools. Six change the draft of the meeting in the browser of the host:
  `update_meeting`, `set_agenda`, `remove_agenda_item`, `add_document`, `remove_document` and
  `propose_livery`. The seventh, `inspect_site`, reads the colours of a public site.
- The agent cannot open a room, send a message, read a meeting or write a document. The host
  checks the meeting and clicks Open the room.
- The server keeps no conversation and no memory. Each turn comes from the page.
- The agent has no account and no credential of its own. The server has one secret: the key of
  the model API.

## Agentic Applications 2026

| Item                                     | Status         | How                                                                                                                                                                                                                  |
| ---------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ASI01 Agent goal hijack                  | Done           | The text of a site goes in a `<site>` block with a note that it is data. The prompt tells the model to follow only the host. A hijack can change only the draft of the host, which the host checks.                  |
| ASI02 Tool misuse                        | Done           | Each tool has a strict schema. `parseSetupOp` checks each change again, with limits on length and count. `inspect_site` takes public addresses only, 3 loads in a turn and 6 in 10 minutes for each address.         |
| ASI03 Identity and privilege abuse       | Done           | The agent has no identity and no privilege. The page applies each change to the draft of the host only.                                                                                                              |
| ASI04 Agentic supply chain               | Fixed          | The lockfile pins the packages. The Whisper and Kokoro models now load from a pinned commit of the Hugging Face hub.                                                                                                 |
| ASI05 Unexpected code execution          | Fixed          | The agent runs no code from the model. `inspect_site` opens sites in Chromium, which now runs with its sandbox, as the user `node`. If the sandbox cannot start, the tool fails and the agent asks for a screenshot. |
| ASI06 Memory and context poisoning       | Done           | The agent has no memory. A turn has only what the host gave in this conversation.                                                                                                                                    |
| ASI07 Insecure inter-agent communication | Not applicable | There is one agent.                                                                                                                                                                                                  |
| ASI08 Cascading failures                 | Done           | A turn has at most 12 model calls and 2 minutes. On a failure, the page changes to the scripted agent.                                                                                                               |
| ASI09 Human-agent trust exploitation     | Done           | The host sees each change at once, and checks the meeting before the room opens.                                                                                                                                     |
| ASI10 Rogue agents                       | Fixed          | The server now logs each turn: the tools, the tokens and the end. The log has no text of the host.                                                                                                                   |

## LLM Applications 2025

| Item                                   | Status         | How                                                                                                                                                    |
| -------------------------------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| LLM01 Prompt injection                 | Done           | See ASI01.                                                                                                                                             |
| LLM02 Sensitive information disclosure | Done           | The prompt has no secret. The key of the API stays on the server. The server stores no conversation. The transcript server keeps no audio and no text. |
| LLM03 Supply chain                     | Fixed          | See ASI04.                                                                                                                                             |
| LLM04 Data and model poisoning         | Done           | The models are not trained on the data of the hosts. The models load from pinned commits.                                                              |
| LLM05 Improper output handling         | Done           | Each change is parsed again before the page applies it. Ember shows the reply as text, not HTML. Colours must match `#rrggbb`.                         |
| LLM06 Excessive agency                 | Done           | See "What the agent can do".                                                                                                                           |
| LLM07 System prompt leakage            | Done           | The prompt has no secret and no rule that a leak would break.                                                                                          |
| LLM08 Vector and embedding weaknesses  | Not applicable | The agent has no vector store.                                                                                                                         |
| LLM09 Misinformation                   | Done           | The agent fills a form that the host checks. It gives no advice.                                                                                       |
| LLM10 Unbounded consumption            | Fixed          | See the next section.                                                                                                                                  |

## The limits of use

- A turn is at most 28 MB, 64 messages and 4 images.
- An address has 20 turns in 10 minutes. The address is now the last one of `X-Forwarded-For`, which the proxy of Railway adds. Before, a page could write an address of its own and pass the limit.
- The model has a budget of tokens for each UTC day. Each call now counts at once. Before, a turn that failed or stopped used tokens that did not count.
- The transcript server takes 24 connections, and now at most 3 from one address. A page can ask only for a language of Whisper. All the languages now share one model, so a page cannot load a model for each code.
- The voice takes 600 characters in one request, and 8 requests wait at most.

## The site reader

`inspect_site` loads only public addresses. A proxy checks each connection of the browser, also
each redirect, and refuses private addresses. NAT64 (`64:ff9b::/96`, `64:ff9b:1::/48`) and 6to4
(`2002::/16`) addresses are now private too, because they can carry a private IPv4 address.
