import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDFDocument } from "@cantoo/pdf-lib";
import { removePdfPage } from "./remove-pdf-page";

async function formPdf() {
  const doc = await PDFDocument.create();
  const first = doc.addPage([200, 100]);
  const second = doc.addPage([300, 100]);
  const third = doc.addPage([400, 100]);
  const form = doc.getForm();
  form.createTextField("drop").addToPage(first, { x: 10, y: 10, width: 80, height: 20 });
  form.createTextField("keep").addToPage(third, { x: 12, y: 12, width: 80, height: 20 });
  return doc.save();
}

describe("removePdfPage", () => {
  it("removes the chosen page and keeps a field on a later page", async () => {
    const next = await removePdfPage(await formPdf(), 0);
    const doc = await PDFDocument.load(next.bytes);
    assert.equal(next.pageCount, 2);
    assert.equal(doc.getPageCount(), 2);
    assert.equal(doc.getPage(0).getWidth(), 300);
    assert.equal(doc.getPage(1).getWidth(), 400);
    assert.deepEqual(
      doc.getForm().getFields().map((field) => field.getName()),
      ["keep"],
    );
  });

  it("removes a middle page", async () => {
    const next = await removePdfPage(await formPdf(), 1);
    const doc = await PDFDocument.load(next.bytes);
    assert.deepEqual(
      doc.getPages().map((page) => page.getWidth()),
      [200, 400],
    );
  });

  it("rejects the only page and an index past the end", async () => {
    const doc = await PDFDocument.create();
    doc.addPage([200, 100]);
    const bytes = await doc.save();
    await assert.rejects(removePdfPage(bytes, 0), /no other page/);
    await assert.rejects(removePdfPage(await formPdf(), 3), /not in this PDF/);
  });
});
