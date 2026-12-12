"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { Empty, Field, Loading, Modal, PageHeader, SearchBox, SubjectTag } from "@/components/ui";
import { useMembers } from "@/lib/data";
import { supabase } from "@/lib/supabase";

type Deck = { id: number; owner_id: string; title: string; subject: string | null; created_at: string; cards: { count: number }[] };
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
function DeckEditor({ deck, subjects, onDone, onClose }: { deck: Partial<Deck>; subjects: string[]; onDone: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(deck.title ?? "");
  const [subject, setSubject] = useState(deck.subject ?? "");
  const [cards, setCards] = useState<Card[]>([{ front: "", back: "" }, { front: "", back: "" }]);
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
    if (id) {
      const r = await supabase.from("decks").update({ title: title.trim(), subject: subject.trim() || null }).eq("id", id);
      if (r.error) return (setBusy(false), setError(r.error.message));
      await supabase.from("cards").delete().eq("deck_id", id);
    } else {
      const r = await supabase.from("decks").insert({ title: title.trim(), subject: subject.trim() || null }).select("id").single();
      if (r.error) return (setBusy(false), setError(r.error.message));
      id = r.data.id;
    }
    const r2 = await supabase.from("cards").insert(good.map((c, i) => ({ deck_id: id, front: c.front.trim(), back: c.back.trim(), position: i })));
    if (r2.error) return (setBusy(false), setError(r2.error.message));
    onDone();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Deck name"><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} className="input" placeholder="Bio: cell parts" autoFocus /></Field>
        <Field label="Subject">
          <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={60} list="deck-subjects" className="input" placeholder="Biology" />
          <datalist id="deck-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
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
      </div>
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
function Study({ cards: all }: { cards: Card[] }) {
  const [order, setOrder] = useState(all);
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [known, setKnown] = useState<Card[]>([]);
  const [learning, setLearning] = useState<Card[]>([]);
  const done = i >= order.length;

  function mark(ok: boolean) {
    const c = order[i];
    (ok ? setKnown : setLearning)((l) => [...l, c]);
    setFlipped(false);
    setI(i + 1);
  }
  function restart(cards: Card[]) {
    setOrder(cards);
    setI(0);
    setKnown([]);
    setLearning([]);
    setFlipped(false);
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (done) return;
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

  if (done)
    return (
      <div className="py-6 text-center">
        <div className="mx-auto w-fit"><Mascot size={80} mood="wow" /></div>
        <p className="mt-3 font-display text-2xl font-bold">Deck done!</p>
        <p className="text-muted">You knew {known.length} of {order.length}.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {learning.length > 0 && <button onClick={() => restart(shuffle(learning))} className="btn btn-primary">Practice the {learning.length} I missed</button>}
          <button onClick={() => restart(shuffle(all))} className="btn btn-ghost"><Icon name="reset" size={17} /> Start over</button>
        </div>
      </div>
    );

  const c = order[i];
  return (
    <div>
      <div className="mb-3 flex items-center justify-between text-sm font-bold text-muted">
        <span>{i + 1} / {order.length}</span>
        <button onClick={() => restart(shuffle(all))} className="inline-flex items-center gap-1 hover:text-ink"><Icon name="reset" size={15} /> Shuffle</button>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-softer"><div className="h-full bg-accent transition-all" style={{ width: `${(i / order.length) * 100}%` }} /></div>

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
  const [open, setOpen] = useState<{ deck: Deck; mode: "study" | "quiz"; cards: Card[] } | null>(null);
  const [confirmDel, setConfirmDel] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.from("decks").select("id, owner_id, title, subject, created_at, cards(count)").order("created_at", { ascending: false });
    setDecks((data as Deck[]) ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const subjects = useMemo(() => [...new Set((decks ?? []).map((d) => d.subject).filter(Boolean) as string[])].sort(), [decks]);
  const shown = (decks ?? []).filter((d) => {
    const t = q.trim().toLowerCase();
    return !t || d.title.toLowerCase().includes(t) || (d.subject ?? "").toLowerCase().includes(t);
  });

  async function start(deck: Deck, mode: "study" | "quiz") {
    const cards = await loadCards(deck.id);
    setOpen({ deck, mode, cards });
  }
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
          <div className="mt-6 sm:w-80"><SearchBox value={q} onChange={setQ} placeholder="Search decks" /></div>
          <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((d) => {
              const a = members.get(d.owner_id);
              const n = d.cards[0]?.count ?? 0;
              const mine = d.owner_id === session.user.id;
              return (
                <div key={d.id} className="card relative flex flex-col p-5">
                  <div className="absolute -top-1.5 left-5 right-5 h-3 rounded-t-xl border-[1.5px] border-b-0 border-line bg-softer" aria-hidden />
                  <SubjectTag subject={d.subject} />
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{d.title}</p>
                  <p className="text-sm text-muted">{n} card{n === 1 ? "" : "s"}</p>
                  <div className="mt-3 flex items-center gap-2 text-xs text-muted">
                    <Avatar name={a?.display_name || "?"} url={a?.avatar_url} emoji={a?.avatar_emoji} accent={a?.accent} size={22} />
                    <span className="truncate font-semibold">{a?.display_name || "Friend"}</span>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button onClick={() => start(d, "study")} disabled={!n} className="btn btn-primary flex-1 py-2 disabled:opacity-50"><Icon name="cards" size={16} /> Study</button>
                    <button onClick={() => start(d, "quiz")} disabled={n < 4} title={n < 4 ? "Needs at least 4 cards" : ""} className="btn btn-ghost flex-1 py-2 disabled:opacity-50"><Icon name="quiz" size={16} /> Quiz me</button>
                  </div>
                  {mine && (
                    <div className="mt-3 flex justify-end gap-3 text-xs font-bold text-muted">
                      {confirmDel === d.id ? (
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
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </section>
        </>
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit deck" : "New deck"} wide>
        {editing && <DeckEditor deck={editing} subjects={subjects} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
      </Modal>
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `${open.deck.title}${open.mode === "quiz" ? " · Quiz" : ""}` : ""}>
        {open && (open.mode === "study" ? <Study cards={open.cards} /> : <QuickQuiz cards={open.cards} />)}
      </Modal>
    </div>
  );
}
