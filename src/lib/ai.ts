"use client";

import { supabase } from "./supabase";

export type AiCards = { title: string; cards: { front: string; back: string }[] };
export type AiQuiz = { title: string; questions: { prompt: string; choices: string[]; answer: number }[] };
export type AiNotes = { title: string; body: string };
type Result = { flashcards: AiCards; quiz: AiQuiz; notes: AiNotes };

/** Ask the AI to turn study text into flashcards, a quiz or notes. Throws an Error with a friendly message. */
export async function aiGenerate<T extends keyof Result>(task: T, text: string, count = 10): Promise<Result[T] & { truncated?: boolean }> {
  const { data, error } = await supabase.functions.invoke("ai", { body: { task, text, count } });
  if (error) {
    let msg = "The AI couldn't be reached. Check your connection and try again.";
    const ctx = (error as { context?: Response }).context;
    if (ctx && typeof ctx.json === "function") {
      try {
        const j = await ctx.json();
        if (j?.error) msg = j.error;
      } catch {}
    }
    throw new Error(msg);
  }
  return data;
}

// Hand-off between pages: "Make flashcards" on a note opens the deck editor with the draft.
const DRAFT_KEY = "sb-ai-draft";
export function saveDraft(kind: "flashcards" | "quiz", draft: unknown, subject: string | null) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ kind, draft, subject }));
}
export function takeDraft<T>(kind: "flashcards" | "quiz"): { draft: T; subject: string | null } | null {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || "null");
    if (d?.kind !== kind) return null;
    sessionStorage.removeItem(DRAFT_KEY);
    return d;
  } catch {
    return null;
  }
}
