import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDocument } from "@cantoo/pdf-lib";
import { mergePdfs } from "./merge-pdfs";

async function pdfWithWidths(widths: number[]) {
  const doc = await PDFDocument.create();
  for (const width of widths) {
    doc.addPage([width, 100]);
  }
  return doc.save();
}

describe("mergePdfs", () => {
  it("returns one PDF with the same page count", async () => {
    const merged = await mergePdfs([await pdfWithWidths([200, 220])]);
    const doc = await PDFDocument.load(merged);

    assert.equal(doc.getPageCount(), 2);
    assert.equal(doc.getPage(0).getWidth(), 200);
    assert.equal(doc.getPage(1).getWidth(), 220);
  });

  it("concatenates two PDFs in input order", async () => {
    const merged = await mergePdfs([
      await pdfWithWidths([200]),
      await pdfWithWidths([300, 400]),
    ]);
    const doc = await PDFDocument.load(merged);

    assert.equal(doc.getPageCount(), 3);
    assert.equal(doc.getPage(0).getWidth(), 200);
    assert.equal(doc.getPage(1).getWidth(), 300);
    assert.equal(doc.getPage(2).getWidth(), 400);
  });

  it("concatenates every PDF in the list", async () => {
    const parts = await Promise.all(
      [100, 200, 300, 400, 500].map((width) => pdfWithWidths([width])),
    );
    const merged = await mergePdfs(parts);
    const doc = await PDFDocument.load(merged);

    assert.equal(doc.getPageCount(), 5);
    assert.deepEqual(
      doc.getPages().map((page) => page.getWidth()),
      [100, 200, 300, 400, 500],
    );
  });

  it("throws when the list is empty", async () => {
    await assert.rejects(() => mergePdfs([]), /PDF/);
  });

  it("throws when the bytes are not a PDF", async () => {
    const bytes = new TextEncoder().encode("hello");
    await assert.rejects(() => mergePdfs([bytes]));
  });
});
