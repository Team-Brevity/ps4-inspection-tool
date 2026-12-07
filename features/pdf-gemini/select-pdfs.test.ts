import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addPdfFiles,
  attachmentsChanged,
  PDF_FILE_LIMIT,
  removePdfFile,
} from "./select-pdfs";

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

  it("rejects a file past the limit and leaves the accepted files in place", () => {
    const accepted = Array.from({ length: PDF_FILE_LIMIT }, (_, index) => ({
      name: `file-${index}.pdf`,
    }));
    const full = addPdfFiles([], accepted, isPdf);
    const extra = addPdfFiles(full.files, [d], isPdf);

    assert.equal(PDF_FILE_LIMIT, 10);
    assert.equal(extra.error, "limit");
    assert.deepEqual(extra.files, full.files);

    const batch = addPdfFiles([], [...accepted, d], isPdf);
    assert.equal(batch.error, "limit");
    assert.equal(batch.files.length, PDF_FILE_LIMIT);
    assert.equal(batch.files.at(-1)?.name, `file-${PDF_FILE_LIMIT - 1}.pdf`);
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

describe("attachmentsChanged", () => {
  it("is false when the same file objects stay in the same order", () => {
    assert.equal(attachmentsChanged([a, b], [a, b]), false);
  });

  it("is true when a file is added or removed", () => {
    assert.equal(attachmentsChanged([a], [a, b]), true);
    assert.equal(attachmentsChanged([a, b], [a]), true);
  });

  it("is true when a file object is replaced", () => {
    const copy = { name: "a.pdf" };
    assert.equal(attachmentsChanged([a], [copy]), true);
  });

  it("is false when a rejected add copies the same file objects", () => {
    const current = Array.from({ length: PDF_FILE_LIMIT }, (_, index) => ({
      name: `kept-${index}.pdf`,
    }));
    const rejected = addPdfFiles(current, [d], isPdf);
    assert.equal(attachmentsChanged(current, rejected.files), false);
  });
});
