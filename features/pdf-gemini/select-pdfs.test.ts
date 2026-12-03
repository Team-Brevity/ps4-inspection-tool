import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addPdfFiles, removePdfFile } from "./select-pdfs";

type Named = { name: string };

const isPdf = (file: Named) => file.name.toLowerCase().endsWith(".pdf");

const a: Named = { name: "a.pdf" };
const b: Named = { name: "b.pdf" };
const c: Named = { name: "c.pdf" };
const d: Named = { name: "d.pdf" };

describe("addPdfFiles", () => {
  it("accepts 1, 2, and 3 PDFs and keeps add order", () => {
    const one = addPdfFiles([], [a], isPdf);
    const two = addPdfFiles(one.files, [b], isPdf);
    const three = addPdfFiles(two.files, [c], isPdf);

    assert.equal(one.error, null);
    assert.equal(two.error, null);
    assert.equal(three.error, null);
    assert.deepEqual(
      three.files.map((file) => file.name),
      ["a.pdf", "b.pdf", "c.pdf"],
    );

    const batch = addPdfFiles([], [a, b, c], isPdf);
    assert.equal(batch.error, null);
    assert.deepEqual(
      batch.files.map((file) => file.name),
      ["a.pdf", "b.pdf", "c.pdf"],
    );
  });

  it("rejects a 4th file and leaves the first three in place", () => {
    const full = addPdfFiles([], [a, b, c], isPdf);
    const extra = addPdfFiles(full.files, [d], isPdf);

    assert.equal(extra.error, "limit");
    assert.deepEqual(
      extra.files.map((file) => file.name),
      ["a.pdf", "b.pdf", "c.pdf"],
    );

    const batch = addPdfFiles([], [a, b, c, d], isPdf);
    assert.equal(batch.error, "limit");
    assert.deepEqual(
      batch.files.map((file) => file.name),
      ["a.pdf", "b.pdf", "c.pdf"],
    );
  });

  it("rejects a non-PDF and leaves the list unchanged", () => {
    const current = addPdfFiles([], [a, b], isPdf).files;
    const next = addPdfFiles(current, [{ name: "notes.txt" }], isPdf);

    assert.equal(next.error, "type");
    assert.deepEqual(next.files, current);
  });
});

describe("removePdfFile", () => {
  it("removes the middle file and closes the gap", () => {
    assert.deepEqual(
      removePdfFile([a, b, c], 1).map((file) => file.name),
      ["a.pdf", "c.pdf"],
    );
  });
});
