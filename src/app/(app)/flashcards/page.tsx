"use client";

import { PrivateTag, ShareWithRoom, Visibility, roomScope } from "@/components/Rooms";
import { getRoomId, useRooms } from "@/lib/room";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ShareButton, useOpenParam } from "@/components/Share";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { AiBox, SubjectPicker, Empty, Field, Loading, Modal, PageHeader, ScopeToggle, SearchBox, SubjectTag } from "@/components/ui";
import { type AiCards, aiGenerate, takeDraft } from "@/lib/ai";
import { FocusShell, Choice, Key, useKeys } from "@/components/StudyFocus";
import { useMembers } from "@/lib/data";
import { type SplitId, SPLITS, parseCardList, shuffle } from "@/lib/study";
import { ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

type Deck = { id: number; owner_id: string; room_id: string | null; title: string; subject: string | null; created_at: string; cards: { count: number }[]; draft?: { front: string; back: string }[]; paste?: boolean };
type Card = { id?: number; front: string; back: string };

async function loadCards(deckId: number) {
  const { data } = await supabase.from("cards").select("id, front, back").eq("deck_id", deckId).order("position");
  return (data as Card[]) ?? [];
}

/* ---------- paste a list of cards ---------- */
const PASTE_EXAMPLE = "Mitochondria - powerhouse of the cell\nRibosome - makes proteins\nNucleus - holds the DNA";

function PasteImport({ onAdd, onClose }: { onAdd: (rows: Card[]) => void; onClose: () => void }) {
  const [text, setText] = useState("");
  const [how, setHow] = useState<SplitId>("auto");
  const [swap, setSwap] = useState(false);
  const parsed = useMemo(() => parseCardList(text, how, swap), [text, how, swap]);
  const usedLabel = SPLITS.find((x) => x.id === parsed.used)?.label.replace(/\s+/g, " ");
  const n = parsed.cards.length;

  return (
    <div className="rounded-2xl bg-softer p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-display text-lg font-bold">Paste a list</p>
          <p className="text-sm text-muted">One card per line, like <code className="rounded bg-surface px-1">term - definition</code>. Dashes, colons, tabs from a spreadsheet, = and -&gt; all work. Bullets and numbers are cleaned up.</p>
        </div>
        <button type="button" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-soft" aria-label="Close paste"><Icon name="close" size={15} /></button>
      </div>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className="input mt-3 font-mono text-sm" placeholder={PASTE_EXAMPLE} autoFocus />

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-bold text-muted">Split on</span>
        {SPLITS.map((x) => (
          <button key={x.id} type="button" onClick={() => setHow(x.id)} className={`whitespace-pre rounded-full px-2.5 py-1 text-xs font-bold ${how === x.id ? "bg-accent text-on-accent" : "bg-surface text-accent-ink"}`}>
            {x.id === "auto" && how === "auto" && text.trim() ? `Auto (${usedLabel})` : x.label}
          </button>
        ))}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-xs font-bold">
          <input type="checkbox" checked={swap} onChange={(e) => setSwap(e.target.checked)} className="accent-[var(--accent)]" /> Swap sides
        </label>
      </div>

      {text.trim() && (
        <div className="mt-3">
          <p className="text-sm font-bold">
            Preview · {n} card{n === 1 ? "" : "s"}
            {parsed.skipped.length > 0 && <span className="ml-2 rounded-full bg-peach px-2 py-0.5 text-xs text-ink">{parsed.skipped.length} line{parsed.skipped.length === 1 ? "" : "s"} skipped</span>}
          </p>
          {n > 0 && (
            <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border-[1.5px] border-line bg-surface">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-surface-2 text-xs text-muted">
                  <tr><th className="w-8 px-3 py-1.5"></th><th className="px-3 py-1.5">Front</th><th className="px-3 py-1.5">Back</th></tr>
                </thead>
                <tbody>
                  {parsed.cards.slice(0, 200).map((c, i) => (
                    <tr key={i} className="border-t border-line align-top">
                      <td className="px-3 py-1.5 text-xs font-bold text-muted">{i + 1}</td>
                      <td className="px-3 py-1.5 font-semibold">{c.front}</td>
                      <td className="px-3 py-1.5">{c.back}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {parsed.skipped.length > 0 && (
            <p className="mt-2 text-xs text-muted">
              Skipped (no separator found): {parsed.skipped.slice(0, 3).map((l) => `"${l.length > 40 ? l.slice(0, 40) + "..." : l}"`).join(", ")}
              {parsed.skipped.length > 3 ? ` and ${parsed.skipped.length - 3} more` : ""}. Try another option in Split on.
            </p>
          )}
        </div>
      )}
      <button type="button" disabled={!n} onClick={() => onAdd(parsed.cards)} className="btn btn-primary mt-3 py-2 disabled:opacity-50">
        <Icon name="plus" size={16} /> Add {n || ""} card{n === 1 ? "" : "s"}
      </button>
    </div>
  );
}

/* ---------- editor ---------- */
function DeckEditor({ deck, onDone, onClose }: { deck: Partial<Deck>; onDone: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(deck.title ?? "");
  const [subject, setSubject] = useState(deck.subject ?? "");
  const [cards, setCards] = useState<Card[]>(deck.draft?.length ? deck.draft : deck.paste ? [] : [{ front: "", back: "" }, { front: "", back: "" }]);
  const [ai, setAi] = useState(false);
  const [paste, setPaste] = useState(!!deck.paste);
  const [isPrivate, setPrivate] = useState(deck.id ? deck.room_id == null : false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (deck.id) loadCards(deck.id).then((c) => c.length && setCards(c));
  }, [deck.id]);

  const set = (i: number, k: "front" | "back", v: string) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));

  const hasCards = cards.some((c) => c.front.trim() || c.back.trim());
  function addPasted(rows: Card[]) {
    setCards((cs) => [...cs.filter((c) => c.front.trim() || c.back.trim()), ...rows]);
    setPaste(false);
    setError("");
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const good = cards.filter((c) => c.front.trim() && c.back.trim());
    if (!good.length) return setError("Add at least one card with both sides filled in.");
    setBusy(true);
    setError("");
    let id = deck.id;
    const subj = await ensureSubject(subject);
    if (id) {
      const r = await supabase.from("decks").update({ title: title.trim(), subject: subj, room_id: isPrivate ? null : getRoomId() }).eq("id", id);
      if (r.error) return (setBusy(false), setError(r.error.message));
      const keep = good.filter((c) => c.id).map((c) => c.id!);
      const del = supabase.from("cards").delete().eq("deck_id", id);
      await (keep.length ? del.not("id", "in", `(${keep.join(",")})`) : del);
    } else {
      const r = await supabase.from("decks").insert({ title: title.trim(), subject: subj, room_id: isPrivate ? null : getRoomId() }).select("id").single();
      if (r.error) return (setBusy(false), setError(r.error.message));
      id = r.data.id;
    }
    const rows = good.map((c, i) => ({ id: c.id, deck_id: id, front: c.front.trim(), back: c.back.trim(), position: i }));
    // card ids are made by the database, so existing cards are updated one by one (an upsert would try to write the id)
    const olds = rows.filter((r) => r.id);
    const news = rows.filter((r) => !r.id).map(({ id: _skip, ...r }) => r); // eslint-disable-line @typescript-eslint/no-unused-vars
    const ups = await Promise.all(olds.map((r) => supabase.from("cards").update({ front: r.front, back: r.back, position: r.position }).eq("id", r.id!)));
    const r1 = ups.find((u) => u.error) ?? { error: null };
    const r2 = r1.error ? r1 : news.length ? await supabase.from("cards").insert(news) : { error: null };
    if (r2.error) return (setBusy(false), setError(r2.error.message));
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Deck name"><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} className="input" placeholder="Bio: cell parts" autoFocus /></Field>
        <Field label="Subject">
          <SubjectPicker value={subject} onChange={setSubject} />
        </Field>
      </div>

      <Visibility isPrivate={isPrivate} onChange={setPrivate} />

      {paste && !hasCards && <PasteImport onAdd={addPasted} onClose={() => setPaste(false)} />}

      <div className="space-y-3">
        {cards.map((c, i) => (
          <div key={i} className="flex gap-2 rounded-2xl bg-surface-2 p-3">
            <span className="mt-2.5 w-6 shrink-0 text-center text-sm font-bold text-muted">{i + 1}</span>
            <div className="grid flex-1 gap-2 sm:grid-cols-2">
              <textarea value={c.front} onChange={(e) => set(i, "front", e.target.value)} maxLength={1000} rows={2} className="input resize-y py-2" placeholder="Term or question" />
              <textarea value={c.back} onChange={(e) => set(i, "back", e.target.value)} maxLength={2000} rows={2} className="input resize-y py-2" placeholder="Definition or answer" />
            </div>
            <button type="button" onClick={() => setCards((cs) => cs.filter((_, j) => j !== i))} className="mt-1.5 grid size-8 shrink-0 place-items-center rounded-full text-muted hover:bg-softer" aria-label="Remove card">
              <Icon name="close" size={15} />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setCards((cs) => [...cs, { front: "", back: "" }])} className="btn btn-ghost py-2">+ Add card</button>
        <button type="button" onClick={() => setPaste((p) => !p)} className="btn btn-ghost py-2"><Icon name="copy" size={16} /> Paste a list</button>
        <button type="button" onClick={() => setAi((a) => !a)} className="btn btn-ghost py-2"><Icon name="sparkle" size={16} /> Make cards with AI</button>
      </div>
      {ai && (
        <AiBox
          label="Make flashcards from your notes"
          countLabel="How many cards"
          defaultCount={12}
          onClose={() => setAi(false)}
          onGenerate={async (text, count) => {
            const r = await aiGenerate("flashcards", text, count);
            setCards((cs) => [...cs.filter((c) => c.front.trim() || c.back.trim()), ...r.cards]);
            if (!title.trim() && r.title) setTitle(r.title);
            setAi(false);
          }}
        />
      )}
      {paste && hasCards && <PasteImport onAdd={addPasted} onClose={() => setPaste(false)} />}

      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex justify-end gap-2 border-t-[1.5px] border-line pt-4">
        <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
        <button disabled={busy || !title.trim()} className="btn btn-primary disabled:opacity-60">{busy ? "Saving..." : "Save deck"}</button>
      </div>
    </form>
  );
}

/* ---------- study (flip cards) ---------- */
type Review = { card_id: number; box: number; due_at: string; lapses: number };
// days until a card comes back, by box (0 = new / just missed, 5 = known well)
const GAPS = [0, 1, 3, 7, 14, 30];

async function loadReviews(cardIds: number[]) {
  if (!cardIds.length) return new Map<number, Review>();
  const { data } = await supabase.from("card_reviews").select("card_id, box, due_at, lapses").in("card_id", cardIds);
  return new Map(((data ?? []) as Review[]).map((r) => [r.card_id, r]));
}

/** Cards that are due or never seen, the ones you keep missing first. */
function pickDue(cards: Card[], reviews: Map<number, Review>) {
  const now = Date.now();
  return cards
    .filter((c) => {
      const r = reviews.get(c.id!);
      return !r || new Date(r.due_at).getTime() <= now;
    })
    .sort((a, b) => (reviews.get(b.id!)?.lapses ?? 0) - (reviews.get(a.id!)?.lapses ?? 0));
}

function nextReviewLabel(reviews: Map<number, Review>, cards: Card[]) {
  const times = cards.map((c) => reviews.get(c.id!)).filter(Boolean).map((r) => new Date(r!.due_at).getTime());
  if (!times.length) return null;
  const t = Math.min(...times);
  const days = Math.round((t - Date.now()) / 86400000);
  return days <= 0 ? "later today" : days === 1 ? "tomorrow" : `in ${days} days`;
}

function Study({ title, cards: all, due, reviews: initial, practice: startPractice, onExit }: { title: string; cards: Card[]; due: Card[]; reviews: Map<number, Review>; practice: boolean; onExit: () => void }) {
  const { session } = useMe();
  const [reviews, setReviews] = useState(() => new Map(initial));
  const [practice, setPractice] = useState(startPractice || due.length === 0);
  const [queue, setQueue] = useState<Card[]>(() => (startPractice || due.length === 0 ? shuffle(all) : due));
  const [pos, setPos] = useState(0);
  const [round, setRound] = useState(1);
  const [flipped, setFlipped] = useState(false);
  const [missed, setMissed] = useState<Card[]>([]); // "Didn't know" taps this round
  const [everMissed, setEverMissed] = useState<Set<number>>(() => new Set());
  const done = pos >= queue.length;

  function save(c: Card, ok: boolean) {
    if (practice || !c.id) return;
    const r = reviews.get(c.id);
    const box = ok ? (everMissed.has(c.id) ? 1 : Math.min((r?.box ?? 0) + 1, 5)) : 0;
    const due_at = new Date(Date.now() + GAPS[box] * 86400000).toISOString();
    const row = { user_id: session.user.id, card_id: c.id, box, due_at, lapses: (r?.lapses ?? 0) + (ok ? 0 : 1), reviewed_at: new Date().toISOString() };
    setReviews((m) => new Map(m).set(c.id!, row));
    supabase.from("card_reviews").upsert(row, { onConflict: "user_id,card_id" }).then(({ error }) => error && console.warn(error.message));
  }

  function mark(ok: boolean) {
    const c = queue[pos];
    if (!c || !flipped) return;
    save(c, ok);
    if (!ok) {
      setMissed((m) => [...m, c]);
      if (c.id) setEverMissed((s) => new Set(s).add(c.id!));
    }
    setFlipped(false);
    setPos(pos + 1);
  }
  function startRound(cards: Card[], nextRound: number, asPractice: boolean) {
    setPractice(asPractice);
    setQueue(cards);
    setPos(0);
    setRound(nextRound);
    setMissed([]);
    setFlipped(false);
    if (nextRound === 1) setEverMissed(new Set());
  }

  useKeys((e) => {
    if (done) return;
    if (e.key === " " || (e.key === "Enter" && !flipped)) {
      e.preventDefault();
      return setFlipped((f) => !f);
    }
    if (e.key === "1" || e.key === "ArrowLeft") return mark(false);
    if (e.key === "2" || e.key === "ArrowRight") return mark(true);
  });

  const label = `${round > 1 ? `Cards I missed · round ${round}` : practice ? "Practice" : "Review"}${done ? "" : ` · card ${pos + 1} of ${queue.length}`}`;

  if (done) {
    const knew = queue.length - missed.length;
    const next = practice ? null : nextReviewLabel(reviews, all);
    return (
      <FocusShell title={title} label={label} progress={1} onExit={onExit}>
        <div className="pop-in py-6 text-center">
          <div className={`mx-auto w-fit ${missed.length ? "" : "floaty"}`}><Mascot size={84} mood={missed.length ? "happy" : "wow"} /></div>
          {missed.length > 0 ? (
            <>
              <p className="mt-3 font-display text-3xl font-bold">You knew {knew} of {queue.length}</p>
              <p className="text-muted">{missed.length} card{missed.length === 1 ? "" : "s"} to go over again. Do just those now while they&apos;re fresh.</p>
            </>
          ) : (
            <>
              <p className="mt-3 font-display text-3xl font-bold">{round > 1 ? "Got them all!" : practice ? "Deck done!" : "All caught up!"}</p>
              <p className="text-muted">{round > 1 ? "Every card you missed is now a card you know." : `You knew all ${queue.length} card${queue.length === 1 ? "" : "s"}.`}</p>
            </>
          )}
          {next && <p className="mt-1 text-sm font-semibold text-accent-ink">Next review {next}</p>}
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            {missed.length > 0 && (
              <button onClick={() => startRound(shuffle(missed), round + 1, practice)} className="btn btn-primary" autoFocus>
                <Icon name="target" size={17} /> Only cards I missed ({missed.length})
              </button>
            )}
            <button onClick={() => startRound(shuffle(all), 1, true)} className={`btn ${missed.length ? "btn-ghost bg-surface" : "btn-primary"}`}>
              <Icon name="shuffle" size={17} /> Study again
            </button>
            <button onClick={onExit} className="btn btn-ghost bg-surface">Done</button>
          </div>
          {missed.length === 0 || <p className="mt-3 text-xs text-muted">Study again goes through all {all.length} cards in a new order.</p>}
        </div>
      </FocusShell>
    );
  }

  const c = queue[pos];
  const r = c.id ? reviews.get(c.id) : undefined;
  return (
    <FocusShell
      title={title}
      label={label}
      progress={pos / queue.length}
      onExit={onExit}
      hint={<><Key>Space</Key> flip · <Key>1</Key> didn&apos;t know · <Key>2</Key> knew it · <Key>Esc</Key> leave</>}
    >
      <div className="mb-3 flex items-center justify-between text-sm font-bold text-muted">
        <span>{queue.length - pos} left{missed.length ? ` · ${missed.length} to review` : ""}</span>
        {!r ? (
          <span className="rounded-full bg-mint px-2.5 py-0.5 text-xs text-ink">New</span>
        ) : r.lapses >= 2 ? (
          <span className="rounded-full bg-peach px-2.5 py-0.5 text-xs text-ink">Tricky one</span>
        ) : (
          <span className="rounded-full bg-soft px-2.5 py-0.5 text-xs text-ink">Level {r.box}</span>
        )}
      </div>

      <button key={`${round}-${pos}`} onClick={() => setFlipped((f) => !f)} className="pop-in relative block h-72 w-full [perspective:1200px] sm:h-80" aria-label="Flip card">
        <div className="relative size-full transition-transform duration-500 [transform-style:preserve-3d]" style={{ transform: flipped ? "rotateY(180deg)" : undefined }}>
          <div className="card absolute inset-0 grid place-items-center overflow-y-auto p-8 [backface-visibility:hidden]">
            <p className="whitespace-pre-wrap font-display text-2xl font-bold sm:text-3xl">{c.front}</p>
            <span className="absolute bottom-3 text-xs font-bold text-muted">Tap to flip</span>
          </div>
          <div className="card absolute inset-0 grid place-items-center overflow-y-auto bg-soft p-8 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="whitespace-pre-wrap text-lg font-semibold sm:text-xl">{c.back}</p>
          </div>
        </div>
      </button>

      <div className={`mt-5 grid grid-cols-2 gap-3 transition ${flipped ? "" : "pointer-events-none opacity-40"}`}>
        <button onClick={() => mark(false)} className="btn btn-ghost bg-surface"><Icon name="close" size={17} /> Didn&apos;t know</button>
        <button onClick={() => mark(true)} className="btn btn-primary"><Icon name="check" size={18} /> Knew it</button>
      </div>
    </FocusShell>
  );
}

/* ---------- quick quiz made from the deck ---------- */
function QuickQuiz({ title, cards, onExit }: { title: string; cards: Card[]; onExit: () => void }) {
  const [seed, setSeed] = useState(0);
  const qs = useMemo(
    () =>
      shuffle(cards).map((c) => ({
        prompt: c.front,
        answer: c.back,
        choices: shuffle([c.back, ...shuffle([...new Set(cards.filter((o) => o.back !== c.back).map((o) => o.back))]).slice(0, 3)]),
      })),
    [cards, seed], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const done = i >= qs.length;
  const q = qs[i];

  function pick(ch: string) {
    if (picked !== null || done) return;
    setPicked(ch);
    if (ch === q.answer) setScore((s) => s + 1);
  }
  function next() {
    if (picked === null) return;
    setPicked(null);
    setI(i + 1);
  }
  useKeys((e) => {
    if (done) return;
    const n = Number(e.key);
    if (n >= 1 && n <= q.choices.length) return pick(q.choices[n - 1]);
    if (e.key === "Enter" || e.key === "ArrowRight") {
      e.preventDefault();
      next();
    }
  });

  if (done)
    return (
      <FocusShell title={title} label="Quiz me" progress={1} onExit={onExit}>
        <div className="pop-in py-6 text-center">
          <div className="mx-auto w-fit"><Mascot size={80} mood={score / qs.length >= 0.7 ? "wow" : "happy"} /></div>
          <p className="mt-3 font-display text-5xl font-bold">{score} / {qs.length}</p>
          <p className="text-muted">{score === qs.length ? "Perfect score!" : score / qs.length >= 0.7 ? "Nice work!" : "Keep practicing, you got this."}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-2">
            <button onClick={() => { setSeed((s) => s + 1); setI(0); setScore(0); }} className="btn btn-primary"><Icon name="shuffle" size={17} /> Take again</button>
            <button onClick={onExit} className="btn btn-ghost bg-surface">Done</button>
          </div>
        </div>
      </FocusShell>
    );
  return (
    <FocusShell
      title={title}
      label={`Quiz me · question ${i + 1} of ${qs.length} · score ${score}`}
      progress={(i + (picked !== null ? 1 : 0)) / qs.length}
      onExit={onExit}
      hint={<><Key>1</Key>-<Key>{q.choices.length}</Key> answer · <Key>Enter</Key> next · <Key>Esc</Key> leave</>}
    >
      <div key={i} className="pop-in">
        <p className="whitespace-pre-wrap font-display text-2xl font-bold sm:text-3xl">{q.prompt}</p>
        <div className="mt-6 space-y-2.5">
          {q.choices.map((ch, k) => (
            <Choice key={k} n={k + 1} text={ch} disabled={picked !== null} onClick={() => pick(ch)} state={picked === null ? "idle" : ch === q.answer ? "right" : ch === picked ? "wrong" : "dim"} />
          ))}
        </div>
        {picked !== null && (
          <button onClick={next} className="btn btn-primary mt-5 w-full">
            {i + 1 === qs.length ? "See my score" : "Next question"} <Icon name="arrowRight" size={18} />
          </button>
        )}
      </div>
    </FocusShell>
  );
}

/* ---------- page ---------- */
export default function FlashcardsPage() {
  const { session } = useMe();
  const members = useMembers();
  const [decks, setDecks] = useState<Deck[] | null>(null);
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<Partial<Deck> | null>(null);
  const [open, setOpen] = useState<{ deck: Deck; mode: "study" | "quiz" | "practice"; cards: Card[]; due: Card[]; reviews: Map<number, Review> } | null>(null);
  const [dueMap, setDueMap] = useState<Map<number, number>>(new Map());
  const subs = useSubjects();
  const [scope, setScope] = useScope();
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const { roomId, room } = useRooms();
  const load = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase.from("decks").select("id, owner_id, room_id, title, subject, created_at, cards(count)").or(roomScope(roomId, "owner_id", session.user.id)).order("created_at", { ascending: false });
    setDecks((data as Deck[]) ?? []);
    const { data: due } = await supabase.rpc("my_deck_due");
    setDueMap(new Map(((due ?? []) as { deck_id: number; due: number }[]).map((r) => [r.deck_id, Number(r.due)])));
  }, [roomId, session.user.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const shown = (decks ?? []).filter((d) => {
    if (scope === "mine" && subs.hasMine && d.subject && !subs.isMine(d.subject) && d.owner_id !== session.user.id) return false;
    const t = q.trim().toLowerCase();
    return !t || d.title.toLowerCase().includes(t) || (d.subject ?? "").toLowerCase().includes(t);
  });

  // arriving from "Make flashcards" on a note
  useEffect(() => {
    const d = takeDraft<AiCards>("flashcards");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (d) setEditing({ title: d.draft.title, subject: d.subject, draft: d.draft.cards });
  }, []);

  async function start(deck: Deck, mode: "study" | "quiz" | "practice") {
    const cards = await loadCards(deck.id);
    const reviews = await loadReviews(cards.map((c) => c.id!));
    const due = pickDue(cards, reviews);
    setOpen({ deck, mode, cards, due, reviews });
  }
  const openById = useCallback((id: number) => {
    const d = decks?.find((x) => x.id === id);
    if (d && (d.cards[0]?.count ?? 0) > 0) start(d, "study");
  }, [decks]);  
  useOpenParam(decks !== null, openById);

  async function remove(id: number) {
    await supabase.from("decks").delete().eq("id", id);
    setConfirmDel(null);
    load();
  }

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Flashcards"
        subtitle={`Make decks, flip through them, or quiz yourself. Shared decks are for everyone in ${room?.name ?? "the room"}; private ones only you see.`}
        action={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setEditing({ paste: true })} className="btn btn-ghost"><Icon name="copy" size={18} /> Import a list</button>
            <button onClick={() => setEditing({})} className="btn btn-primary"><Icon name="cards" size={18} /> New deck</button>
          </div>
        }
      />

      {decks === null ? (
        <Loading />
      ) : decks.length === 0 ? (
        <Empty title="No decks yet" text="Make the first deck. You can paste a whole list of terms at once." action={<button onClick={() => setEditing({})} className="btn btn-primary">Make a deck</button>} />
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="sm:w-80"><SearchBox value={q} onChange={setQ} placeholder="Search decks" /></div>
            <ScopeToggle scope={scope} onChange={setScope} hasMine={subs.hasMine} />
          </div>
          {shown.length === 0 && <p className="mt-8 text-center text-muted">No decks here yet. Try Everything, or make one.</p>}
          <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((d) => {
              const a = members.get(d.owner_id);
              const n = d.cards[0]?.count ?? 0;
              const mine = d.owner_id === session.user.id;
              const due = dueMap.get(d.id) ?? n;
              return (
                <div key={d.id} className="card relative flex flex-col p-5">
                  <div className="absolute -top-1.5 left-5 right-5 h-3 rounded-t-xl border-[1.5px] border-b-0 border-line bg-softer" aria-hidden />
                  <div className="flex items-start justify-between gap-2">
                    <SubjectTag subject={d.subject} />
                    {d.room_id == null && <PrivateTag />}
                  </div>
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{d.title}</p>
                  <p className="text-sm text-muted">
                    {n} card{n === 1 ? "" : "s"}
                    {n > 0 && (due > 0 ? <span className="ml-2 rounded-full bg-peach px-2 py-0.5 text-xs font-bold text-ink">{due} to review</span> : <span className="ml-2 rounded-full bg-mint px-2 py-0.5 text-xs font-bold text-ink">All caught up</span>)}
                  </p>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <Avatar name={a?.display_name || "?"} url={a?.avatar_url} emoji={a?.avatar_emoji} accent={a?.accent} size={22} />
                    <span className="truncate font-semibold">{a?.display_name || "Friend"}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => start(d, "study")} disabled={!n} className="btn btn-primary flex-1 py-2 disabled:opacity-50"><Icon name="cards" size={16} /> {due > 0 ? "Review" : "Practice"}</button>
                    <button onClick={() => start(d, "quiz")} disabled={n < 4} title={n < 4 ? "Needs at least 4 cards" : ""} className="btn btn-ghost flex-1 py-2 disabled:opacity-50"><Icon name="quiz" size={16} /> Quiz me</button>
                  </div>
                  <div className="mt-3 flex items-center justify-end gap-3 text-xs font-bold text-muted">
                    {d.room_id == null ? (
                      <ShareWithRoom table="decks" id={d.id} onDone={load} className="mr-auto px-3 py-1.5 text-xs" />
                    ) : (
                      <ShareButton small className="mr-auto" card={{ kind: "deck", id: d.id, title: d.title, sub: [d.subject, `${n} card${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }} />
                    )}
                    {mine &&
                      (confirmDel === d.id ? (
                        <>
                          <span>Delete deck?</span>
                          <button onClick={() => remove(d.id)} className="text-red-500 underline">Delete</button>
                          <button onClick={() => setConfirmDel(null)} className="underline">Keep</button>
                        </>
                      ) : (
                        <>
                          <button onClick={() => setEditing(d)} className="underline">Edit</button>
                          <button onClick={() => setConfirmDel(d.id)} className="underline">Delete</button>
                        </>
                      ))}
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit deck" : "New deck"} wide>
        {editing && <DeckEditor deck={editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
      </Modal>
      {open &&
        (open.mode === "quiz" ? (
          <QuickQuiz title={open.deck.title} cards={open.cards} onExit={() => { setOpen(null); load(); }} />
        ) : (
          <Study title={open.deck.title} cards={open.cards} due={open.due} reviews={open.reviews} practice={open.mode === "practice"} onExit={() => { setOpen(null); load(); }} />
        ))}
    </div>
  );
}
