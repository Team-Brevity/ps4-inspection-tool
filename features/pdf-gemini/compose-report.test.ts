import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { inflateSync } from "node:zlib";
import { PDFDocument } from "@cantoo/pdf-lib";
import { composeReport, fitImage, readEditorText, type ReportField } from "./compose-report";

const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

const textStyle = {
  fontFamily: "Arial",
  fontSize: 16,
  color: "#111111",
  align: "left" as const,
};

async function blank(width: number, height: number) {
  const doc = await PDFDocument.create();
  doc.addPage([width, height]);
  return doc.save();
}

function decoded(bytes: Uint8Array): string {
  const raw = Buffer.from(bytes);
  const parts: Buffer[] = [];
  const re = /stream\r?\n([\s\S]*?)endstream/g;
  for (const match of raw.toString("latin1").matchAll(re)) {
    const data = Buffer.from(match[1].replace(/\r?\n$/, ""), "latin1");
    try {
      parts.push(inflateSync(data));
    } catch {
      parts.push(data);
    }
  }
  return Buffer.concat(parts)
    .toString("latin1")
    .replace(/<([0-9A-Fa-f]+)>/g, (_, hex: string) => {
      let out = "";
      for (let index = 0; index < hex.length; index += 2) {
        out += String.fromCharCode(Number.parseInt(hex.slice(index, index + 2), 16));
      }
      return out;
    });
}

function textField(value: string, pageIndex = 0, line: "single" | "multi" = "single"): ReportField {
  return {
    kind: "text",
    pageIndex,
    box: { left: 10, top: 10, width: 80, height: 40 },
    value,
    style: textStyle,
    line,
    cssHeight: 200,
  };
}

describe("readEditorText", () => {
  it("keeps plain text, marks, entities, and blocks", () => {
    assert.deepEqual(readEditorText("Hello &amp; co", "single"), [
      {
        depth: 0,
        marker: null,
        hangMarker: null,
        inlines: [{ text: "Hello & co", bold: false, italic: false, underline: false }],
      },
    ]);
    assert.deepEqual(readEditorText("<b><i>Z</i></b>", "multi"), [
      {
        depth: 0,
        marker: null,
        hangMarker: null,
        inlines: [{ text: "Z", bold: true, italic: true, underline: false }],
      },
    ]);
    assert.deepEqual(readEditorText('<span style="font-weight: bold">Hi</span>', "multi")[0].inlines, [
      { text: "Hi", bold: true, italic: false, underline: false },
    ]);
    assert.deepEqual(
      readEditorText("<div>One</div><div>Two</div>", "multi").map((paragraph) => paragraph.inlines[0].text),
      ["One", "Two"],
    );
    assert.deepEqual(
      readEditorText("One<div>Two</div>", "multi").map((paragraph) => paragraph.inlines[0].text),
      ["One", "Two"],
    );
    assert.equal(readEditorText("A<br>B", "single")[0].inlines[0].text, "A");
    assert.equal(readEditorText("Hello&nbsp;there", "single")[0].inlines[0].text, "Hello\u00A0there");
  });

  it("keeps an http link and drops any other scheme", () => {
    assert.deepEqual(readEditorText('<a href="https://example.com/beam">Beam</a>', "multi")[0].inlines, [
      {
        text: "Beam",
        bold: false,
        italic: false,
        underline: false,
        href: "https://example.com/beam",
      },
    ]);
    assert.equal(
      readEditorText('<a href="example.com">X</a>', "multi")[0].inlines[0].href,
      "https://example.com/",
    );
    assert.equal(readEditorText('<a href="javascript:alert(1)">X</a>', "multi")[0].inlines[0].href, undefined);
  });

  it("numbers lists and hangs the next line", () => {
    const bullets = readEditorText("<ul><li>A<br>B</li></ul>", "multi");
    assert.equal(bullets[0].marker, "\u00B7 ");
    assert.equal(bullets[0].depth, 1);
    assert.equal(bullets[0].inlines[0].text, "A");
    assert.equal(bullets[1].marker, null);
    assert.equal(bullets[1].hangMarker, "\u00B7 ");
    assert.equal(bullets[1].inlines[0].text, "B");

    const numbers = readEditorText("<ol><li>A</li><li>B</li></ol>", "multi");
    assert.deepEqual(
      numbers.map((paragraph) => paragraph.marker),
      ["1. ", "2. "],
    );
  });
});

describe("fitImage", () => {
  it("fits the long edge and centers the short edge", () => {
    assert.deepEqual(fitImage({ width: 200, height: 100 }, { width: 100, height: 100 }), {
      x: 0,
      y: 25,
      width: 100,
      height: 50,
    });
    assert.deepEqual(fitImage({ width: 100, height: 200 }, { width: 100, height: 100 }), {
      x: 25,
      y: 0,
      width: 50,
      height: 100,
    });
    assert.equal(fitImage({ width: 0, height: 10 }, { width: 10, height: 10 }), null);
  });
});

describe("composeReport", () => {
  it("draws editor text, pictures, and checks without changing the source bytes", async () => {
    const source = await blank(200, 200);
    const before = source.slice();
    const bytes = await composeReport(
      [{ bytes: source }],
      [
        textField("<b>Hello</b>"),
        {
          kind: "images",
          pageIndex: 0,
          box: { left: 10, top: 50, width: 40, height: 40 },
          layout: "grid",
          cssHeight: 200,
          images: [{ bytes: PNG, caption: "Fig. 1" }],
        },
        {
          kind: "check",
          pageIndex: 0,
          box: { left: 80, top: 80, width: 10, height: 10 },
          color: "green",
          on: true,
        },
      ],
    );
    const text = decoded(bytes);
    const file = Buffer.from(bytes).toString("latin1");
    const green = [0x15 / 255, 0x80 / 255, 0x3d / 255].map(String).join(" ");

    assert.deepEqual(Array.from(source), Array.from(before));
    assert.match(text, /Hello/);
    assert.match(file, /Helvetica-Bold/);
    assert.match(text, /Fig\. 1/);
    assert.match(file, /\/Subtype\s*\/Image/);
    assert.ok(text.includes(green));
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 1);
  });

  it("keeps every sheet and text that wraps inside a narrow field", async () => {
    const bytes = await composeReport(
      [{ bytes: await blank(200, 100) }, { bytes: await blank(180, 90) }],
      [
        {
          ...textField("AB", 0, "multi"),
          box: { left: 0, top: 0, width: 8, height: 80 },
          style: { ...textStyle, fontSize: 20 },
          cssHeight: 100,
        },
        textField("Second", 1),
      ],
    );
    const doc = await PDFDocument.load(bytes);
    const text = decoded(bytes);

    assert.equal(doc.getPageCount(), 2);
    assert.match(text, /Second/);
    assert.match(text, /A Tj/);
    assert.match(text, /B Tj/);
    assert.doesNotMatch(text, /AB Tj/);
  });

  it("stamps text onto the monitoring template", async () => {
    const template = new Uint8Array(
      readFileSync("public/templates/Construction Monitoring Record - form - V2.0.pdf"),
    );
    const before = template.slice();
    const bytes = await composeReport([{ bytes: template }], [textField("Site note")]);
    const doc = await PDFDocument.load(bytes);

    assert.deepEqual(Array.from(template.subarray(0, 16)), Array.from(before.subarray(0, 16)));
    assert.equal(template.byteLength, before.byteLength);
    assert.ok(doc.getPageCount() >= 1);
    assert.match(decoded(bytes), /Site note/);
  });

  it("drops form-field borders from each cloned template page", async () => {
    const files = [
      "public/templates/Construction Monitoring Record - form - V2.0.pdf",
      "public/templates/Construction Monitoring Record - form_2 - V2.0.pdf",
    ];
    for (const file of files) {
      const bytes = await composeReport([{ bytes: new Uint8Array(readFileSync(file)) }], []);
      const doc = await PDFDocument.load(bytes);
      assert.doesNotMatch(decoded(bytes), /re B\*/);
      for (const page of doc.getPages()) {
        assert.equal(page.node.Annots(), undefined);
      }
    }
  });

  it("stamps a URI annotation on linked textarea text", async () => {
    const bytes = await composeReport(
      [{ bytes: await blank(400, 200) }],
      [textField('<a href="https://example.com/beam">Beam</a>', 0, "multi")],
    );
    const text = decoded(bytes);

    assert.match(text, /Beam/);
    assert.match(text, /example\.com\/beam/);
    assert.match(text, /\/Subtype\s*\/Link/);
  });

  it("rejects an empty sheet list and skips a bad picture", async () => {
    await assert.rejects(() => composeReport([], []), /PDF/);
    const bytes = await composeReport(
      [{ bytes: await blank(100, 100) }],
      [
        {
          kind: "images",
          pageIndex: 0,
          box: { left: 0, top: 0, width: 50, height: 50 },
          layout: "grid",
          cssHeight: 100,
          images: [{ bytes: Uint8Array.from([1, 2, 3]), caption: null }],
        },
      ],
    );
    const doc = await PDFDocument.load(bytes);
    assert.equal(doc.getPageCount(), 1);
  });
});
