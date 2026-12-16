"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ShareButton, useOpenParam } from "@/components/Share";
import { PrivateTag, ShareWithRoom, Visibility, roomScope } from "@/components/Rooms";
import { getRoomId, useRooms } from "@/lib/room";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon, RankBadge } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { AiBox, SubjectPicker, Empty, Field, Loading, Modal, PageHeader, ScopeToggle, SearchBox, SubjectTag } from "@/components/ui";
import { type AiQuiz, aiGenerate, takeDraft } from "@/lib/ai";
import { Choice, Countdown, FocusShell, Key, useKeys } from "@/components/StudyFocus";
import { useMembers } from "@/lib/data";
import { shuffle } from "@/lib/study";
import { ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

type Quiz = { id: number; owner_id: string; room_id?: string | null; title: string; subject: string | null; created_at: string; questions: { count: number }[]; draft?: Question[] };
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
  const [isPrivate, setPrivate] = useState(quiz.id ? quiz.room_id == null : false);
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
      const r = await supabase.from("quizzes").update({ title: title.trim(), subject: await ensureSubject(subject), room_id: isPrivate ? null : getRoomId() }).eq("id", id);
      if (r.error) return (setBusy(false), setError(r.error.message));
      await supabase.from("questions").delete().eq("quiz_id", id);
    } else {
      const r = await supabase.from("quizzes").insert({ title: title.trim(), subject: await ensureSubject(subject), room_id: isPrivate ? null : getRoomId() }).select("id").single();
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
      <Visibility isPrivate={isPrivate} onChange={setPrivate} />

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

/* ---------- take a quiz (full-screen focus mode) ---------- */
type Plan = { exam: boolean; minutes: number; shuffled: boolean };

const examChoices = (n: number) => [...new Set([Math.ceil(n / 2), n, Math.ceil(n * 1.5), n * 2].map((m) => Math.max(1, m)))];

function Opt({ on, icon, title, text, onClick }: { on: boolean; icon: "target" | "clock"; title: string; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className={`flex items-start gap-3 rounded-2xl border-[1.5px] p-4 text-left transition ${on ? "border-accent bg-softer" : "border-line bg-surface hover:border-accent"}`}>
      <span className={`grid size-10 shrink-0 place-items-center rounded-full ${on ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}><Icon name={icon} size={20} /></span>
      <span>
        <span className="block font-display text-lg font-bold">{title}</span>
        <span className="block text-sm text-muted">{text}</span>
      </span>
    </button>
  );
}

function StartSheet({ quiz, count, tookBefore, onStart }: { quiz: Quiz; count: number; tookBefore: boolean; onStart: (p: Plan) => void }) {
  const opts = examChoices(count);
  const [exam, setExam] = useState(false);
  const [minutes, setMinutes] = useState(opts[1] ?? opts[0]);
  const [shuffled, setShuffled] = useState(tookBefore);
  return (
    <div>
      <p className="text-sm text-muted">{quiz.subject ? `${quiz.subject} · ` : ""}{count} question{count === 1 ? "" : "s"}</p>
      <div className="mt-4 grid gap-3">
        <Opt on={!exam} icon="target" title="Practice" text="See the right answer after each question." onClick={() => setExam(false)} />
        <Opt on={exam} icon="clock" title="Timed exam" text="Beat the clock like the real test. Answers show at the end." onClick={() => setExam(true)} />
      </div>
      {exam && (
        <div className="mt-4">
          <p className="text-sm font-bold">Time limit</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {opts.map((m) => (
              <button key={m} type="button" onClick={() => setMinutes(m)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${minutes === m ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}>
                {m} min
              </button>
            ))}
          </div>
        </div>
      )}
      <label className="mt-4 flex cursor-pointer items-center gap-2.5 text-sm font-semibold">
        <input type="checkbox" checked={shuffled} onChange={(e) => setShuffled(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        <Icon name="shuffle" size={16} className="text-accent-ink" /> Shuffle the questions
      </label>
      <button onClick={() => onStart({ exam, minutes, shuffled })} className="btn btn-primary mt-5 w-full">
        <Icon name="play" size={18} /> {exam ? `Start ${minutes}-minute exam` : "Start quiz"}
      </button>
      <p className="mt-2 hidden text-center text-xs text-muted sm:block">Opens full screen. Press the number keys to answer, Enter to go on, Esc to leave.</p>
    </div>
  );
}

type Phase = "asking" | "results" | "roundEnd" | "allFixed";

function QuizSession({ quiz, questions, plan: firstPlan, onExit, onSaved }: { quiz: Quiz; questions: Question[]; plan: Plan; onExit: () => void; onSaved: () => void }) {
  const members = useMembers();
  const all = useMemo(() => questions.map((_, i) => i), [questions]);
  const [plan, setPlan] = useState(firstPlan);
  const [kind, setKind] = useState<"full" | "fix">("full");
  const [order, setOrder] = useState<number[]>(() => (firstPlan.shuffled ? shuffle(all) : all));
  const [answers, setAnswers] = useState<(number | null)[]>(() => questions.map(() => null));
  const [pos, setPos] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [phase, setPhase] = useState<Phase>("asking");
  const [endAt, setEndAt] = useState<number | null>(() => (firstPlan.exam ? Date.now() + firstPlan.minutes * 60000 : null));
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [usedMs, setUsedMs] = useState(0);
  const [score, setScore] = useState(0);
  const [mistakes, setMistakes] = useState<number[]>([]); // question indexes missed in the last full run
  const [fix, setFix] = useState({ round: 1, total: 0, left: [] as number[] });
  const [board, setBoard] = useState<{ user_id: string; score: number; total: number }[] | null>(null);
  const [leaving, setLeaving] = useState(false);

  const exam = kind === "full" && plan.exam;
  const qi = order[pos];
  const q = questions[qi];
  const last = pos === order.length - 1;
  const answeredCount = answers.filter((a) => a !== null).length;

  function begin(k: "full" | "fix", ord: number[], p: Plan = plan) {
    setKind(k);
    setOrder(ord);
    setAnswers(ord.map(() => null));
    setPos(0);
    setRevealed(false);
    setPhase("asking");
    setLeaving(false);
    setEndAt(k === "full" && p.exam ? Date.now() + p.minutes * 60000 : null);
    setStartedAt(Date.now());
  }
  function takeAgain(p: Plan) {
    setPlan(p);
    begin("full", shuffle(all), p);
  }
  function fixMistakes(list: number[], round = 1) {
    setFix((f) => ({ round, total: round === 1 ? list.length : f.total, left: list }));
    begin("fix", shuffle(list));
  }

  async function finish(final = answers) {
    const wrong = order.filter((i, p) => final[p] !== questions[i].answer);
    if (kind === "fix") {
      if (!wrong.length) return setPhase("allFixed");
      setFix((f) => ({ ...f, left: wrong, round: f.round + 1 }));
      return setPhase("roundEnd");
    }
    const s = order.length - wrong.length;
    setScore(s);
    setMistakes(wrong);
    setUsedMs(Date.now() - startedAt);
    setPhase("results");
    setBoard(null);
    await supabase.from("quiz_attempts").insert({ quiz_id: quiz.id, score: s, total: order.length });
    const { data } = await supabase.from("quiz_attempts").select("user_id, score, total").eq("quiz_id", quiz.id);
    const best = new Map<string, { user_id: string; score: number; total: number }>();
    for (const a of data ?? []) {
      const prev = best.get(a.user_id);
      if (!prev || a.score / a.total > prev.score / prev.total) best.set(a.user_id, a);
    }
    setBoard([...best.values()].sort((a, b) => b.score / b.total - a.score / a.total).slice(0, 5));
    onSaved();
  }

  function pick(k: number) {
    if (phase !== "asking" || !q || k >= q.choices.length) return;
    if (exam) return setAnswers((a) => a.map((x, p) => (p === pos ? k : x)));
    if (revealed) return;
    setAnswers((a) => a.map((x, p) => (p === pos ? k : x)));
    setRevealed(true);
  }
  function next() {
    if (phase !== "asking") return;
    if (exam) return last ? finish() : setPos(pos + 1);
    if (!revealed) return;
    if (last) return finish();
    setPos(pos + 1);
    setRevealed(false);
  }

  useKeys((e) => {
    if (leaving) return;
    if (phase === "asking") {
      const n = Number(e.key);
      if (n >= 1 && n <= 6) return pick(n - 1);
      if (e.key === "Enter" || e.key === "ArrowRight") {
        e.preventDefault();
        return next();
      }
      if (e.key === "ArrowLeft" && exam && pos > 0) return setPos(pos - 1);
    }
  });

  const requestExit = () => {
    if (phase === "asking" && answeredCount > 0 && !leaving) setLeaving(true);
    else onExit();
  };

  const label =
    phase !== "asking"
      ? kind === "fix" ? "Practice my mistakes" : plan.exam ? "Timed exam" : "Practice"
      : kind === "fix"
        ? `My mistakes · round ${fix.round} · ${pos + 1} of ${order.length}`
        : `${exam ? "Timed exam" : "Practice"} · ${pos + 1} of ${order.length}`;
  const progress = phase === "asking" ? (exam ? answeredCount / order.length : (pos + (revealed ? 1 : 0)) / order.length) : 1;
  const mins = Math.floor(usedMs / 60000);
  const secs = Math.round((usedMs % 60000) / 1000);

  return (
    <FocusShell
      title={quiz.title}
      label={label}
      progress={progress}
      onExit={requestExit}
      timer={phase === "asking" && endAt ? <Countdown endAt={endAt} onEnd={() => finish()} /> : undefined}
      hint={
        phase === "asking" ? (
          <>
            <Key>1</Key>-<Key>{Math.min(q?.choices.length ?? 4, 6)}</Key> answer · <Key>Enter</Key> {exam ? "next" : "next question"}
            {exam && <> · <Key>←</Key> back</>} · <Key>Esc</Key> leave
          </>
        ) : undefined
      }
    >
      {leaving && (
        <div className="fixed inset-0 z-20 grid place-items-center bg-black/30 p-6" onMouseDown={() => setLeaving(false)}>
          <div className="card w-full max-w-sm p-6 text-center" onMouseDown={(e) => e.stopPropagation()}>
            <p className="font-display text-xl font-bold">Leave this quiz?</p>
            <p className="mt-1 text-sm text-muted">{kind === "fix" ? "You can practice your mistakes again later." : "Your answers so far won't be saved."}</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button onClick={onExit} className="btn btn-ghost">Leave</button>
              <button onClick={() => setLeaving(false)} className="btn btn-primary" autoFocus>Keep going</button>
            </div>
          </div>
        </div>
      )}

      {phase === "asking" && q && (
        <div key={`${kind}-${pos}`} className="pop-in">
          {exam && order.length > 1 && (
            <div className="mb-5 flex flex-wrap gap-1.5" aria-label="Jump to a question">
              {order.map((_, p) => (
                <button
                  key={p}
                  onClick={() => setPos(p)}
                  aria-label={`Question ${p + 1}${answers[p] !== null ? ", answered" : ""}`}
                  className={`grid size-7 place-items-center rounded-full text-xs font-bold transition ${p === pos ? "bg-accent text-on-accent" : answers[p] !== null ? "bg-soft text-accent-ink" : "bg-surface text-muted ring-[1.5px] ring-line"}`}
                >
                  {p + 1}
                </button>
              ))}
            </div>
          )}
          <p className="whitespace-pre-wrap font-display text-2xl font-bold leading-snug sm:text-3xl">{q.prompt}</p>
          <div className="mt-6 space-y-2.5">
            {q.choices.map((c, k) => {
              const mine = answers[pos] === k;
              const state = exam
                ? mine ? "chosen" : "idle"
                : !revealed ? "idle" : k === q.answer ? "right" : mine ? "wrong" : "dim";
              return <Choice key={k} n={k + 1} text={c} state={state} disabled={!exam && revealed} onClick={() => pick(k)} />;
            })}
          </div>
          {!exam && revealed && (
            <p className={`mt-4 rounded-2xl px-4 py-2.5 text-sm font-bold ${answers[pos] === q.answer ? "bg-mint" : "bg-peach"}`}>
              {answers[pos] === q.answer ? "Correct!" : `Not quite. The answer is "${q.choices[q.answer]}".`}
            </p>
          )}
          <div className="mt-5 flex gap-2">
            {exam && pos > 0 && (
              <button onClick={() => setPos(pos - 1)} className="btn btn-ghost bg-surface"><Icon name="chevLeft" size={18} /> Back</button>
            )}
            {(exam || revealed) && (
              <button onClick={next} className="btn btn-primary flex-1">
                {exam ? (last ? "Hand in" : "Next") : last ? (kind === "fix" ? "Finish round" : "See my score") : "Next question"} <Icon name="arrowRight" size={18} />
              </button>
            )}
          </div>
          {exam && last && answeredCount < order.length && (
            <p className="mt-2 text-center text-sm font-semibold text-muted">{order.length - answeredCount} question{order.length - answeredCount === 1 ? "" : "s"} still blank</p>
          )}
        </div>
      )}

      {phase === "roundEnd" && (
        <div className="pop-in text-center">
          <div className="mx-auto w-fit"><Mascot size={80} mood="happy" /></div>
          <p className="mt-3 font-display text-3xl font-bold">{fix.total - fix.left.length} of {fix.total} fixed</p>
          <p className="text-muted">{fix.left.length} more to go. They come back until you get them right.</p>
          <button onClick={() => fixMistakes(fix.left, fix.round)} className="btn btn-primary mx-auto mt-6" autoFocus>
            Next round <Icon name="arrowRight" size={18} />
          </button>
        </div>
      )}

      {phase === "allFixed" && (
        <div className="pop-in text-center">
          <div className="mx-auto w-fit floaty"><Mascot size={88} mood="wow" /></div>
          <p className="mt-3 font-display text-3xl font-bold">All mistakes fixed!</p>
          <p className="text-muted">You got every one right{fix.round > 1 ? ` in ${fix.round} rounds` : " on the first try"}. Ready for the real thing?</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={() => takeAgain(plan)} className="btn btn-primary"><Icon name="shuffle" size={17} /> Take the whole quiz again</button>
            <button onClick={onExit} className="btn btn-ghost bg-surface">Done</button>
          </div>
        </div>
      )}

      {phase === "results" && (
        <div className="pop-in">
          <div className="text-center">
            <div className="mx-auto w-fit"><Mascot size={80} mood={score / order.length >= 0.7 ? "wow" : "happy"} /></div>
            <p className="mt-2 font-display text-5xl font-bold">{score} / {order.length}</p>
            <p className="text-muted">
              {score === order.length ? "Perfect score!" : score / order.length >= 0.7 ? "Nice work!" : "Keep practicing, you got this."}
              {plan.exam && ` Finished in ${mins ? `${mins} min ` : ""}${secs} sec.`}
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-2">
              {mistakes.length > 0 && (
                <button onClick={() => fixMistakes(mistakes)} className="btn btn-primary"><Icon name="target" size={17} /> Practice my mistakes ({mistakes.length})</button>
              )}
              <button onClick={() => takeAgain(plan)} className={`btn ${mistakes.length ? "btn-ghost bg-surface" : "btn-primary"}`}><Icon name="shuffle" size={17} /> Take again</button>
            </div>
            <button onClick={() => takeAgain({ ...plan, exam: !plan.exam, minutes: plan.minutes || examChoices(order.length)[1] || 1 })} className="mt-3 text-sm font-bold text-accent-ink underline">
              {plan.exam ? "Take it again as practice" : `Take it as a ${plan.minutes || examChoices(order.length)[1] || 1}-minute timed exam`}
            </button>
          </div>

          {mistakes.length > 0 && (
            <div className="card mt-6 p-5">
              <p className="font-display text-lg font-bold">What you missed</p>
              <ul className="mt-3 space-y-3">
                {mistakes.map((i) => {
                  const p = order.indexOf(i);
                  const mine = answers[p];
                  const qq = questions[i];
                  return (
                    <li key={i} className="rounded-2xl bg-surface-2 p-3.5 text-sm">
                      <p className="whitespace-pre-wrap font-bold">{qq.prompt}</p>
                      <p className="mt-1.5 flex items-start gap-1.5 text-red-500"><Icon name="close" size={15} className="mt-0.5" /> {mine === null ? "No answer" : qq.choices[mine]}</p>
                      <p className="mt-1 flex items-start gap-1.5 font-semibold text-[#2f9a73]"><Icon name="check" size={15} className="mt-0.5" /> {qq.choices[qq.answer]}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {board && board.length > 0 && (
            <div className="card mt-4 p-5">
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
      )}
    </FocusShell>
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
  const [taking, setTaking] = useState<{ quiz: Quiz; questions: Question[]; key: number; plan?: Plan } | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const { roomId, room } = useRooms();
  const me = session.user.id;
  const load = useCallback(async () => {
    if (!roomId) return;
    const [a, b] = await Promise.all([
      supabase.from("quizzes").select("id, owner_id, room_id, title, subject, created_at, questions(count)").or(roomScope(roomId, "owner_id", me)).order("created_at", { ascending: false }),
      supabase.from("quiz_attempts").select("quiz_id, user_id, score, total"),
    ]);
    setQuizzes((a.data as Quiz[]) ?? []);
    setAttempts((b.data as Attempt[]) ?? []);
  }, [roomId, me]);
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
        subtitle={`Make multiple-choice quizzes for ${room?.name ?? "your room"} and see who gets the best score. Keep any quiz just for you.`}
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
                    <span className="flex shrink-0 items-center gap-1.5">
                      {z.room_id == null && <PrivateTag />}
                      {best && <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs font-bold">Your best {best.score}/{best.total}</span>}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{z.title}</p>
                  <p className="text-sm text-muted">{n} question{n === 1 ? "" : "s"} · {players} {players === 1 ? "person has" : "people have"} taken it</p>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <Avatar name={a?.display_name || "?"} url={a?.avatar_url} emoji={a?.avatar_emoji} accent={a?.accent} size={22} />
                    <span className="truncate font-semibold">{a?.display_name || "Friend"}</span>
                  </div>
                  <button onClick={() => take(z)} disabled={!n} className="btn btn-primary mt-4 py-2 disabled:opacity-50"><Icon name="play" size={16} /> {best ? "Try again" : "Take quiz"}</button>
                  <div className="mt-3 flex items-center justify-end gap-3 text-xs font-bold text-muted">
                    {z.room_id == null ? (
                      <ShareWithRoom table="quizzes" id={z.id} onDone={load} className="mr-auto px-3 py-1.5 text-xs" />
                    ) : (
                      <ShareButton small className="mr-auto" card={{ kind: "quiz", id: z.id, title: z.title, sub: [z.subject, `${n} question${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }} />
                    )}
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
      <Modal open={!!taking && !taking.plan} onClose={() => setTaking(null)} title={taking?.quiz.title ?? ""}>
        {taking && (
          <StartSheet
            quiz={taking.quiz}
            count={taking.questions.length}
            tookBefore={attempts.some((t) => t.quiz_id === taking.quiz.id && t.user_id === session.user.id)}
            onStart={(plan) => setTaking({ ...taking, plan })}
          />
        )}
      </Modal>
      {taking?.plan && <QuizSession key={taking.key} quiz={taking.quiz} questions={taking.questions} plan={taking.plan} onExit={() => setTaking(null)} onSaved={load} />}
    </div>
  );
}
