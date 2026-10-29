import { guardAdminApi } from "@/lib/admin/auth";
import { chatBody, groqConfigError, runAssistant, type ChatEvent } from "@/lib/admin/chat";
import { connectDb } from "@/lib/db";

export const maxDuration = 60;

/** POST { messages } -> newline-delimited JSON events (text, tool, proposal, error, done). Admin session required. */
export async function POST(request: Request) {
  const denied = await guardAdminApi(request);
  if (denied) return denied;
  const configError = groqConfigError();
  if (configError) return Response.json({ error: configError }, { status: 500 });
  const parsed = chatBody.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid message." }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: ChatEvent) => controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
      try {
        await connectDb();
        await runAssistant(parsed.data, emit, request.signal);
      } catch (err) {
        console.error("admin chat failed:", err instanceof Error ? `${err.name}: ${err.message.slice(0, 200)}` : "error");
        emit({ type: "error", message: "Sorry, something went wrong talking to the assistant. Nothing was changed by that last message unless a green card says so. Please try again." });
      }
      emit({ type: "done" });
      controller.close();
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" } });
}
