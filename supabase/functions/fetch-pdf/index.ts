// fetch-pdf: reads a PDF from a share link (Google Drive, Docs, Slides, OneDrive, Dropbox or a plain .pdf link)
// so the browser can pull its text for the AI. Nothing is stored. Share links block browser downloads (CORS)
// or return a web page, so this turns the link into its direct-download form and passes the bytes through.
// Limits: signed-in squad members only, https only, no private or IP-literal hosts, 15 MB, 5 redirects.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Expose-Headers": "x-file-name",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MAX_BYTES = 15 * 1024 * 1024;
const MAX_HOPS = 5;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

class Friendly extends Error {
  constructor(msg: string, public status = 400) {
    super(msg);
  }
}

type Service = "drive" | "onedrive" | "dropbox" | "web";

function serviceOf(u: URL): Service {
  const h = u.hostname.toLowerCase();
  if (/(^|\.)(drive|docs)\.google\.com$/.test(h) || h === "drive.usercontent.google.com") return "drive";
  if (h === "1drv.ms" || /(^|\.)onedrive\.live\.com$/.test(h) || /(^|\.)sharepoint\.com$/.test(h) || h === "onedrive.com") return "onedrive";
  if (/(^|\.)dropbox\.com$/.test(h) || /(^|\.)dropboxusercontent\.com$/.test(h)) return "dropbox";
  return "web";
}

function b64url(s: string) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-");
}

/** Direct-download URLs to try for a share link, best first. */
function candidates(u: URL): string[] {
  const svc = serviceOf(u);
  if (svc === "drive") {
    const rk = u.searchParams.get("resourcekey");
    const doc = u.pathname.match(/\/(document|presentation|spreadsheets)\/d\/([\w-]{10,})/);
    if (u.hostname.startsWith("docs.") && doc) {
      if (doc[1] === "document") return [`https://docs.google.com/document/d/${doc[2]}/export?format=pdf`];
      if (doc[1] === "presentation") return [`https://docs.google.com/presentation/d/${doc[2]}/export/pdf`];
      return [`https://docs.google.com/spreadsheets/d/${doc[2]}/export?format=pdf`];
    }
    const id = u.pathname.match(/\/file\/d\/([\w-]{10,})/)?.[1] ?? u.searchParams.get("id");
    if (!id || !/^[\w-]{10,}$/.test(id)) throw new Friendly("That Google Drive link doesn't point to a file. In Drive, use Share > Copy link on the PDF itself.");
    const extra = rk ? `&resourcekey=${encodeURIComponent(rk)}` : "";
    return [`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t${extra}`];
  }
  if (svc === "dropbox") {
    const d = new URL(u);
    d.searchParams.delete("raw");
    d.searchParams.set("dl", "1");
    return [d.toString()];
  }
  if (svc === "onedrive") {
    const d = new URL(u);
    d.searchParams.set("download", "1");
    // The shares API turns any OneDrive or SharePoint share link into the file itself.
    return [`https://api.onedrive.com/v1.0/shares/u!${b64url(u.toString())}/root/content`, d.toString()];
  }
  return [u.toString()];
}

function checkHost(u: URL) {
  if (u.protocol !== "https:") throw new Friendly("Use a link that starts with https://");
  const h = u.hostname.toLowerCase();
  if (!h.includes(".") || /^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[") || /(^|\.)(localhost|local|internal|lan|home|arpa)$/.test(h) || /supabase\.(co|in|net)$/.test(h))
    throw new Friendly("That link can't be opened. Use a Google Drive, OneDrive or Dropbox share link, or a link to a .pdf file.");
}

function nameFrom(res: Response, url: URL) {
  const cd = res.headers.get("content-disposition") ?? "";
  const star = cd.match(/filename\*=(?:UTF-8'')?([^;]+)/i);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch { /* fall through */ }
  }
  const plain = cd.match(/filename="?([^";]+)"?/i);
  if (plain) return plain[1].trim();
  const last = decodeURIComponent(url.pathname.split("/").pop() ?? "");
  return /\.pdf$/i.test(last) ? last : "";
}

async function download(start: string, svc: Service): Promise<{ bytes: Uint8Array; name: string }> {
  let url = new URL(start);
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    checkHost(url);
    const res = await fetch(url, { redirect: "manual", headers: { "User-Agent": UA, Accept: "application/pdf,*/*" }, signal: AbortSignal.timeout(20000) });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      await res.body?.cancel();
      url = new URL(res.headers.get("location")!, url);
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) {
      await res.body?.cancel();
      throw new Friendly(notShared(svc), 403);
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw new Friendly(`The link answered with an error (${res.status}). Check that it still works.`, 502);
    }
    const len = Number(res.headers.get("content-length") ?? 0);
    if (len > MAX_BYTES) {
      await res.body?.cancel();
      throw new Friendly("That PDF is over 15 MB. The AI can't read files that big. Try splitting it.", 413);
    }
    const reader = res.body!.getReader();
    const parts: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) {
        await reader.cancel();
        throw new Friendly("That PDF is over 15 MB. The AI can't read files that big. Try splitting it.", 413);
      }
      parts.push(value);
    }
    const bytes = new Uint8Array(total);
    let o = 0;
    for (const p of parts) {
      bytes.set(p, o);
      o += p.length;
    }
    const head = new TextDecoder().decode(bytes.slice(0, 1024));
    if (!head.includes("%PDF-")) {
      if (/<html|<!doctype/i.test(head)) throw new Friendly(notShared(svc), 403);
      throw new Friendly("That link isn't a PDF. The AI can read PDF files only.", 415);
    }
    return { bytes, name: nameFrom(res, url) };
  }
  throw new Friendly("That link sends us around too many times. Try copying the share link again.", 502);
}

function notShared(svc: Service) {
  if (svc === "drive") return "Google Drive didn't let us in. In Drive, open Share and set General access to \"Anyone with the link\", then try again.";
  if (svc === "onedrive") return "OneDrive didn't let us in. Share the file with \"Anyone with the link can view\" and copy that link.";
  if (svc === "dropbox") return "Dropbox didn't let us in. Use Share > Copy link so anyone with the link can view it.";
  return "That page didn't give us a PDF. Use a direct link to the .pdf file, or a Drive, OneDrive or Dropbox share link.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") ?? "";
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: u } = await sb.auth.getUser(auth.replace(/^Bearer\s+/i, ""));
    if (!u?.user) return json({ error: "Please sign in again." }, 401);
    const { data: me } = await sb.from("profiles").select("member").eq("id", u.user.id).maybeSingle();
    if (!me?.member) return json({ error: "Only squad members can read linked PDFs." }, 403);

    const { url } = await req.json();
    let link: URL;
    try {
      link = new URL(String(url ?? "").trim());
    } catch {
      return json({ error: "That doesn't look like a link. Paste the full link that starts with https://" }, 400);
    }
    checkHost(link);
    const svc = serviceOf(link);
    let last: unknown = null;
    for (const c of candidates(link)) {
      try {
        const { bytes, name } = await download(c, svc);
        return new Response(bytes.buffer as ArrayBuffer, { headers: { ...cors, "Content-Type": "application/pdf", "Cache-Control": "private, max-age=600", "x-file-name": encodeURIComponent(name) } });
      } catch (e) {
        last = e;
      }
    }
    throw last;
  } catch (e) {
    if (e instanceof Friendly) return json({ error: e.message }, e.status);
    if (e instanceof DOMException && e.name === "TimeoutError") return json({ error: "The link took too long to answer. Try again." }, 504);
    console.error(e);
    return json({ error: "Couldn't read that link. Check it and try again." }, 500);
  }
});
