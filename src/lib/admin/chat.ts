import Groq from "groq-sdk";
import { z } from "zod";
import { ADMIN_ASSISTANT_PROMPT } from "../admin-assistant-prompt";
import { groqTools, runTool, type Attachment, type Card, type ToolCtx } from "./tools";
import type { Proposal } from "./fabric-ops";

/**
 * The assistant loop: stream a Groq reply, run any tool calls server-side, feed the results back, repeat.
 * Emits events to the browser as newline-delimited JSON. The model never sees images, and only ever receives
 * the owner's own chat messages plus tool results (which the prompt tells it to treat as data).
 */

export const attachmentSchema = z.object({
  ref: z.string().regex(/^img\d{1,3}$/),
  url: z.string().url().startsWith("https://res.cloudinary.com/"),
  publicId: z.string().max(300),
  width: z.number().optional(),
  height: z.number().optional(),
  format: z.string().max(10).optional(),
  bytes: z.number().optional(),
  contentHash: z.string().regex(/^[a-f0-9]{64}$/),
  name: z.string().max(200),
});

/** Only user and assistant turns are accepted from the browser: no client-supplied system or tool messages. */
export const chatBody = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
        attachments: z.array(attachmentSchema).max(8).optional(),
      }),
    )
    .min(1)
    .max(40),
});

export type ChatEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; ok: boolean; message: string; card?: Card }
  | { type: "proposal"; proposal: Proposal }
  | { type: "error"; message: string }
  | { type: "done" };

const MAX_STEPS = 6;

type Msg = Groq.Chat.Completions.ChatCompletionMessageParam;

function toGroqMessages(body: z.infer<typeof chatBody>): { messages: Msg[]; ctx: ToolCtx } {
  const ctx: ToolCtx = { attachments: new Map<string, Attachment>() };
  const messages: Msg[] = [{ role: "system", content: ADMIN_ASSISTANT_PROMPT }];
  for (const m of body.messages.slice(-24)) {
    let content = m.content;
    for (const a of m.attachments ?? []) {
      ctx.attachments.set(a.ref, a);
      content += `\n[Photo ${a.ref}: ${a.name}]`;
    }
    messages.push({ role: m.role, content: content || "(no text)" });
  }
  return { messages, ctx };
}

export function groqConfigError(): string | null {
  if (!process.env.GROQ_API_KEY) return "The assistant is not configured: GROQ_API_KEY is missing.";
  if (!process.env.GROQ_MODEL) return "The assistant is not configured: GROQ_MODEL is missing.";
  return null;
}

export async function runAssistant(body: z.infer<typeof chatBody>, emit: (e: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
  const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });
  const model = process.env.GROQ_MODEL as string;
  const tools = groqTools();
  const { messages, ctx } = toGroqMessages(body);

  for (let step = 0; step < MAX_STEPS; step++) {
    const stream = await groq.chat.completions.create(
      { model, messages, tools, tool_choice: "auto", temperature: 0.2, max_completion_tokens: 1500, stream: true },
      { signal },
    );

    let text = "";
    const calls = new Map<number, { id: string; name: string; args: string }>();
    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;
      if (!delta) continue;
      if (delta.content) {
        text += delta.content;
        emit({ type: "text", delta: delta.content });
      }
      for (const tc of delta.tool_calls ?? []) {
        const cur = calls.get(tc.index) ?? { id: "", name: "", args: "" };
        if (tc.id) cur.id = tc.id;
        if (tc.function?.name) cur.name += tc.function.name;
        if (tc.function?.arguments) cur.args += tc.function.arguments;
        calls.set(tc.index, cur);
      }
    }

    if (!calls.size) return; // a plain answer: done
    const list = [...calls.entries()].sort((a, b) => a[0] - b[0]).map(([, c], i) => ({ ...c, id: c.id || `call_${step}_${i}` }));
    messages.push({
      role: "assistant",
      content: text || null,
      tool_calls: list.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: c.args || "{}" } })),
    });
    for (const c of list) {
      const outcome = await runTool(c.name, c.args, ctx);
      emit({ type: "tool", name: c.name, ok: outcome.ok, message: outcome.message, card: outcome.card });
      if (outcome.proposal) emit({ type: "proposal", proposal: outcome.proposal });
      // the model gets the outcome as data; the full proposal stays on the server and in the owner's preview
      const forModel = { ok: outcome.ok, message: outcome.message, data: outcome.data, preview: outcome.proposal ? { count: outcome.proposal.count, summary: outcome.proposal.summary, warnings: outcome.proposal.warnings, examples: outcome.proposal.examples } : undefined };
      messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(forModel) });
    }
    if (text) emit({ type: "text", delta: "\n\n" }); // keep text before and after tool calls apart
  }
  emit({ type: "text", delta: "I did what I could but needed too many steps. Please check Recent changes and tell me what is still missing." });
}
