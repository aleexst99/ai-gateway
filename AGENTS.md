# AGENTS.md — ai-gateway

Guide for AI coding agents (Claude Code, Cursor, Codex…) working on this repository. Read it fully before changing code.

## What this project is

The backend of the AI Dev Assistant. A NestJS service that sits between the Angular app (**ai-dev-assistant**, sibling repository) and the Claude API. It:

- Holds the Anthropic API key. It is the **only** component that knows it.
- Decides the model, token limits and other provider settings.
- Validates every request from the browser.
- Runs the **agent loop**: calls Claude, executes the tools Claude asks for (GitHub search, npm registry) and streams progress to the browser as Server-Sent Events.

```
ai-dev-assistant (:4200)  ──HTTP + SSE──►  ai-gateway (:3001)  ──►  Claude API, GitHub API, npm registry
```

## Commands

```bash
npm run start:dev  # watch mode at http://localhost:3001
npm run build      # compile to dist/
npm test           # unit tests (Vitest)
```

Requirements: Node 22 and npm 11 or later. npm 10 fails to install this project's Vitest dependencies with `Cannot read properties of null (reading 'edgesOut')`.

### Environment

Configuration lives in `.env` at the project root. It is git-ignored and must never be committed.

```
ANTHROPIC_API_KEY=...                 # required; the app refuses to start without it
PORT=3001                             # default 3000
CORS_ORIGIN=http://localhost:4200     # the only browser origin allowed
ACCESS_CODE=...                       # required; demo code every /llm request must send in x-access-code
```

The watch mode reloads on code changes, **not** on `.env` changes: restart the server after editing it.

## Project structure

```
src/
├── main.ts                  # Bootstrap: trust proxy, no X-Powered-By, ValidationPipe, CORS, listen
├── app.module.ts            # Root module: ConfigModule (global), ThrottlerModule + global guard, LlmModule
├── auth/
│   ├── access-code.guard.ts # Checks the x-access-code header
│   └── auth.controller.ts   # POST /auth/verify
└── llm/
    ├── llm.module.ts
    ├── llm.controller.ts    # HTTP endpoints and SSE writing
    ├── llm.service.ts       # Anthropic client, agent loop, tool registry and execution
    ├── agent-event.ts       # AgentEvent: the protocol shared with the frontend
    ├── dto/
    │   └── chat-request.dto.ts   # Validated request body: messages + optional system
    └── tools/
        ├── github.tool.ts   # search_repositories
        └── npm.tool.ts      # get_npm_package
```

## Endpoints

| Method and path | Purpose | Used by |
| --- | --- | --- |
| `POST /llm/agent/stream` | **The only model endpoint.** Runs the agent with tools and streams `AgentEvent`s | The chat in ai-dev-assistant |
| `POST /auth/verify` | Checks `x-access-code` without calling the model: `204` if valid, `401` if not | The access form in ai-dev-assistant |
| `GET /` | Health check ("Hello World!") | Hosting health checks |

Every `/llm` request must send the header `x-access-code` with the value of `ACCESS_CODE`; otherwise it gets `401 Unauthorized`.

Request body (`ChatRequestDto`):

```json
{ "messages": [{ "role": "user", "content": "…" }], "system": "optional system prompt" }
```

`role` is `user` or `assistant` only. The system prompt goes in `system`, never as a message: the Claude API has no `system` role inside `messages`.

## The agent loop (`runAgentStream`)

```
history = copy of the request messages
repeat at most MAX_ITERATIONS (5) times:
    stream a Claude response with the tool list; yield every text chunk as text_delta
    append the full assistant response to history (finalMessage())
    if stop_reason is not "tool_use": yield done and stop
    for each tool_use block: yield tool_start, execute it, yield tool_end
    append all tool_result blocks to history as one user message
if the limit is reached: yield error
```

Rules the loop depends on:

- The assistant response goes into `history` **whole**, including its `tool_use` blocks. Without it the API rejects the following `tool_result` blocks.
- Every `tool_result` carries the `tool_use_id` of the request it answers.
- A failing tool does not break the loop. Its error goes back to Claude as a `tool_result` with `is_error: true`, and Claude decides what to do.
- `MAX_ITERATIONS` is a cost and safety limit. Do not remove it.

## The agent protocol (`AgentEvent`)

The gateway does not forward Claude's events from the agent endpoint. It emits its own, defined in `src/llm/agent-event.ts`:

| Event | When | Fields |
| --- | --- | --- |
| `text_delta` | A text chunk from Claude | `text` |
| `tool_start` | A tool starts | `id`, `name`, `input` |
| `tool_end` | That tool finishes | `id`, `name`, `isError` |
| `done` | The agent finished | none |
| `error` | Failure or iteration limit | `message` |

Each event is written as one SSE line: `data: {json}` followed by a blank line.

`src/app/core/models/agent-event.model.ts` in ai-dev-assistant is a **copy** of this type. Both must stay identical. If you change one, change the other in the same task and say so in your summary.

## Conventions

### NestJS and TypeScript

- **ESM project.** Relative imports end in `.js` even for `.ts` files: `import { LlmService } from './llm.service.js'`. Missing extensions fail at runtime with `ERR_MODULE_NOT_FOUND`.
- **`import type`** for anything used only as a type (`AgentEvent`, Express `Response`). A plain import of a type-only export fails at runtime.
- **Configuration through `ConfigService`**, never `process.env` directly. Use `getOrThrow` for required values (fail fast) and `get(key, default)` with a **restrictive** default for optional ones.
- **Every request body is a DTO class** validated with `class-validator`. The global `ValidationPipe` runs with `whitelist` and `forbidNonWhitelisted`, so unknown fields are rejected with a 400.
- **Initialise properties that depend on injected services inside the constructor**, not in a field initializer: field initializers run before constructor parameters are assigned.
- **Use the SDK's types** (`Anthropic.MessageParam`, `Anthropic.Tool`, `Anthropic.TextBlock`). No `any` in new code.

### Streaming endpoints

Follow `agentStream` in `llm.controller.ts` as the template:

1. `@Post()` with `@HttpCode(200)`; take `@Res()` only for streaming endpoints.
2. Set `Content-Type: text/event-stream`, `Cache-Control: no-cache`, `Connection: keep-alive` and `X-Accel-Buffering: no` (stops reverse proxies from buffering the stream), then `res.flushHeaders()`.
3. Create an `AbortController`, call `abort()` on `res.on('close')` and pass its `signal` down to every Claude call, so a closed tab stops generation and billing.
4. In `catch`, write an `error` event only if `!controller.signal.aborted`. Once headers are sent, errors travel as events, not HTTP status codes.
5. Always `res.end()` in `finally`.

### Tools

Each tool lives in its own file under `src/llm/tools/` and exports two things:

1. **The definition** (`Anthropic.Tool`): a `snake_case` name, a description that says what it does, **when to use it** and what it needs, and an `input_schema` in JSON Schema with `required` fields. Claude chooses tools only from this text.
2. **The function**: does the real work and returns a **short string** (usually `JSON.stringify` of a summary). Return only the fields the model needs: every character is read by Claude and billed as tokens.

Then register it in `LlmService`: add the definition to `tools` and a `case` to `executeTool`. Optionally add a readable label for its name in the frontend (`ChatComponent.toolLabel()`).

Copied integrations are a common source of bugs: headers, URL encoding and response shapes differ between APIs. Check each API's documentation.

### Access code

`AccessCodeGuard` (`src/auth/`) protects every route of `LlmController` and `POST /auth/verify` with `@UseGuards`. It compares SHA-256 hashes of the received and expected codes with `timingSafeEqual`, so response time reveals nothing about the code. The global `ThrottlerGuard` runs first, so wrong codes count toward the rate limit. `GET /` stays public for health checks.

### Rate limiting

`@nestjs/throttler` runs as a global guard (`APP_GUARD`) on every route, per client IP:

- `minute`: 10 requests per 60 seconds.
- `day`: 100 requests per 24 hours.

Over the limit the response is `429 Too Many Requests`. Responses carry `X-RateLimit-*` headers. `trust proxy` is set to `1` in `main.ts` so the client IP comes from the hosting proxy's `X-Forwarded-For`; without it every user would share the proxy's IP and one limit. Counters live in memory: they reset on restart and are not shared between instances.

## Never do this

- **Never log, return or expose the API key**, not even partially.
- **Never accept `model`, `max_tokens` or other provider settings from the client.** The gateway decides them; a browser user could otherwise choose the most expensive model.
- **Never set CORS `origin` to `true` or `*`.** Only the configured frontend origin.
- **Never create new `GET` endpoints that call the model.** Browsers and tools repeat and prefetch `GET` requests, which runs the model, and charges, more than once.
- **Never remove `MAX_ITERATIONS`**, the abort handling or the rate limit.
- **Never change `AgentEvent` on one side only.**
- **Never trust tool input or tool output.** Model-generated input and third-party API responses are external data: validate inputs and treat outputs as untrusted text.
- **Never commit `.env`**, and never hard-code `ACCESS_CODE`.

## Definition of done

1. `npm run build` passes with no errors.
2. The agent endpoint streams correctly:

   ```bash
   curl -sN -X POST http://localhost:3001/llm/agent/stream \
     -H "Content-Type: application/json" -H "x-access-code: $ACCESS_CODE" \
     -d '{"messages":[{"role":"user","content":"What version is rxjs? Also find example repos for Angular signals"}]}' \
     | sed -u -n 's/^data: //p' | jq -c .
   ```

   Expected: `tool_start`/`tool_end` pairs with matching ids, then `text_delta` events, then `done`.
3. A request without `x-access-code` returns `401 Unauthorized`. With the code, an invalid body (`-d '{}'`) returns `400 Bad Request`, and the 11th request within a minute returns `429 Too Many Requests`.
4. Cancelling a long request with Ctrl+C stops generation on the server.
5. If endpoints, the protocol or conventions changed, update this file.

## Known limitations

- `LlmService` does too much (client, chat, agent loop, tool registry). Planned: move the agent into its own `AgentModule` under `src/agent/`.
- Tool inputs are cast with `as`, not validated at runtime.
- The generated `*.spec.ts` files for the LLM module fail: they do not provide a mocked `ConfigService` or Anthropic client.
- Rate-limit counters are in memory: a restart resets them, and several instances would need a shared store (Redis).
- The access code is one shared secret, not per-user authentication: anyone who has it can use the agent within the rate limit. Rotate it by changing `ACCESS_CODE`. The Anthropic spending limit is the final cost cap.