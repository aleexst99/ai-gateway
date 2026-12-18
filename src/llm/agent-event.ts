export type AgentEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_start'; id: string; name: string; input: unknown }
  | { type: 'tool_end'; id: string; name: string; isError: boolean }
  | { type: 'done' }
  | { type: 'error'; message: string };