import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PDF_BYTE_LIMIT, pdfUploadError } from "./pdf-upload";

const pdfBytes = new TextEncoder().encode("%PDF-1.4\n");

describe("pdfUploadError", () => {
  it("rejects a missing file", () => {
    assert.equal(pdfUploadError(null, null), "Choose a PDF file.");
  });

  it("rejects an empty file", () => {
    assert.equal(
      pdfUploadError(
        { name: "empty.pdf", type: "application/pdf", size: 0 },
        new Uint8Array(),
      ),
      "PDF must be between 1 byte and 50 MB.",
    );
  });

  it("rejects a file over 50 MB", () => {
    assert.equal(
      pdfUploadError(
        {
          name: "big.pdf",
          type: "application/pdf",
          size: PDF_BYTE_LIMIT + 1,
        },
        pdfBytes,
      ),
      "PDF must be between 1 byte and 50 MB.",
    );
  });

  it("rejects bytes that do not start with %PDF-", () => {
    const bytes = new TextEncoder().encode("hello");
    assert.equal(
      pdfUploadError(
        { name: "notes.pdf", type: "application/pdf", size: bytes.length },
        bytes,
      ),
      "Choose a PDF file.",
    );
  });

  it("accepts a small %PDF- body", () => {
    assert.equal(
      pdfUploadError(
        {
          name: "doc.pdf",
          type: "application/pdf",
          size: pdfBytes.length,
        },
        pdfBytes,
      ),
      null,
    );
  });
});
