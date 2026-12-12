"use client";

import { supabase } from "./supabase";

// Public half of the web-push key pair (safe to ship). The private half lives in the database.
const VAPID_PUBLIC = "BGSvil3MoWZDBiGcUTr3cTdPSm84PxgF8DXzSx2VGAaeHveDigLyP7_Rspn-io2u4kVB439BnbCWT7-euX4LqM8";

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const isStandalone = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

function keyBytes(b64: string) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function registerSW() {
  if (!("serviceWorker" in navigator)) return null;
  return navigator.serviceWorker.register("/sw.js");
}

export async function pushState(): Promise<PushState> {
  if (typeof window === "undefined") return "unsupported";
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const withTimeout = <T,>(p: Promise<T>, ms: number, msg: string) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error(msg)), ms))]);

export async function enablePush(): Promise<PushState> {
  return withTimeout(enablePushInner(), 20000, "Turning on notifications took too long. If you use Brave, open brave://settings/privacy and turn on \"Use Google services for push messaging\", then try again.");
}

async function enablePushInner(): Promise<PushState> {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return perm === "denied" ? "denied" : "off";
  const reg = (await registerSW())!;
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC) });
    } catch (e) {
      const brave = !!(navigator as unknown as { brave?: unknown }).brave;
      if (brave)
        throw new Error('Brave blocks notifications by default. Open brave://settings/privacy, turn on "Use Google services for push messaging", restart Brave and try again.');
      throw new Error("Your browser couldn't set up notifications (" + (e instanceof Error ? e.message : "unknown error") + "). Try again, or use Chrome, Edge, Firefox or Safari.");
    }
  }
  const j = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  await supabase.from("push_subscriptions").delete().eq("endpoint", j.endpoint);
  const { error } = await supabase.from("push_subscriptions").insert({ endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth });
  if (error) throw new Error(error.message);
  return "on";
}

export async function disablePush(): Promise<PushState> {
  const reg = await navigator.serviceWorker.getRegistration("/sw.js");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  }
  return "off";
}

/** Tells the server to ping the squad about a new chat message. Fire and forget. */
export function notifyChat(messageId: number) {
  supabase.functions.invoke("notify-chat", { body: { message_id: messageId } }).catch(() => {});
}
