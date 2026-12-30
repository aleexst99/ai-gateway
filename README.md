# ai-gateway

NestJS backend for an AI agent that helps Angular developers. It sits between the browser and the Claude API: it keeps the API key server-side, runs the agent loop, executes the tools and streams progress to the UI in real time.

**Live demo:** [ai-dev-assistant-alpha.vercel.app](https://ai-dev-assistant-alpha.vercel.app) (access code on request; the first request can be slow while the server wakes up)
**Frontend:** [ai-dev-assistant](https://github.com/aleexst99/ai-dev-assistant) (Angular)

```
ai-dev-assistant  ──HTTP + SSE──►  ai-gateway  ──►  Claude API, GitHub API, npm registry
```

## What it does

- **Agent loop with tool use.** Claude decides when to call a tool. The gateway runs it, returns the result and repeats, up to 5 iterations. If a tool fails, the error goes back to Claude instead of breaking the conversation.
- **Two real tools:** GitHub repository search and npm package lookup.
- **Streaming over Server-Sent Events**, with an event protocol of its own, so the frontend does not depend on the provider's format.
- **Cancellation from end to end.** Closing the tab or pressing Stop aborts the Claude request, so no more tokens are generated or billed.
- **Evals** that measure how well the generated Angular code follows a set of rules.

## Event protocol

| Event | Meaning | Fields |
| --- | --- | --- |
| `text_delta` | A chunk of text | `text` |
| `tool_start` | A tool starts | `id`, `name`, `input` |
| `tool_end` | That tool finishes | `id`, `name`, `isError` |
| `done` | The agent has finished | none |
| `error` | Failure, or a limit was reached | `message` |

## Security and cost control

| Risk | Measure |
| --- | --- |
| Leaked API key | The key lives only in the server environment |
| Clients choosing an expensive model | Model and token limits are set on the server; unknown fields are rejected with a 400 |
| Abuse of the public demo | Shared access code, compared in constant time |
| Request floods | 10 requests per minute and 100 per day for each IP |
| Calls from other websites | CORS allows a single origin |
| Endless agent loops | Hard limit of 5 iterations |

## Evals

`npm run eval` compares two system prompts for the Angular generator: a basic one and one with explicit rules. Each prompt solves 3 tasks, 3 times each, and 8 automated checks inspect the generated code: `OnPush`, `inject()`, signal inputs and outputs, built-in control flow with `track`, no `any`, labelled form fields, no `NgModule`, and a file path before each code block.

| Prompt | Checks passed |
| --- | --- |
| Basic | 62% |
| With explicit rules | 97% |

The checks are static and based on regular expressions. They measure whether the code follows the rules, not whether it compiles or behaves correctly. Results vary slightly between runs.

## Run it locally

Requires Node 22 and npm 11 or later.

```bash
git clone https://github.com/aleexst99/ai-gateway.git
cd ai-gateway
npm install
```

Create a `.env` file in the project root:

```
ANTHROPIC_API_KEY=your-key
ACCESS_CODE=any-code-you-choose
PORT=3001
CORS_ORIGIN=http://localhost:4200
```

```bash
npm run start:dev   # http://localhost:3001
```

Try the agent from the terminal, using the code you chose:

```bash
curl -N -X POST http://localhost:3001/llm/agent/stream \
  -H "Content-Type: application/json" \
  -H "x-access-code: any-code-you-choose" \
  -d '{"messages":[{"role":"user","content":"What is the latest version of rxjs?"}]}'
```

To run the evals, clone `ai-dev-assistant` next to this folder: the prompts are read from there. They call the Claude API, so they have a cost.

## Project structure

```
src/
├── main.ts          # Validation, CORS and proxy settings
├── app.module.ts    # Configuration and rate limiting
├── auth/            # Access code guard
└── llm/             # Streaming endpoint, agent loop, event protocol and tools
evals/               # Tasks, checks and runner
```

[AGENTS.md](AGENTS.md) documents the architecture and conventions in detail, for people and for AI coding agents.

## Known limitations

- The unit tests for the LLM module are still the generated ones and fail, because they do not mock the configuration or the Anthropic client.
- Rate-limit counters live in memory. Running several instances would need a shared store such as Redis.
- Tool inputs are not validated at runtime yet.

## Stack

NestJS 12 · TypeScript · Anthropic SDK · class-validator · Vitest · deployed on Render
