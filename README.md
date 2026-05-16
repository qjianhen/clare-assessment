# PropertyPro Support Agent

An AI-powered customer support chat agent for **PropertyPro** — a fictional SaaS property management platform for small landlords. Built as an engineering assessment.

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Add your OpenAI API key
echo "OPENAI_API_KEY=sk-..." > .env.local

# 3. Run the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Start chatting with Penny.

---

## What Was Built

A full-stack, streaming AI support agent with:

- **Streaming chat UI** — token-by-token rendering, typing indicator, auto-scroll
- **Knowledge base retrieval** — keyword-scored FAQ + policy sections injected into the system prompt per turn
- **Tool calling with agentic loop** — agent can call `lookup_unit`, `create_ticket`, and `check_billing_status` using mock data; the loop continues until the model produces a final response
- **Graceful fallbacks** — API errors show an inline retry button; tool misses return a structured `{ found: false }` the agent relays naturally; out-of-scope questions trigger escalation
- **Human handoff** — the agent signals `ESCALATE_TO_HUMAN` when appropriate; the UI strips the signal token and renders a warm escalation banner instead
- **Session memory** — the full `messages[]` array is passed back on every turn for multi-turn context

### Suggested demo flow

1. "What plans does PropertyPro offer?" — tests KB retrieval
2. "Look up unit U-1002" — triggers `lookup_unit` tool, returns a late-paying tenant
3. "Can you create a maintenance ticket for that unit? The HVAC isn't working." — triggers `create_ticket`, demonstrates multi-turn context
4. "I want to speak with a human" — triggers escalation banner
5. "What's my billing status?" — triggers `check_billing_status`

---

## Project Structure

```
app/
  page.tsx              # Chat UI (streaming, tool status, escalation banner)
  api/chat/route.ts     # Streaming SSE endpoint — agentic tool loop
  layout.tsx            # Root layout + metadata
lib/
  agent-config.ts       # Persona, system prompt composer
  knowledge-base.ts     # Keyword-based KB retrieval over FAQ + policies
  tools.ts              # Tool definitions (OpenAI format) + mock implementations
data/
  faq.json              # 25 FAQ entries across 8 categories
  policies.md           # Pricing, refund, cancellation, SLA policies
  mock-units.json       # 6 mock units, 3 tickets, 1 billing record
```

---

## Tech Stack & Key Decisions

| Choice | Reason |
|--------|--------|
| **Next.js 14 App Router** | Full-stack in one repo; Route Handlers give server-side streaming without a separate API server — keeps the API key off the client |
| **OpenAI gpt-4o-mini** | Cost-effective, streaming + function calling native, easy to swap for GPT-4o or Claude |
| **Keyword KB retrieval** | No vector DB needed for ~25 entries; simpler setup, zero infra, demonstrably works for a prototype |
| **SSE streaming** | Native browser support, no WebSocket overhead, works through Next.js Route Handlers out of the box |
| **In-memory / JSON mock data** | Evaluators explicitly said this is fine; keeps `npm install && npm run dev` as the only setup step |
| **Tailwind CSS** | Rapid, consistent styling; no CSS files to maintain |

### Trade-offs made

- **No vector search**: Keyword scoring is good enough for 25 KB entries. At 500+ entries, switching to embedding-based retrieval (pgvector, Pinecone) would be the right call.
- **No persistent sessions**: Conversation history lives in React state. A real product would persist to a database and tie sessions to authenticated users.
- **Mock data only**: Unit lookups, ticket creation, and billing status all return hardcoded JSON. Real integrations would hit a database or internal APIs.
- **Single-tenant**: There's no auth layer — anyone who opens the URL gets the same Penny persona and the same mock data. Fine for a demo.

---

## What I'd Add With More Time

1. **Semantic KB retrieval** — embed the knowledge base with `text-embedding-3-small`, store in pgvector (or in-memory cosine similarity), and retrieve by semantic closeness. This handles paraphrasing and synonyms the current keyword approach misses.

2. **Persistent conversation logs + admin view** — store conversations in SQLite/Postgres with session IDs. Add a `/admin` page where a "business owner" can read transcripts, see which questions triggered escalations, and edit the agent's instructions or KB entries live.

3. **Authenticated tenant portal integration** — replace mock data with real unit/tenant lookups based on the logged-in landlord's account. Add an OAuth login so Penny only surfaces data the user is authorized to see.

---

## How I Used AI Tools

Built entirely with **Claude Code** as the primary coding tool. It was used to:
- Draft all data files (FAQ, policies, mock units) in a single pass
- Write the streaming agentic loop in `route.ts`, which required careful handling of SSE chunking and the OpenAI tool-call accumulation pattern across streamed deltas
- Build the full chat UI including the streaming state machine, escalation signal detection, and error recovery with retry

**What worked well**: Claude Code is fast at generating consistent, typed TypeScript across multiple files simultaneously. The agentic loop in particular — where streamed tool-call arguments have to be accumulated across delta chunks before dispatch — would have taken much longer to write and debug manually.

**What didn't**: Initial scaffolding hit a conflict because the assessment workspace folder already had files in it. Required a quick pivot to scaffold into a subdirectory instead.
