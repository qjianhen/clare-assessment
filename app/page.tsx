"use client";

import { useState, useRef, useEffect } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ToolStatus {
  tool: string;
  done: boolean;
}

const TOOL_LABELS: Record<string, string> = {
  lookup_unit: "Looking up unit details...",
  create_ticket: "Creating support ticket...",
  check_billing_status: "Checking billing status...",
};

const SUGGESTED_QUESTIONS = [
  "What plans does PropertyPro offer?",
  "Look up unit U-1002",
  "How do I add a tenant?",
  "What's my billing status?",
];

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [toolStatus, setToolStatus] = useState<ToolStatus | null>(null);
  const [escalated, setEscalated] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming, toolStatus]);

  async function sendMessage(text?: string) {
    const userText = (text ?? input).trim();
    if (!userText || isStreaming) return;

    setInput("");
    setStreamError(null);
    setEscalated(false);

    const newMessages: Message[] = [...messages, { role: "user", content: userText }];
    setMessages(newMessages);
    setIsStreaming(true);

    // Placeholder for streaming assistant message
    setMessages((prev) => [...prev, { role: "assistant", content: "" }]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: newMessages }),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Server error: ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const event = JSON.parse(line.slice(6));

            if (event.type === "token") {
              setMessages((prev) => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                  role: "assistant",
                  content: updated[updated.length - 1].content + event.content,
                };
                return updated;
              });
            } else if (event.type === "tool_call") {
              setToolStatus({ tool: event.tool, done: false });
            } else if (event.type === "tool_done") {
              setToolStatus({ tool: event.tool, done: true });
              setTimeout(() => setToolStatus(null), 1200);
            } else if (event.type === "done") {
              if (event.escalate) setEscalated(true);
            } else if (event.type === "error") {
              throw new Error(event.message);
            }
          } catch {
            // ignore malformed SSE events
          }
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      setStreamError(msg);
      setMessages((prev) => {
        const updated = [...prev];
        if (updated[updated.length - 1]?.content === "") updated.pop();
        return updated;
      });
    } finally {
      setIsStreaming(false);
      setToolStatus(null);
      inputRef.current?.focus();
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  }

  function cleanContent(content: string) {
    return content.replace(/ESCALATE_TO_HUMAN[^\n]*/g, "").trim();
  }

  return (
    <div className="flex flex-col h-screen bg-slate-50">
      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-4 py-3 flex items-center gap-3 shadow-sm">
        <div className="w-9 h-9 rounded-full bg-indigo-600 flex items-center justify-center text-white font-bold text-sm select-none">
          P
        </div>
        <div>
          <p className="font-semibold text-slate-800 text-sm leading-tight">Penny</p>
          <p className="text-xs text-slate-500">PropertyPro Support</p>
        </div>
        <span className="ml-auto flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
          <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
          Online
        </span>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4">
        {messages.length === 0 && (
          <div className="max-w-lg mx-auto text-center space-y-6 mt-8">
            <div className="w-16 h-16 rounded-full bg-indigo-100 flex items-center justify-center mx-auto text-3xl">
              🏠
            </div>
            <div>
              <h2 className="text-xl font-semibold text-slate-800">Hi, I&apos;m Penny!</h2>
              <p className="text-slate-500 mt-1 text-sm">
                I can help with your PropertyPro questions — units, tenants, billing, maintenance, and more.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-left">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="text-sm bg-white border border-slate-200 rounded-xl px-4 py-3 text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 transition-colors text-left"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <div key={i} className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
            {msg.role === "assistant" && (
              <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xs font-bold mr-2 mt-1 flex-shrink-0">
                P
              </div>
            )}
            <div
              className={`max-w-[75%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "bg-indigo-600 text-white rounded-br-sm"
                  : "bg-white text-slate-800 border border-slate-200 rounded-bl-sm shadow-sm"
              }`}
            >
              {msg.role === "assistant" && msg.content === "" && isStreaming ? (
                <span className="flex gap-1 items-center h-4">
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:0ms]" />
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:150ms]" />
                  <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:300ms]" />
                </span>
              ) : (
                cleanContent(msg.content)
              )}
            </div>
          </div>
        ))}

        {/* Tool status pill */}
        {toolStatus && (
          <div className="flex justify-start">
            <div className="w-7 h-7 mr-2 flex-shrink-0" />
            <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 rounded-full px-4 py-2 shadow-sm">
              {toolStatus.done ? (
                <span className="text-emerald-500">✓</span>
              ) : (
                <span className="w-3 h-3 border-2 border-indigo-400 border-t-transparent rounded-full animate-spin" />
              )}
              {toolStatus.done
                ? (TOOL_LABELS[toolStatus.tool] ?? `${toolStatus.tool} done`).replace("...", " done")
                : (TOOL_LABELS[toolStatus.tool] ?? `Running ${toolStatus.tool}...`)}
            </div>
          </div>
        )}

        {/* Escalation banner */}
        {escalated && (
          <div className="max-w-lg mx-auto bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4 text-sm text-amber-800">
            <p className="font-semibold mb-1">Connecting you with a human agent</p>
            <p className="text-amber-700">
              A PropertyPro support specialist will be in touch shortly. You can also reach us at{" "}
              <span className="font-medium">support@propertypro.app</span> or{" "}
              <span className="font-medium">1-800-PROPTY</span> (Mon–Fri, 9am–6pm ET).
            </p>
          </div>
        )}

        {/* Inline error with retry */}
        {streamError && (
          <div className="flex justify-start">
            <div className="w-7 h-7 mr-2 flex-shrink-0" />
            <div className="bg-red-50 border border-red-200 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-red-700 max-w-[75%]">
              <span className="font-medium">Something went wrong.</span> {streamError}{" "}
              <button
                onClick={() => {
                  const last = messages.findLast((m) => m.role === "user");
                  if (last) sendMessage(last.content);
                }}
                className="underline ml-1 hover:text-red-900"
              >
                Retry
              </button>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="bg-white border-t border-slate-200 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-end gap-3">
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask Penny anything about PropertyPro..."
            disabled={isStreaming}
            className="flex-1 resize-none rounded-2xl border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 disabled:opacity-50 max-h-36 leading-relaxed"
            onInput={(e) => {
              const t = e.currentTarget;
              t.style.height = "auto";
              t.style.height = `${t.scrollHeight}px`;
            }}
          />
          <button
            onClick={() => sendMessage()}
            disabled={!input.trim() || isStreaming}
            className="w-10 h-10 rounded-full bg-indigo-600 flex items-center justify-center text-white disabled:opacity-40 hover:bg-indigo-700 transition-colors flex-shrink-0"
            aria-label="Send message"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
              <path d="M3.478 2.405a.75.75 0 00-.926.94l2.432 7.905H13.5a.75.75 0 010 1.5H4.984l-2.432 7.905a.75.75 0 00.926.94 60.519 60.519 0 0018.445-8.986.75.75 0 000-1.218A60.517 60.517 0 003.478 2.405z" />
            </svg>
          </button>
        </div>
        <p className="text-center text-xs text-slate-400 mt-2">
          Penny can make mistakes. For urgent issues call 1-800-PROPTY.
        </p>
      </div>
    </div>
  );
}
