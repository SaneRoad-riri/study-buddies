// Sends a push notification to the people in a room when someone posts in that room's group chat.
// Called by the sender's browser right after a message is saved. Respects each person's quiet hours.
// A reply counts as a mention of the person being replied to.
// Deploy: verify_jwt false (the function checks the caller's token itself).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
let keysReady = false;

const KIND: Record<string, string> = { note: "notes", deck: "a flashcard deck", quiz: "a quiz", event: "an event" };
const STICKER: Record<string, string> = { study: "Let's study!", done: "Done with my task!", break: "Break time", help: "Help po", exam: "Exam tomorrow", goodluck: "Good luck!", sleep: "Sleeping na", thanks: "Thank you!" };

function mentions(body: string, name: string | null) {
  const b = body.toLowerCase();
  if (/@(everyone|all)\b/.test(b)) return true;
  const first = (name ?? "").trim().split(/\s+/)[0]?.toLowerCase();
  return !!first && b.includes("@" + first);
}

function manilaHour() {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Manila", hour: "numeric", hourCycle: "h23" }).format(new Date()));
}
function inQuiet(qs: number | null, qe: number | null, h: number) {
  if (qs == null || qe == null || qs === qe) return false;
  return qs < qe ? h >= qs && h < qe : h >= qs || h < qe;
}

type Person = { id: string; display_name: string | null; notify: string; quiet_start: number | null; quiet_end: number | null };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await admin.auth.getUser(token);
    if (!u?.user) return json({ error: "not signed in" }, 401);
    const { message_id } = await req.json();

    const { data: msg } = await admin.from("messages").select("id, user_id, room_id, body, created_at, reply_to, card, sticker").eq("id", message_id).single();
    if (!msg || msg.user_id !== u.user.id) return json({ error: "not your message" }, 403);
    if (Date.now() - new Date(msg.created_at).getTime() > 2 * 60_000) return json({ sent: 0, reason: "too old" });

    let repliedTo: string | null = null;
    if (msg.reply_to) {
      const { data: parent } = await admin.from("messages").select("user_id").eq("id", msg.reply_to).maybeSingle();
      repliedTo = parent?.user_id ?? null;
    }

    if (!keysReady) {
      const { data: k } = await admin.rpc("vapid_keys").single();
      webpush.setVapidDetails("mailto:noreply@studybuddies.app", (k as any).public_key, (k as any).private_key);
      keysReady = true;
    }

    // only the people in this message's room
    const [{ data: room }, { data: rows }] = await Promise.all([
      admin.from("rooms").select("name").eq("id", msg.room_id).maybeSingle(),
      admin.from("room_members").select("profiles(id, display_name, notify, quiet_start, quiet_end)").eq("room_id", msg.room_id),
    ]);
    const people = ((rows ?? []) as unknown as { profiles: Person | null }[]).map((r) => r.profiles).filter((p): p is Person => !!p);
    if (!people.some((p) => p.id === msg.user_id)) return json({ error: "not in this room" }, 403);

    const hour = manilaHour();
    const sender = people.find((p) => p.id === msg.user_id);
    const targets = people.filter(
      (p) =>
        p.id !== msg.user_id &&
        !inQuiet(p.quiet_start, p.quiet_end, hour) &&
        (p.notify === "all" || (p.notify === "mentions" && (p.id === repliedTo || mentions(msg.body, p.display_name)))),
    );
    if (!targets.length) return json({ sent: 0 });

    const card = msg.card as { kind?: string; title?: string } | null;
    let text = msg.body.trim();
    if (msg.sticker) text = (text ? text + " " : "") + `[Sticker: ${STICKER[msg.sticker] ?? "Mochi"}]`;
    if (card?.title) text = (text ? text + " " : "") + `[Shared ${KIND[card.kind ?? ""] ?? "something"}: ${card.title}]`;
    if (msg.reply_to) text = "Replied: " + text;

    const who = sender?.display_name ? sender.display_name.split(" ")[0] : "Someone";
    const where = room?.name ?? "Study Buddies";
    const { data: subs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").in("user_id", targets.map((t) => t.id));
    const payload = JSON.stringify({
      title: `${who} in ${where}`,
      body: text.length > 140 ? text.slice(0, 137) + "..." : text,
      url: `/chat?room=${msg.room_id}`,
      tag: `chat-${msg.room_id}`,
    });
    let sent = 0;
    await Promise.all((subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 3600 });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from("push_subscriptions").delete().eq("id", s.id);
        else console.error("push failed", code, String(e));
      }
    }));
    return json({ sent });
  } catch (e) {
    console.error(e);
    return json({ error: String(e) }, 500);
  }
});
