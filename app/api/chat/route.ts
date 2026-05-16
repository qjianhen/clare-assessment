import OpenAI from "openai";
import { buildSystemPrompt } from "@/lib/agent-config";
import { retrieveContext } from "@/lib/knowledge-base";
import { TOOL_DEFINITIONS, dispatchTool } from "@/lib/tools";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

export const runtime = "nodejs";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const messages: OpenAI.ChatCompletionMessageParam[] = body.messages ?? [];

    if (!messages.length) {
      return new Response(JSON.stringify({ error: "No messages provided" }), { status: 400 });
    }

    // Retrieve KB context from the latest user message
    const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
    const kbContext = lastUserMsg && typeof lastUserMsg.content === "string"
      ? retrieveContext(lastUserMsg.content)
      : "";

    const systemPrompt = buildSystemPrompt(kbContext);

    // Agentic loop: model may call tools multiple times before giving a final answer
    const loopMessages: OpenAI.ChatCompletionMessageParam[] = [
      { role: "system", content: systemPrompt },
      ...messages,
    ];

    const encoder = new TextEncoder();
    const stream = new TransformStream();
    const writer = stream.writable.getWriter();

    // Run the agentic loop in the background, writing to the stream
    (async () => {
      try {
        let activeTool: string | null = null;

        while (true) {
          const response = await openai.chat.completions.create({
            model: "gpt-4o-mini",
            messages: loopMessages,
            tools: TOOL_DEFINITIONS,
            tool_choice: "auto",
            stream: true,
          });

          let finishReason: string | null = null;
          let assistantContent = "";
          const toolCallsMap: Record<string, { id: string; name: string; arguments: string }> = {};

          for await (const chunk of response) {
            const choice = chunk.choices[0];
            if (!choice) continue;

            finishReason = choice.finish_reason ?? finishReason;
            const delta = choice.delta;

            // Accumulate tool call data
            if (delta.tool_calls) {
              for (const tc of delta.tool_calls) {
                const idx = tc.index.toString();
                if (!toolCallsMap[idx]) {
                  toolCallsMap[idx] = { id: tc.id ?? "", name: "", arguments: "" };
                }
                if (tc.function?.name) toolCallsMap[idx].name += tc.function.name;
                if (tc.function?.arguments) toolCallsMap[idx].arguments += tc.function.arguments;
              }
            }

            // Stream text tokens to the client
            if (delta.content) {
              assistantContent += delta.content;
              await writer.write(
                encoder.encode(`data: ${JSON.stringify({ type: "token", content: delta.content })}\n\n`)
              );
            }
          }

          const toolCalls = Object.values(toolCallsMap);

          if (finishReason === "tool_calls" && toolCalls.length > 0) {
            // Notify client which tool is being called
            activeTool = toolCalls[0].name;
            await writer.write(
              encoder.encode(
                `data: ${JSON.stringify({ type: "tool_call", tool: activeTool })}\n\n`
              )
            );

            // Add assistant message with tool calls to loop
            loopMessages.push({
              role: "assistant",
              content: assistantContent || null,
              tool_calls: toolCalls.map((tc) => ({
                id: tc.id,
                type: "function" as const,
                function: { name: tc.name, arguments: tc.arguments },
              })),
            });

            // Execute each tool and append results
            for (const tc of toolCalls) {
              let args: Record<string, unknown> = {};
              try {
                args = JSON.parse(tc.arguments || "{}");
              } catch {
                args = {};
              }
              const result = dispatchTool(tc.name, args);
              loopMessages.push({
                role: "tool",
                tool_call_id: tc.id,
                content: JSON.stringify(result),
              });
            }

            // Notify client tool is done
            await writer.write(
              encoder.encode(`data: ${JSON.stringify({ type: "tool_done", tool: activeTool })}\n\n`)
            );
            activeTool = null;
            // Continue loop — model will now respond with the tool results
          } else {
            // Final response — check for escalation signal
            const shouldEscalate = assistantContent.includes("ESCALATE_TO_HUMAN");
            await writer.write(
              encoder.encode(
                `data: ${JSON.stringify({ type: "done", escalate: shouldEscalate })}\n\n`
              )
            );
            break;
          }
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Unknown error";
        await writer.write(
          encoder.encode(`data: ${JSON.stringify({ type: "error", message })}\n\n`)
        );
      } finally {
        await writer.close();
      }
    })();

    return new Response(stream.readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), { status: 500 });
  }
}
