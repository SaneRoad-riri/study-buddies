// Helpers shared by quizzes, flashcards and notes.
import { getRoomId } from "./room";
import { ensureSubject } from "./subjects";
import { supabase } from "./supabase";

export function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export type QuizQuestion = { prompt: string; choices: string[]; answer: number };

/** Save a new quiz with its questions. Returns the new quiz id. Throws with a friendly message. */
export async function createQuiz(title: string, subject: string | null, questions: QuizQuestion[]) {
  const clean = questions
    .map((q) => ({ prompt: (q.prompt ?? "").trim(), choices: (q.choices ?? []).map((c) => String(c).trim()).filter(Boolean), answer: q.answer }))
    .filter((q) => q.prompt && q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length);
  if (!clean.length) throw new Error("The AI didn't write any usable questions. Try again.");
  const r = await supabase.from("quizzes").insert({ title: title.trim().slice(0, 120) || "Quiz", subject: await ensureSubject(subject ?? ""), room_id: getRoomId() }).select("id").single();
  if (r.error) throw new Error(r.error.message);
  const id = r.data.id as number;
  const r2 = await supabase.from("questions").insert(clean.map((q, i) => ({ ...q, quiz_id: id, position: i })));
  if (r2.error) {
    await supabase.from("quizzes").delete().eq("id", id);
    throw new Error(r2.error.message);
  }
  return id;
}

/* ---------- "term - definition" list import ---------- */

export type SplitId = "auto" | "tab" | "dash" | "colon" | "equals" | "arrow" | "comma" | "pairs";
export const SPLITS: { id: SplitId; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "dash", label: "Dash  -" },
  { id: "colon", label: "Colon  :" },
  { id: "tab", label: "Tab" },
  { id: "equals", label: "Equals  =" },
  { id: "arrow", label: "Arrow  ->" },
  { id: "comma", label: "Comma  ," },
  { id: "pairs", label: "Every 2 lines" },
];

// Each splits at the first match only, so a definition can still hold the same mark.
const RE: Record<Exclude<SplitId, "auto" | "pairs">, RegExp> = {
  tab: /\t+/,
  arrow: /\s*(?:->|=>|→)\s*/,
  dash: /\s+[-–—]{1,2}\s+|\s*[–—]\s*/,
  equals: /\s*=\s*/,
  colon: /\s*:\s*/,
  comma: /\s*[,;]\s*/,
};
const ORDER = ["tab", "arrow", "dash", "equals", "colon", "comma"] as const;

// "1. ", "- ", "• ", "a) " at the start of a line
const BULLET = /^\s*(?:[-*•·▪◦‣]|\d{1,3}[.)]|[a-z][.)])\s+/i;
const unquote = (s: string) => s.trim().replace(/^"(.*)"$/, "$1").trim();

function splitOne(line: string, re: RegExp): [string, string] | null {
  const m = re.exec(line);
  if (!m || m.index === 0) return null;
  const front = unquote(line.slice(0, m.index));
  const back = unquote(line.slice(m.index + m[0].length));
  return front && back ? [front, back] : null;
}

export type ParsedList = { cards: { front: string; back: string }[]; skipped: string[]; used: SplitId };

export function parseCardList(text: string, how: SplitId = "auto", swap = false): ParsedList {
  const lines = text.split(/\r?\n/).map((l) => l.replace(BULLET, "").trim()).filter(Boolean);
  let used: SplitId = how;
  const cards: { front: string; back: string }[] = [];
  const skipped: string[] = [];

  if (how === "pairs") {
    for (let i = 0; i < lines.length; i += 2) {
      if (lines[i + 1]) cards.push({ front: lines[i], back: lines[i + 1] });
      else skipped.push(lines[i]);
    }
  } else {
    if (how === "auto") {
      // pick the mark that splits the most lines; ties go to the earlier (safer) one
      let best = 0;
      used = "dash";
      for (const id of ORDER) {
        const n = lines.filter((l) => splitOne(l, RE[id])).length;
        if (n > best) [best, used] = [n, id];
      }
    }
    const re = RE[used as keyof typeof RE];
    for (const l of lines) {
      // Auto also rescues a line that uses a different mark than the rest
      let p = splitOne(l, re);
      if (!p && how === "auto") for (const id of ORDER) if ((p = splitOne(l, RE[id]))) break;
      if (p) cards.push({ front: p[0], back: p[1] });
      else skipped.push(l);
    }
  }
  const out = cards.map((c) => (swap ? { front: c.back, back: c.front } : c)).map((c) => ({ front: c.front.slice(0, 1000), back: c.back.slice(0, 2000) }));
  return { cards: out, skipped, used };
}
