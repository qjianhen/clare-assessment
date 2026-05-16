import fs from "fs";
import path from "path";

interface FaqEntry {
  id: string;
  category: string;
  question: string;
  answer: string;
}

function loadFaq(): FaqEntry[] {
  const filePath = path.join(process.cwd(), "data", "faq.json");
  return JSON.parse(fs.readFileSync(filePath, "utf-8")) as FaqEntry[];
}

function loadPolicies(): string {
  const filePath = path.join(process.cwd(), "data", "policies.md");
  return fs.readFileSync(filePath, "utf-8");
}

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(Boolean);
}

function score(query: string, target: string): number {
  const queryTokens = tokenize(query);
  const targetTokens = new Set(tokenize(target));
  return queryTokens.filter((t) => targetTokens.has(t)).length;
}

// Split policies markdown into sections by ## heading
function parsePolicySections(md: string): { heading: string; body: string }[] {
  const sections: { heading: string; body: string }[] = [];
  const lines = md.split("\n");
  let current: { heading: string; body: string } | null = null;

  for (const line of lines) {
    if (line.startsWith("## ")) {
      if (current) sections.push(current);
      current = { heading: line.replace("## ", "").trim(), body: "" };
    } else if (current) {
      current.body += line + "\n";
    }
  }
  if (current) sections.push(current);
  return sections;
}

export function retrieveContext(userMessage: string, maxChunks = 5): string {
  const chunks: { text: string; relevance: number }[] = [];

  // Score FAQ entries
  for (const entry of loadFaq()) {
    const combined = `${entry.question} ${entry.answer} ${entry.category}`;
    const relevance = score(userMessage, combined);
    if (relevance > 0) {
      chunks.push({
        text: `Q: ${entry.question}\nA: ${entry.answer}`,
        relevance,
      });
    }
  }

  // Score policy sections
  for (const section of parsePolicySections(loadPolicies())) {
    const combined = `${section.heading} ${section.body}`;
    const relevance = score(userMessage, combined);
    if (relevance > 0) {
      chunks.push({
        text: `Policy — ${section.heading}:\n${section.body.trim()}`,
        relevance,
      });
    }
  }

  const top = chunks
    .sort((a, b) => b.relevance - a.relevance)
    .slice(0, maxChunks)
    .map((c) => c.text);

  if (top.length === 0) return "";
  return "## Relevant Knowledge Base\n\n" + top.join("\n\n---\n\n");
}
