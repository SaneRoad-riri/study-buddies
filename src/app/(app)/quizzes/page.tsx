"use client";

import { useCallback, useEffect, useState } from "react";
import { ShareButton, useOpenParam } from "@/components/Share";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon, RankBadge } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { AiBox, SubjectPicker, Empty, Field, Loading, Modal, PageHeader, ScopeToggle, SearchBox, SubjectTag } from "@/components/ui";
import { type AiQuiz, aiGenerate, takeDraft } from "@/lib/ai";
import { useMembers } from "@/lib/data";
import { ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

type Quiz = { id: number; owner_id: string; title: string; subject: string | null; created_at: string; questions: { count: number }[]; draft?: Question[] };
type Question = { prompt: string; choices: string[]; answer: number };
type Attempt = { quiz_id: number; user_id: string; score: number; total: number };

async function loadQuestions(id: number) {
  const { data } = await supabase.from("questions").select("prompt, choices, answer").eq("quiz_id", id).order("position");
  return (data as Question[]) ?? [];
}

/* ---------- editor ---------- */
function QuizEditor({ quiz, onDone, onClose }: { quiz: Partial<Quiz>; onDone: () => void; onClose: () => void }) {
  const blank = (): Question => ({ prompt: "", choices: ["", "", "", ""], answer: 0 });
  const [title, setTitle] = useState(quiz.title ?? "");
  const [subject, setSubject] = useState(quiz.subject ?? "");
  const [qs, setQs] = useState<Question[]>(quiz.draft?.length ? quiz.draft : [blank()]);
  const [ai, setAi] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (quiz.id) loadQuestions(quiz.id).then((q) => q.length && setQs(q));
  }, [quiz.id]);

  const upd = (i: number, f: (q: Question) => Question) => setQs((all) => all.map((q, j) => (j === i ? f(q) : q)));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const clean = qs
      .map((q) => {
        const kept = q.choices.map((c, k) => ({ c: c.trim(), k })).filter((x) => x.c);
        return { prompt: q.prompt.trim(), choices: kept.map((x) => x.c), answer: kept.findIndex((x) => x.k === q.answer) };
      })
      .filter((q) => q.prompt);
    if (!clean.length) return setError("Add at least one question.");
    const bad = clean.findIndex((q) => q.choices.length < 2 || q.answer < 0);
    if (bad >= 0) return setError(`Question ${bad + 1} needs at least 2 choices, and the correct one must be filled in.`);
    setBusy(true);
    setError("");
    let id = quiz.id;
    if (id) {
      const r = await supabase.from("quizzes").update({ title: title.trim(), subject: await ensureSubject(subject) }).eq("id", id);
      if (r.error) return (setBusy(false), setError(r.error.message));
      await supabase.from("questions").delete().eq("quiz_id", id);
    } else {
      const r = await supabase.from("quizzes").insert({ title: title.trim(), subject: await ensureSubject(subject) }).select("id").single();
      if (r.error) return (setBusy(false), setError(r.error.message));
      id = r.data.id;
    }
    const r2 = await supabase.from("questions").insert(clean.map((q, i) => ({ ...q, quiz_id: id, position: i })));
    if (r2.error) return (setBusy(false), setError(r2.error.message));
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Quiz name"><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} className="input" placeholder="Chapter 4 review" autoFocus /></Field>
        <Field label="Subject">
          <SubjectPicker value={subject} onChange={setSubject} />
        </Field>
      </div>

      {ai ? (
        <AiBox
          label="Make questions from your notes"
          countLabel="How many questions"
          defaultCount={8}
          maxCount={20}
          onClose={() => setAi(false)}
          onGenerate={async (text, count) => {
            const r = await aiGenerate("quiz", text, count);
            setQs((all) => [...all.filter((q) => q.prompt.trim()), ...r.questions]);
            if (!title.trim() && r.title) setTitle(r.title);
            setAi(false);
          }}
        />
      ) : (
        <button type="button" onClick={() => setAi(true)} className="btn btn-ghost w-full py-2"><Icon name="sparkle" size={16} /> Make questions with AI</button>
      )}

      {qs.map((q, i) => (
        <div key={i} className="rounded-2xl bg-surface-2 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-bold text-muted">Question {i + 1}</span>
            {qs.length > 1 && (
              <button type="button" onClick={() => setQs((a) => a.filter((_, j) => j !== i))} className="text-xs font-bold text-muted underline">Remove</button>
            )}
          </div>
          <textarea value={q.prompt} onChange={(e) => upd(i, (x) => ({ ...x, prompt: e.target.value }))} rows={2} maxLength={1000} className="input mt-2 resize-y" placeholder="What is the powerhouse of the cell?" />
          <p className="mt-3 text-xs font-bold text-muted">Choices · tap the circle next to the right answer</p>
          <div className="mt-2 space-y-2">
            {q.choices.map((c, k) => (
              <div key={k} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => upd(i, (x) => ({ ...x, answer: k }))}
                  className={`grid size-7 shrink-0 place-items-center rounded-full border-2 ${q.answer === k ? "border-[#3fb68b] bg-[#3fb68b] text-white" : "border-line"}`}
                  aria-label={`Mark choice ${k + 1} as correct`}
                >
                  {q.answer === k && <Icon name="check" size={14} />}
                </button>
                <input value={c} onChange={(e) => upd(i, (x) => ({ ...x, choices: x.choices.map((y, m) => (m === k ? e.target.value : y)) }))} maxLength={300} className="input py-2" placeholder={`Choice ${"ABCDEF"[k]}`} />
                {q.choices.length > 2 && (
                  <button type="button" onClick={() => upd(i, (x) => ({ ...x, choices: x.choices.filter((_, m) => m !== k), answer: x.answer === k ? 0 : x.answer > k ? x.answer - 1 : x.answer }))} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-softer" aria-label="Remove choice">
                    <Icon name="close" size={14} />
                  </button>
                )}
              </div>
            ))}
            {q.choices.length < 6 && (
              <button type="button" onClick={() => upd(i, (x) => ({ ...x, choices: [...x.choices, ""] }))} className="ml-9 text-sm font-bold text-accent-ink">+ Add choice</button>
            )}
          </div>
        </div>
      ))}
      <button type="button" onClick={() => setQs((a) => [...a, blank()])} className="btn btn-ghost py-2">+ Add question</button>

      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex justify-end gap-2 border-t-[1.5px] border-line pt-4">
        <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
        <button disabled={busy || !title.trim()} className="btn btn-primary disabled:opacity-60">{busy ? "Saving..." : "Save quiz"}</button>
      </div>
    </form>
  );
}

/* ---------- take a quiz ---------- */
function TakeQuiz({ quiz, questions, onFinished }: { quiz: Quiz; questions: Question[]; onFinished: () => void }) {
  const members = useMembers();
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [board, setBoard] = useState<{ user_id: string; score: number; total: number }[] | null>(null);

  async function finish(final: number) {
    await supabase.from("quiz_attempts").insert({ quiz_id: quiz.id, score: final, total: questions.length });
    const { data } = await supabase.from("quiz_attempts").select("user_id, score, total").eq("quiz_id", quiz.id);
    const best = new Map<string, { user_id: string; score: number; total: number }>();
    for (const a of data ?? []) {
      const prev = best.get(a.user_id);
      if (!prev || a.score / a.total > prev.score / prev.total) best.set(a.user_id, a);
    }
    setBoard([...best.values()].sort((a, b) => b.score / b.total - a.score / a.total).slice(0, 5));
    onFinished();
  }

  if (i >= questions.length)
    return (
      <div className="text-center">
        <div className="mx-auto w-fit"><Mascot size={76} mood={score / questions.length >= 0.7 ? "wow" : "happy"} /></div>
        <p className="mt-2 font-display text-4xl font-bold">{score} / {questions.length}</p>
        <p className="text-muted">{score === questions.length ? "Perfect score!" : score / questions.length >= 0.7 ? "Nice work!" : "Keep practicing, you got this."}</p>
        {board && board.length > 0 && (
          <div className="mt-6 text-left">
            <p className="font-display text-lg font-bold">Best scores</p>
            <ol className="mt-2 space-y-2">
              {board.map((b, k) => {
                const m = members.get(b.user_id);
                return (
                  <li key={b.user_id} className="flex items-center gap-3">
                    <RankBadge rank={k + 1} size={26} />
                    <Avatar name={m?.display_name || "?"} url={m?.avatar_url} emoji={m?.avatar_emoji} accent={m?.accent} size={30} />
                    <span className="flex-1 truncate font-semibold">{m?.display_name || "Friend"}</span>
                    <span className="font-bold text-accent-ink">{b.score}/{b.total}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        )}
      </div>
    );

  const q = questions[i];
  return (
    <div>
      <div className="flex justify-between text-sm font-bold text-muted">
        <span>Question {i + 1} of {questions.length}</span>
        <span>Score {score}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-softer"><div className="h-full bg-accent transition-all" style={{ width: `${(i / questions.length) * 100}%` }} /></div>
      <p className="mt-5 whitespace-pre-wrap font-display text-xl font-bold">{q.prompt}</p>
      <div className="mt-5 space-y-2">
        {q.choices.map((c, k) => {
          const state =
            picked === null
              ? "border-line bg-surface hover:border-accent"
              : k === q.answer
                ? "border-[#3fb68b] bg-mint"
                : k === picked
                  ? "border-red-400 bg-peach"
                  : "border-line bg-surface opacity-60";
          return (
            <button
              key={k}
              disabled={picked !== null}
              onClick={() => {
                setPicked(k);
                if (k === q.answer) setScore((s) => s + 1);
              }}
              className={`flex w-full items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left font-semibold transition ${state}`}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-softer text-sm font-bold text-accent-ink">{"ABCDEF"[k]}</span>
              <span className="whitespace-pre-wrap">{c}</span>
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <button
          onClick={() => {
            const last = i + 1 === questions.length;
            setPicked(null);
            setI(i + 1);
            if (last) finish(score);
          }}
          className="btn btn-primary mt-5 w-full"
        >
          {i + 1 === questions.length ? "See my score" : "Next question"} <Icon name="arrowRight" size={18} />
        </button>
      )}
    </div>
  );
}

/* ---------- page ---------- */
export default function QuizzesPage() {
  const { session } = useMe();
  const members = useMembers();
  const [quizzes, setQuizzes] = useState<Quiz[] | null>(null);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Partial<Quiz> | null>(null);
  const [taking, setTaking] = useState<{ quiz: Quiz; questions: Question[]; key: number } | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      supabase.from("quizzes").select("id, owner_id, title, subject, created_at, questions(count)").order("created_at", { ascending: false }),
      supabase.from("quiz_attempts").select("quiz_id, user_id, score, total"),
    ]);
    setQuizzes((a.data as Quiz[]) ?? []);
    setAttempts((b.data as Attempt[]) ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const subs = useSubjects();
  const [scope, setScope] = useScope();
  const shown = (quizzes ?? []).filter((d) => {
    if (scope === "mine" && subs.hasMine && d.subject && !subs.isMine(d.subject) && d.owner_id !== session.user.id) return false;
    const t = q.trim().toLowerCase();
    return !t || d.title.toLowerCase().includes(t) || (d.subject ?? "").toLowerCase().includes(t);
  });

  // arriving from "Make a quiz" on a note
  useEffect(() => {
    const d = takeDraft<AiQuiz>("quiz");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (d) setEditing({ title: d.draft.title, subject: d.subject, draft: d.draft.questions });
  }, []);

  async function take(quiz: Quiz) {
    const questions = await loadQuestions(quiz.id);
    setTaking((t) => ({ quiz, questions, key: (t?.key ?? 0) + 1 }));
  }
  const openById = useCallback((id: number) => {
    const z = quizzes?.find((x) => x.id === id);
    if (z && (z.questions[0]?.count ?? 0) > 0) take(z);
  }, [quizzes]);  
  useOpenParam(quizzes !== null, openById);

  async function remove(id: number) {
    await supabase.from("quizzes").delete().eq("id", id);
    setConfirmDel(null);
    load();
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Quizzes"
        subtitle="Make multiple-choice quizzes for the squad and see who gets the best score."
        action={<button onClick={() => setEditing({})} className="btn btn-primary"><Icon name="quiz" size={18} /> New quiz</button>}
      />

      {quizzes === null ? (
        <Loading />
      ) : quizzes.length === 0 ? (
        <Empty title="No quizzes yet" text="Make a quiz to test each other before the exam. Tip: flashcard decks also have a quick 'Quiz me' mode." action={<button onClick={() => setEditing({})} className="btn btn-primary">Make a quiz</button>} />
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="sm:w-80"><SearchBox value={q} onChange={setQ} placeholder="Search quizzes" /></div>
            <ScopeToggle scope={scope} onChange={setScope} hasMine={subs.hasMine} />
          </div>
          {shown.length === 0 && <p className="mt-8 text-center text-muted">No quizzes here yet. Try Everything, or make one.</p>}
          <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((z) => {
              const a = members.get(z.owner_id);
              const n = z.questions[0]?.count ?? 0;
              const mine = attempts.filter((t) => t.quiz_id === z.id && t.user_id === session.user.id);
              const best = mine.reduce<Attempt | null>((b, t) => (!b || t.score / t.total > b.score / b.total ? t : b), null);
              const players = new Set(attempts.filter((t) => t.quiz_id === z.id).map((t) => t.user_id)).size;
              return (
                <div key={z.id} className="card flex flex-col p-5">
                  <div className="flex items-start justify-between gap-2">
                    <SubjectTag subject={z.subject} />
                    {best && <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs font-bold">Your best {best.score}/{best.total}</span>}
                  </div>
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{z.title}</p>
                  <p className="text-sm text-muted">{n} question{n === 1 ? "" : "s"} · {players} {players === 1 ? "person has" : "people have"} taken it</p>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <Avatar name={a?.display_name || "?"} url={a?.avatar_url} emoji={a?.avatar_emoji} accent={a?.accent} size={22} />
                    <span className="truncate font-semibold">{a?.display_name || "Friend"}</span>
                  </div>
                  <button onClick={() => take(z)} disabled={!n} className="btn btn-primary mt-4 py-2 disabled:opacity-50"><Icon name="play" size={16} /> {best ? "Try again" : "Take quiz"}</button>
                  <div className="mt-3 flex items-center justify-end gap-3 text-xs font-bold text-muted">
                    <ShareButton small up className="mr-auto" card={{ kind: "quiz", id: z.id, title: z.title, sub: [z.subject, `${n} question${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }} />
                    {z.owner_id === session.user.id &&
                      (confirmDel === z.id ? (
                        <>
                          <span>Delete quiz?</span>
                          <button onClick={() => remove(z.id)} className="text-red-500 underline">Delete</button>
                          <button onClick={() => setConfirmDel(null)} className="underline">Keep</button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setEditing(z)} className="underline">Edit</button>
                          <button onClick={() => setConfirmDel(z.id)} className="underline">Delete</button>
                        </>
                      ))}
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit quiz" : "New quiz"} wide>
        {editing && <QuizEditor quiz={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
      </Modal>
      <Modal open={!!taking} onClose={() => setTaking(null)} title={taking?.quiz.title ?? ""}>
        {taking && <TakeQuiz key={taking.key} quiz={taking.quiz} questions={taking.questions} onFinished={load} />}
      </Modal>
    </div>
  );
}
