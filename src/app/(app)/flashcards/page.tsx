"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ShareButton, useOpenParam } from "@/components/Share";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { AiBox, SubjectPicker, Empty, Field, Loading, Modal, PageHeader, ScopeToggle, SearchBox, SubjectTag } from "@/components/ui";
import { type AiCards, aiGenerate, takeDraft } from "@/lib/ai";
import { useMembers } from "@/lib/data";
import { ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

type Deck = { id: number; owner_id: string; title: string; subject: string | null; created_at: string; cards: { count: number }[]; draft?: { front: string; back: string }[] };
type Card = { id?: number; front: string; back: string };

const shuffle = <T,>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};

async function loadCards(deckId: number) {
  const { data } = await supabase.from("cards").select("id, front, back").eq("deck_id", deckId).order("position");
  return (data as Card[]) ?? [];
}

/* ---------- editor ---------- */
function DeckEditor({ deck, onDone, onClose }: { deck: Partial<Deck>; onDone: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(deck.title ?? "");
  const [subject, setSubject] = useState(deck.subject ?? "");
  const [cards, setCards] = useState<Card[]>(deck.draft?.length ? deck.draft : [{ front: "", back: "" }, { front: "", back: "" }]);
  const [ai, setAi] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (deck.id) loadCards(deck.id).then((c) => c.length && setCards(c));
  }, [deck.id]);

  const set = (i: number, k: "front" | "back", v: string) => setCards((cs) => cs.map((c, j) => (j === i ? { ...c, [k]: v } : c)));

  function importPaste() {
    const rows = (paste ?? "")
      .split("\n")
      .map((l) => l.split(/\t| - | – | : /))
      .filter((p) => p.length >= 2 && p[0].trim() && p.slice(1).join(" - ").trim())
      .map((p) => ({ front: p[0].trim(), back: p.slice(1).join(" - ").trim() }));
    if (!rows.length) return setError("Couldn't find any cards. Put one per line like: term - definition");
    setCards((cs) => [...cs.filter((c) => c.front.trim() || c.back.trim()), ...rows]);
    setPaste(null);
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
      const r = await supabase.from("decks").update({ title: title.trim(), subject: subj }).eq("id", id);
      if (r.error) return (setBusy(false), setError(r.error.message));
      const keep = good.filter((c) => c.id).map((c) => c.id!);
      const del = supabase.from("cards").delete().eq("deck_id", id);
      await (keep.length ? del.not("id", "in", `(${keep.join(",")})`) : del);
    } else {
      const r = await supabase.from("decks").insert({ title: title.trim(), subject: subj }).select("id").single();
      if (r.error) return (setBusy(false), setError(r.error.message));
      id = r.data.id;
    }
    const rows = good.map((c, i) => ({ ...(c.id ? { id: c.id } : {}), deck_id: id, front: c.front.trim(), back: c.back.trim(), position: i }));
    const olds = rows.filter((r) => "id" in r);
    const news = rows.filter((r) => !("id" in r));
    const r1 = olds.length ? await supabase.from("cards").upsert(olds) : { error: null };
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
        <button type="button" onClick={() => setPaste(paste === null ? "" : null)} className="btn btn-ghost py-2"><Icon name="copy" size={16} /> Paste a list</button>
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
      {paste !== null && (
        <div className="rounded-2xl bg-softer p-4">
          <p className="text-sm font-semibold">One card per line: <code>term - definition</code> (tabs from a spreadsheet work too).</p>
          <textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} className="input mt-2" placeholder={"Mitochondria - powerhouse of the cell\nRibosome - makes proteins"} />
          <button type="button" onClick={importPaste} className="btn btn-primary mt-2 py-2">Add these cards</button>
        </div>
      )}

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

function Study({ cards: all, due, reviews: initial, practice: startPractice }: { cards: Card[]; due: Card[]; reviews: Map<number, Review>; practice: boolean }) {
  const { session } = useMe();
  const [reviews, setReviews] = useState(() => new Map(initial));
  const [practice, setPractice] = useState(startPractice || due.length === 0);
  const [queue, setQueue] = useState<Card[]>(() => (startPractice || due.length === 0 ? shuffle(all) : due));
  const [total, setTotal] = useState(queue.length);
  const [flipped, setFlipped] = useState(false);
  const [knewFirst, setKnewFirst] = useState(0);
  const [missed, setMissed] = useState<Set<number>>(() => new Set());
  const done = queue.length === 0;

  function save(c: Card, ok: boolean) {
    if (practice || !c.id) return;
    const r = reviews.get(c.id);
    const wasMissed = missed.has(c.id);
    const box = ok ? (wasMissed ? 1 : Math.min((r?.box ?? 0) + 1, 5)) : 0;
    const due_at = new Date(Date.now() + GAPS[box] * 86400000).toISOString();
    const row = { user_id: session.user.id, card_id: c.id, box, due_at, lapses: (r?.lapses ?? 0) + (ok ? 0 : 1), reviewed_at: new Date().toISOString() };
    setReviews((m) => new Map(m).set(c.id!, row));
    supabase.from("card_reviews").upsert(row, { onConflict: "user_id,card_id" }).then(({ error }) => error && console.warn(error.message));
  }

  function mark(ok: boolean) {
    const [c, ...rest] = queue;
    save(c, ok);
    if (ok) {
      if (!missed.has(c.id ?? -1)) setKnewFirst((n) => n + 1);
      setQueue(rest);
    } else {
      // missed cards come back a few cards later until you get them
      if (c.id) setMissed((m) => new Set(m).add(c.id!));
      const at = Math.min(3, rest.length);
      setQueue([...rest.slice(0, at), c, ...rest.slice(at)]);
    }
    setFlipped(false);
  }
  function restart(cards: Card[], asPractice: boolean) {
    setMissed(new Set());
    setPractice(asPractice);
    setQueue(cards);
    setTotal(cards.length);
    setKnewFirst(0);
    setFlipped(false);
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (done || (e.target as HTMLElement)?.closest?.("input, textarea")) return;
      if (e.key === " ") {
        e.preventDefault();
        setFlipped((f) => !f);
      }
      if (e.key === "ArrowRight" && flipped) mark(true);
      if (e.key === "ArrowLeft" && flipped) mark(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });

  if (done) {
    const next = practice ? null : nextReviewLabel(reviews, all);
    return (
      <div className="py-6 text-center">
        <div className="mx-auto w-fit"><Mascot size={80} mood="wow" /></div>
        <p className="mt-3 font-display text-2xl font-bold">{practice ? "Deck done!" : "All caught up!"}</p>
        <p className="text-muted">
          You got {knewFirst} of {total} on the first try.
          {missed.size > 0 && !practice && " The ones you missed will come back sooner."}
        </p>
        {next && <p className="mt-1 text-sm font-semibold text-accent-ink">Next review {next}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button onClick={() => restart(shuffle(all), true)} className="btn btn-ghost"><Icon name="reset" size={17} /> Practice all {all.length} cards</button>
        </div>
      </div>
    );
  }

  const c = queue[0];
  const r = c.id ? reviews.get(c.id) : undefined;
  const progress = total ? (total - new Set(queue.map((x) => x.id)).size) / total : 0;
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm font-bold text-muted">
        <span>{queue.length} left{practice ? " · practice" : ""}</span>
        <span className="inline-flex items-center gap-1.5">
          {!r ? (
            <span className="rounded-full bg-mint px-2 py-0.5 text-xs">New</span>
          ) : r.lapses >= 2 ? (
            <span className="rounded-full bg-peach px-2 py-0.5 text-xs">Tricky one</span>
          ) : (
            <span className="rounded-full bg-softer px-2 py-0.5 text-xs">Level {r.box}</span>
          )}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-softer"><div className="h-full bg-accent transition-all" style={{ width: `${progress * 100}%` }} /></div>

      <button onClick={() => setFlipped((f) => !f)} className="relative mt-5 block h-64 w-full [perspective:1200px]" aria-label="Flip card">
        <div className="relative size-full transition-transform duration-500 [transform-style:preserve-3d]" style={{ transform: flipped ? "rotateY(180deg)" : undefined }}>
          <div className="card absolute inset-0 grid place-items-center overflow-y-auto p-6 [backface-visibility:hidden]">
            <p className="whitespace-pre-wrap font-display text-2xl font-bold">{c.front}</p>
            <span className="absolute bottom-3 text-xs font-bold text-muted">Tap to flip</span>
          </div>
          <div className="card absolute inset-0 grid place-items-center overflow-y-auto bg-soft p-6 [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <p className="whitespace-pre-wrap text-lg font-semibold">{c.back}</p>
          </div>
        </div>
      </button>

      <div className={`mt-5 grid grid-cols-2 gap-3 transition ${flipped ? "" : "pointer-events-none opacity-40"}`}>
        <button onClick={() => mark(false)} className="btn btn-ghost">Still learning</button>
        <button onClick={() => mark(true)} className="btn btn-primary"><Icon name="check" size={18} /> I knew it</button>
      </div>
      <p className="mt-3 hidden text-center text-xs text-muted sm:block">Space to flip, arrow keys to answer</p>
    </div>
  );
}

/* ---------- quick quiz made from the deck ---------- */
function QuickQuiz({ cards }: { cards: Card[] }) {
  const qs = useMemo(
    () =>
      shuffle(cards).map((c) => ({
        prompt: c.front,
        answer: c.back,
        choices: shuffle([c.back, ...shuffle([...new Set(cards.filter((o) => o.back !== c.back).map((o) => o.back))]).slice(0, 3)]),
      })),
    [cards],
  );
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);
  const [score, setScore] = useState(0);

  if (i >= qs.length)
    return (
      <div className="py-6 text-center">
        <div className="mx-auto w-fit"><Mascot size={80} mood={score / qs.length >= 0.7 ? "wow" : "happy"} /></div>
        <p className="mt-3 font-display text-3xl font-bold">{score} / {qs.length}</p>
        <p className="text-muted">{score === qs.length ? "Perfect score!" : score / qs.length >= 0.7 ? "Nice work!" : "Keep practicing, you got this."}</p>
      </div>
    );
  const q = qs[i];
  return (
    <div>
      <p className="text-sm font-bold text-muted">Question {i + 1} of {qs.length} · Score {score}</p>
      <p className="mt-3 whitespace-pre-wrap font-display text-xl font-bold">{q.prompt}</p>
      <div className="mt-5 space-y-2">
        {q.choices.map((ch, k) => {
          const state =
            picked === null
              ? "border-line bg-surface hover:border-accent"
              : ch === q.answer
                ? "border-[#3fb68b] bg-mint"
                : ch === picked
                  ? "border-red-400 bg-peach"
                  : "border-line bg-surface opacity-60";
          return (
            <button
              key={k}
              disabled={picked !== null}
              onClick={() => {
                setPicked(ch);
                if (ch === q.answer) setScore((s) => s + 1);
              }}
              className={`flex w-full items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3 text-left font-semibold transition ${state}`}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-softer text-sm font-bold text-accent-ink">{"ABCD"[k]}</span>
              <span className="whitespace-pre-wrap">{ch}</span>
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <button onClick={() => { setPicked(null); setI(i + 1); }} className="btn btn-primary mt-5 w-full">
          {i + 1 === qs.length ? "See my score" : "Next question"} <Icon name="arrowRight" size={18} />
        </button>
      )}
    </div>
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

  const load = useCallback(async () => {
    const { data } = await supabase.from("decks").select("id, owner_id, title, subject, created_at, cards(count)").order("created_at", { ascending: false });
    setDecks((data as Deck[]) ?? []);
    const { data: due } = await supabase.rpc("my_deck_due");
    setDueMap(new Map(((due ?? []) as { deck_id: number; due: number }[]).map((r) => [r.deck_id, Number(r.due)])));
  }, []);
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
        subtitle="Make decks, flip through them, or quiz yourself. Everyone can study every deck."
        action={<button onClick={() => setEditing({})} className="btn btn-primary"><Icon name="cards" size={18} /> New deck</button>}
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
                  <SubjectTag subject={d.subject} />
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
                    <ShareButton small up className="mr-auto" card={{ kind: "deck", id: d.id, title: d.title, sub: [d.subject, `${n} card${n === 1 ? "" : "s"}`].filter(Boolean).join(" · ") }} />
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
      <Modal open={!!open} onClose={() => { setOpen(null); load(); }} title={open ? `${open.deck.title}${open.mode === "quiz" ? " · Quiz" : ""}` : ""}>
        {open && (open.mode === "quiz" ? <QuickQuiz cards={open.cards} /> : <Study cards={open.cards} due={open.due} reviews={open.reviews} practice={open.mode === "practice"} />)}
      </Modal>
    </div>
  );
}
