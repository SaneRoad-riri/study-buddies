"use client";

// Pulls the text out of a PDF (or .txt) right in the browser, so the AI can read it.
// Scanned pages are pictures with no text, so they come back empty.
export const AI_CHAR_LIMIT = 12000;

export async function extractText(file: Blob, name = ""): Promise<{ text: string; pages: number; usedPages: number }> {
  if (file.type.startsWith("text/") || /\.txt$/i.test(name)) {
    const text = (await file.text()).trim();
    return { text, pages: 1, usedPages: 1 };
  }
  if (!(file.type === "application/pdf" || /\.pdf$/i.test(name))) throw new Error("The AI can read PDF and .txt files. For Word or PowerPoint, save as PDF first.");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  let text = "";
  let used = 0;
  for (let i = 1; i <= doc.numPages && text.length < AI_CHAR_LIMIT; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    let line = "";
    for (const it of content.items as { str?: string; hasEOL?: boolean }[]) {
      line += it.str ?? "";
      if (it.hasEOL) line += "\n";
      else if (it.str) line += " ";
    }
    text += line.replace(/[ \t]+\n/g, "\n").replace(/ {2,}/g, " ") + "\n\n";
    used = i;
  }
  const pages = doc.numPages;
  await task.destroy();
  text = text.trim();
  if (text.replace(/\s/g, "").length < 40) throw new Error("This PDF has no readable text (it may be a scan or photos). Try a PDF with selectable text.");
  return { text, pages, usedPages: used };
}
