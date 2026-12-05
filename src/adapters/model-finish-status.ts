// Diagnostic labels only: an unknown provider status is never shown verbatim.
// Do not use this list to decide whether a response is complete or deliverable.
// Chat: OpenAI plus the documented DeepSeek and OpenRouter extensions.
// https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create
// https://api-docs.deepseek.com/api/create-chat-completion/
// https://openrouter.ai/docs/api_reference/overview#finish-reason
// Responses: https://developers.openai.com/api/reference/resources/responses/methods/create
// Anthropic: https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons
const known = {
  chat:["stop","length","content_filter","tool_calls","function_call","insufficient_system_resource","aborted","error"],
  responses:["completed","incomplete","failed","in_progress","cancelled","queued"],
  anthropic:["end_turn","max_tokens","stop_sequence","tool_use","pause_turn","refusal","model_context_window_exceeded"],
} as const;

export function diagnosticFinish(protocol:keyof typeof known, raw:unknown) {
  return known[protocol].find(value=>value===raw)??"unknown";
}
