"use client";

import { supabase } from "./supabase";

// Notes keep files as share links (Google Drive, OneDrive, Dropbox) instead of uploads, to save storage.
// Share links block browser downloads, so the "fetch-pdf" edge function fetches the PDF for us. Nothing is stored.

export type LinkService = "Google Drive" | "Google Docs" | "Google Slides" | "OneDrive" | "Dropbox" | "Link";

export function parseLink(raw: string): URL | null {
  try {
    const u = new URL(raw.trim());
    return u.protocol === "https:" && u.hostname.includes(".") ? u : null;
  } catch {
    return null;
  }
}

export function linkService(raw: string | null | undefined): LinkService {
  const u = raw ? parseLink(raw) : null;
  if (!u) return "Link";
  const h = u.hostname.toLowerCase();
  if (h === "docs.google.com") return u.pathname.includes("/presentation/") ? "Google Slides" : u.pathname.includes("/document/") ? "Google Docs" : "Google Drive";
  if (/(^|\.)google\.com$/.test(h)) return "Google Drive";
  if (h === "1drv.ms" || /onedrive\.(live\.)?com$/.test(h) || /sharepoint\.com$/.test(h)) return "OneDrive";
  if (/dropbox(usercontent)?\.com$/.test(h)) return "Dropbox";
  return "Link";
}

/** A short label to show for a link when we don't know the file's name. */
export function linkLabel(raw: string) {
  const s = linkService(raw);
  if (s !== "Link") return `${s} file`;
  const u = parseLink(raw);
  const last = u ? decodeURIComponent(u.pathname.split("/").pop() || "") : "";
  return last || u?.hostname || "Linked file";
}

const cache = new Map<string, Promise<{ blob: Blob; name: string }>>();

/** Downloads the PDF behind a share link (through the edge function). Throws an Error with a friendly message. */
export function fetchLinkedPdf(url: string): Promise<{ blob: Blob; name: string }> {
  const key = url.trim();
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const { data, error, response } = await supabase.functions.invoke("fetch-pdf", { body: { url: key } });
      if (error) {
        let msg = "Couldn't reach the link reader. Check your connection and try again.";
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === "function") {
          try {
            const j = await ctx.json();
            if (j?.error) msg = j.error;
          } catch {}
        }
        throw new Error(msg);
      }
      if (!(data instanceof Blob)) throw new Error("That link didn't give us a PDF.");
      let name = "";
      try {
        name = decodeURIComponent(response?.headers.get("x-file-name") ?? "");
      } catch {}
      return { blob: data, name };
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}

/** Text of the PDF behind a share link, ready for the AI. */
export async function linkedPdfText(url: string) {
  const { blob, name } = await fetchLinkedPdf(url);
  const { extractText } = await import("./pdf");
  return { ...(await extractText(blob, name || "file.pdf")), name };
}
