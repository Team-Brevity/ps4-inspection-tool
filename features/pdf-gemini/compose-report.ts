import {
  PDFArray,
  PDFDocument,
  PDFName,
  PDFRawStream,
  PDFString,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFPage,
} from "@cantoo/pdf-lib";
import {
  CHECK_COLORS,
  fieldCoverBox,
  httpUrl,
  imageCells,
  type ImageCell,
  type ImageLayout,
  type PagePercent,
  type TextStyle,
} from "./template-fields";

export type EditorRun = {
  text: string;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  href?: string;
};

export type EditorParagraph = {
  depth: number;
  marker: string | null;
  hangMarker: string | null;
  inlines: EditorRun[];
};

export type ReportImage = {
  bytes: Uint8Array;
  caption: string | null;
};

export type ReportField =
  | {
      kind: "text";
      pageIndex: number;
      box: PagePercent;
      value: string;
      style: TextStyle;
      line: "single" | "multi";
      cssHeight: number;
    }
  | {
      kind: "images";
      pageIndex: number;
      box: PagePercent;
      layout: ImageLayout;
      images: ReportImage[];
      cssHeight: number;
    }
  | {
      kind: "check";
      pageIndex: number;
      box: PagePercent;
      color: "green" | "red";
      on: boolean;
    };

type Mark = { bold: boolean; italic: boolean; underline: boolean; href: string | null };

const LINK = rgb(0x1d / 255, 0x4e / 255, 0xd8 / 255);

type Faces = {
  regular: PDFFont;
  bold: PDFFont;
  italic: PDFFont;
  boldItalic: PDFFont;
};

type PdfRect = { x: number; y: number; width: number; height: number };

const FAMILY: Record<string, Record<keyof Faces, StandardFonts>> = {
  Arial: {
    regular: StandardFonts.Helvetica,
    bold: StandardFonts.HelveticaBold,
    italic: StandardFonts.HelveticaOblique,
    boldItalic: StandardFonts.HelveticaBoldOblique,
  },
  "Times New Roman": {
    regular: StandardFonts.TimesRoman,
    bold: StandardFonts.TimesRomanBold,
    italic: StandardFonts.TimesRomanItalic,
    boldItalic: StandardFonts.TimesRomanBoldItalic,
  },
  "Courier New": {
    regular: StandardFonts.Courier,
    bold: StandardFonts.CourierBold,
    italic: StandardFonts.CourierOblique,
    boldItalic: StandardFonts.CourierBoldOblique,
  },
};

const BLOCK = new Set(["div", "p", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "blockquote", "tr"]);
const TEXT_PAD_X_PX = 4;
const TEXT_PAD_Y_PX = 2;
const LIST_INDENT_PX = 40;
const CAPTION_SIZE_PX = 11;
const CAPTION_LINE_PX = 16;
const STONE = rgb(0x1c / 255, 0x19 / 255, 0x17 / 255);

const NAMED: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00A0",
};

export function fitImage(
  image: { width: number; height: number },
  box: { width: number; height: number },
): { x: number; y: number; width: number; height: number } | null {
  if (!(image.width > 0) || !(image.height > 0) || !(box.width > 0) || !(box.height > 0)) {
    return null;
  }
  const scale = Math.min(box.width / image.width, box.height / image.height);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (box.width - width) / 2,
    y: (box.height - height) / 2,
    width,
    height,
  };
}

export function readEditorText(html: string, line: "single" | "multi"): EditorParagraph[] {
  const paragraphs: EditorParagraph[] = [];
  const frames: { tag: string; mark: Mark }[] = [
    { tag: "root", mark: { bold: false, italic: false, underline: false, href: null } },
  ];
  const lists: { kind: "ul" | "ol"; index: number }[] = [];
  let buf: EditorRun[] = [];
  let marker: string | null = null;
  let activeMarker: string | null = null;
  let listDepth = 0;
  let atLineStart = true;

  function current(): Mark {
    return frames[frames.length - 1].mark;
  }

  function breakLine() {
    paragraphs.push({
      depth: listDepth,
      marker,
      hangMarker: marker ? null : activeMarker,
      inlines: buf,
    });
    buf = [];
    marker = null;
    atLineStart = true;
  }

  function addText(raw: string) {
    const parts = decode(raw).replace(/\r\n?/g, "\n").split("\n");
    parts.forEach((part, index) => {
      if (index > 0) {
        breakLine();
      }
      if (part === "") {
        return;
      }
      atLineStart = false;
      const mark = current();
      const last = buf[buf.length - 1];
      if (last && sameMark(last, mark)) {
        last.text += part;
      } else {
        buf.push(runFrom(part, mark));
      }
    });
  }

  for (const token of tokenize(html)) {
    if (token.kind === "text") {
      addText(token.text);
      continue;
    }
    const name = token.name.toLowerCase();
    if (token.kind === "close") {
      closeTag(name);
      continue;
    }
    if (token.closed && name !== "br" && name !== "hr") {
      continue;
    }
    openTag(name, token.attrs);
  }
  if (!atLineStart) {
    breakLine();
  }

  if (line === "single") {
    const first = paragraphs.find((paragraph) => paragraph.inlines.some((inline) => inline.text.length > 0));
    if (!first) {
      return [];
    }
    return [{ ...first, depth: 0, marker: null, hangMarker: null }];
  }
  return paragraphs;

  function openTag(name: string, attrs: string) {
    if (name === "br" || name === "hr") {
      breakLine();
      return;
    }
    if (name === "ul" || name === "ol") {
      if (!atLineStart) {
        breakLine();
      }
      lists.push({ kind: name, index: 0 });
      return;
    }
    if (name === "li") {
      if (!atLineStart) {
        breakLine();
      }
      const list = lists[lists.length - 1];
      if (!list) {
        return;
      }
      list.index += 1;
      listDepth = lists.length;
      activeMarker = list.kind === "ol" ? `${list.index}. ` : "\u00B7 ";
      marker = activeMarker;
      return;
    }
    if (BLOCK.has(name)) {
      if (!atLineStart) {
        breakLine();
      }
      return;
    }
    if (name === "b" || name === "strong") {
      frames.push({ tag: "b", mark: { ...current(), bold: true } });
      return;
    }
    if (name === "i" || name === "em") {
      frames.push({ tag: "i", mark: { ...current(), italic: true } });
      return;
    }
    if (name === "u") {
      frames.push({ tag: "u", mark: { ...current(), underline: true } });
      return;
    }
    if (name === "a") {
      frames.push({ tag: "a", mark: { ...current(), href: linkHref(attrs) } });
      return;
    }
    if (name === "span" || name === "font") {
      frames.push({ tag: name, mark: styled(attrs, current()) });
    }
  }

  function closeTag(name: string) {
    if (name === "ul" || name === "ol") {
      if (!atLineStart) {
        breakLine();
      }
      lists.pop();
      if (listDepth > lists.length) {
        listDepth = 0;
        activeMarker = null;
        marker = null;
      }
      return;
    }
    if (name === "li") {
      if (!atLineStart || marker) {
        breakLine();
      }
      listDepth = 0;
      activeMarker = null;
      return;
    }
    if (BLOCK.has(name)) {
      if (!atLineStart) {
        breakLine();
      }
      return;
    }
    const tag = name === "strong" ? "b" : name === "em" ? "i" : name;
    if (frames.length > 1 && frames[frames.length - 1].tag === tag) {
      frames.pop();
    }
  }
}

export async function composeReport(
  sheets: readonly { bytes: Uint8Array }[],
  fields: readonly ReportField[],
): Promise<Uint8Array> {
  if (sheets.length === 0) {
    throw new Error("Could not download this PDF.");
  }
  const out = await PDFDocument.create();
  const pages: PDFPage[] = [];
  for (const sheet of sheets) {
    let src: PDFDocument;
    try {
      src = await PDFDocument.load(sheet.bytes.slice());
    } catch {
      throw new Error("Could not download this PDF.");
    }
    const copied = await out.copyPages(src, src.getPageIndices());
    for (const page of copied) {
      await stripTemplatePage(page);
      out.addPage(page);
      pages.push(page);
    }
  }
  const fonts = await loadFonts(out);
  for (const field of fields) {
    const page = pages[field.pageIndex];
    if (!page || field.kind === "check") {
      continue;
    }
    paintWhite(page, field.box);
  }
  for (const field of fields) {
    const page = pages[field.pageIndex];
    if (!page) {
      continue;
    }
    if (field.kind === "images") {
      await drawImages(out, page, field, fonts);
    } else if (field.kind === "text") {
      await drawTextField(page, field, fonts);
    } else if (field.on) {
      drawCheck(page, field);
    }
  }
  return out.save();
}

async function stripTemplatePage(page: PDFPage) {
  page.node.delete(PDFName.of("Annots"));
  const contents = page.node.Contents();
  if (!contents) {
    return;
  }
  const parts = contents instanceof PDFArray ? contents.asArray() : [contents];
  for (const part of parts) {
    const stream = part instanceof PDFRawStream ? part : page.doc.context.lookup(part);
    if (!(stream instanceof PDFRawStream)) {
      continue;
    }
    const bytes = await plainContents(stream);
    if (!bytes) {
      continue;
    }
    const text = latin1(bytes);
    if (!text.includes("re B*")) {
      continue;
    }
    stream.updateContents(latin1Bytes(text.replaceAll("re B*", "re f*")));
    stream.dict.delete(PDFName.of("Filter"));
    stream.dict.delete(PDFName.of("DecodeParms"));
  }
}

async function plainContents(stream: PDFRawStream): Promise<Uint8Array | null> {
  const filter = stream.dict.lookup(PDFName.of("Filter"));
  const raw = stream.getContents();
  if (!filter) {
    return raw;
  }
  if (filter !== PDFName.of("FlateDecode")) {
    return null;
  }
  const body = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(body).arrayBuffer());
}

function latin1(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 1) {
    text += String.fromCharCode(bytes[index]);
  }
  return text;
}

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 255;
  }
  return bytes;
}

async function loadFonts(doc: PDFDocument) {
  const embedded = new Map<StandardFonts, PDFFont>();
  async function face(name: StandardFonts) {
    const found = embedded.get(name);
    if (found) {
      return found;
    }
    const font = await doc.embedFont(name);
    embedded.set(name, font);
    return font;
  }
  const helvetica = await face(StandardFonts.Helvetica);
  return {
    helvetica,
    allowed: new Set(helvetica.getCharacterSet()),
    async facesFor(value: string, line: "single" | "multi", family: string): Promise<Faces> {
      const names = FAMILY[family] ?? FAMILY.Arial;
      const used = { bold: false, italic: false, boldItalic: false };
      for (const paragraph of readEditorText(value, line)) {
        for (const inline of paragraph.inlines) {
          if (inline.bold && inline.italic) {
            used.boldItalic = true;
          } else if (inline.bold) {
            used.bold = true;
          } else if (inline.italic) {
            used.italic = true;
          }
        }
      }
      return {
        regular: await face(names.regular),
        bold: await face(used.bold ? names.bold : names.regular),
        italic: await face(used.italic ? names.italic : names.regular),
        boldItalic: await face(used.boldItalic ? names.boldItalic : names.regular),
      };
    },
  };
}

function paintWhite(page: PDFPage, box: PagePercent) {
  const covered = pdfRect(fieldCoverBox(box, pageSize(page)), pageSize(page));
  page.drawRectangle({
    x: covered.x,
    y: covered.y,
    width: covered.width,
    height: covered.height,
    color: rgb(1, 1, 1),
    borderWidth: 0,
  });
}

function drawCheck(page: PDFPage, field: Extract<ReportField, { kind: "check" }>) {
  const rect = pdfRect(field.box, pageSize(page));
  page.drawRectangle({
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    color: fillColor(CHECK_COLORS[field.color]),
    borderWidth: 0,
  });
}

async function drawImages(
  doc: PDFDocument,
  page: PDFPage,
  field: Extract<ReportField, { kind: "images" }>,
  fonts: Awaited<ReturnType<typeof loadFonts>>,
) {
  const size = pageSize(page);
  const covered = pdfRect(fieldCoverBox(field.box, size), size);
  const raw = pdfRect(field.box, size);
  const cells = imageCells(field.images.length, { width: raw.width, height: raw.height }, field.layout);
  const scale = field.cssHeight > 0 ? size.height / field.cssHeight : 1;
  for (let index = 0; index < field.images.length; index += 1) {
    const image = field.images[index];
    const cell = cells[index];
    if (!cell) {
      continue;
    }
    const spot = cellRect(cell, covered);
    const captionHeight = image.caption ? Math.min(CAPTION_LINE_PX * scale, spot.height) : 0;
    try {
      const embedded = await embedPicture(doc, image.bytes);
      const full = { width: spot.width, height: Math.max(0, spot.height - captionHeight) };
      const narrow = field.images.length >= 4;
      const box = narrow ? { width: full.width * 0.75, height: full.height } : full;
      const fitted = fitImage({ width: embedded.width, height: embedded.height }, box);
      if (fitted) {
        const pad = narrow ? full.width * 0.125 : 0;
        const width = narrow ? fitted.width * 1.4 : fitted.width;
        const x = spot.x + pad + fitted.x - (width - fitted.width) / 2;
        page.drawImage(embedded, {
          x,
          y: spot.y + captionHeight + fitted.y,
          width,
          height: fitted.height,
        });
      }
    } catch {
      // One unreadable picture must not drop the rest of the download.
    }
    if (image.caption && captionHeight > 0) {
      drawCaption(page, image.caption, spot, captionHeight, scale, fonts);
    }
  }
}

function drawCaption(
  page: PDFPage,
  caption: string,
  spot: PdfRect,
  captionHeight: number,
  scale: number,
  fonts: Awaited<ReturnType<typeof loadFonts>>,
) {
  const size = CAPTION_SIZE_PX * scale;
  const safe = sanitize(caption, fonts.allowed);
  if (!safe || !(size > 0)) {
    return;
  }
  const width = fonts.helvetica.widthOfTextAtSize(safe, size);
  const ascent = fonts.helvetica.heightAtSize(size, { descender: false });
  const full = fonts.helvetica.heightAtSize(size);
  const extra = Math.max(0, captionHeight - full);
  page.drawText(safe, {
    x: spot.x + Math.max(0, (spot.width - width) / 2),
    y: spot.y + captionHeight - extra / 2 - ascent,
    size,
    font: fonts.helvetica,
    color: STONE,
  });
}

async function drawTextField(
  page: PDFPage,
  field: Extract<ReportField, { kind: "text" }>,
  fonts: Awaited<ReturnType<typeof loadFonts>>,
) {
  const sizePt = pageSize(page);
  const rect = pdfRect(fieldCoverBox(field.box, sizePt), sizePt);
  const scale = field.cssHeight > 0 ? sizePt.height / field.cssHeight : 1;
  const faces = await fonts.facesFor(field.value, field.line, field.style.fontFamily);
  const size = field.style.fontSize * scale;
  if (!(size > 0) || !(rect.width > 0) || !(rect.height > 0)) {
    return;
  }
  const padX = TEXT_PAD_X_PX * scale;
  const padY = field.line === "multi" ? TEXT_PAD_Y_PX * scale : 0;
  const innerLeft = rect.x + padX;
  const innerWidth = rect.width - padX * 2;
  const innerTop = rect.y + rect.height - padY;
  const innerBottom = rect.y + padY;
  if (!(innerWidth > 0) || !(innerTop > innerBottom)) {
    return;
  }
  const color = fillColor(field.style.color);
  const ascent = faces.regular.heightAtSize(size, { descender: false });
  const full = faces.regular.heightAtSize(size);
  const lineBox = size * (field.line === "single" ? 1 : 1.35);
  const baselineFromTop = Math.max(0, lineBox - full) / 2 + ascent;
  const widthOf = (text: string, mark: { bold: boolean; italic: boolean }) => {
    const safe = sanitize(text, fonts.allowed);
    if (!safe) {
      return 0;
    }
    return pick(faces, mark).widthOfTextAtSize(safe, size);
  };
  let top = innerTop;
  let drew = false;
  for (const paragraph of readEditorText(field.value, field.line)) {
    const indent = paragraph.depth * LIST_INDENT_PX * scale;
    const hang = paragraph.hangMarker ? widthOf(paragraph.hangMarker, { bold: false, italic: false }) : 0;
    const markerText = paragraph.marker ? sanitize(paragraph.marker, fonts.allowed) : "";
    const markerWidth = markerText ? widthOf(markerText, { bold: false, italic: false }) : 0;
    const textMax = Math.max(0.1, innerWidth - indent - hang - markerWidth);
    const visuals =
      field.line === "single"
        ? [clipRuns(paragraph.inlines, textMax, widthOf)]
        : wrapRuns(paragraph.inlines, textMax, widthOf);
    for (const visual of visuals) {
      if (drew && top - lineBox < innerBottom) {
        return;
      }
      const contentWidth = Math.max(0, innerWidth - indent);
      const used =
        hang +
        markerWidth +
        visual.reduce((sum, run) => sum + widthOf(run.text, run), 0);
      let cursor =
        field.style.align === "center"
          ? innerLeft + indent + (contentWidth - used) / 2
          : field.style.align === "right"
            ? innerLeft + indent + contentWidth - used
            : innerLeft + indent + hang;
      const baseline = top - baselineFromTop;
      if (markerText) {
        page.drawText(markerText, {
          x: cursor,
          y: baseline,
          size,
          font: faces.regular,
          color,
        });
        cursor += markerWidth;
      }
      for (const run of visual) {
        const safe = sanitize(run.text, fonts.allowed);
        if (!safe) {
          continue;
        }
        const font = pick(faces, run);
        const ink = run.href ? LINK : color;
        page.drawText(safe, { x: cursor, y: baseline, size, font, color: ink });
        const width = font.widthOfTextAtSize(safe, size);
        if (run.underline || run.href) {
          const y = baseline - size * 0.12;
          page.drawLine({
            start: { x: cursor, y },
            end: { x: cursor + width, y },
            thickness: Math.max(0.4, size * 0.06),
            color: ink,
          });
        }
        if (run.href) {
          const boxHeight = font.heightAtSize(size);
          const descent = boxHeight - font.heightAtSize(size, { descender: false });
          attachLink(page, run.href, cursor, baseline - descent, width, boxHeight);
        }
        cursor += width;
      }
      top -= lineBox;
      drew = true;
    }
  }
}

function pick(faces: Faces, mark: { bold: boolean; italic: boolean }): PDFFont {
  if (mark.bold && mark.italic) {
    return faces.boldItalic;
  }
  if (mark.bold) {
    return faces.bold;
  }
  if (mark.italic) {
    return faces.italic;
  }
  return faces.regular;
}

function wrapRuns(
  inlines: readonly EditorRun[],
  maxWidth: number,
  widthOf: (text: string, mark: EditorRun) => number,
): EditorRun[][] {
  if (inlines.every((inline) => inline.text === "")) {
    return [[]];
  }
  const lines: EditorRun[][] = [];
  let line: EditorRun[] = [];
  let used = 0;
  for (const inline of inlines) {
    for (const char of inline.text) {
      const width = widthOf(char, inline);
      if (line.length > 0 && used + width > maxWidth) {
        lines.push(line);
        line = [];
        used = 0;
      }
      const last = line[line.length - 1];
      if (last && sameMark(last, inline)) {
        last.text += char;
      } else {
        line.push(runFrom(char, inline));
      }
      used += width;
    }
  }
  if (line.length > 0) {
    lines.push(line);
  }
  return lines.length > 0 ? lines : [[]];
}

function clipRuns(
  inlines: readonly EditorRun[],
  maxWidth: number,
  widthOf: (text: string, mark: EditorRun) => number,
): EditorRun[] {
  const line: EditorRun[] = [];
  let used = 0;
  let started = false;
  for (const inline of inlines) {
    let chunk = "";
    for (const char of inline.text) {
      const width = widthOf(char, inline);
      if (started && used + width > maxWidth) {
        if (chunk) {
          line.push({ ...inline, text: chunk });
        }
        return line;
      }
      chunk += char;
      used += width;
      started = true;
    }
    if (chunk) {
      line.push({ ...inline, text: chunk });
    }
  }
  return line;
}

async function embedPicture(doc: PDFDocument, bytes: Uint8Array) {
  if (isPng(bytes)) {
    return doc.embedPng(bytes);
  }
  if (isJpeg(bytes)) {
    return doc.embedJpg(bytes);
  }
  try {
    return await doc.embedPng(bytes);
  } catch {
    return doc.embedJpg(bytes);
  }
}

function isPng(bytes: Uint8Array): boolean {
  return bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8;
}

function pageSize(page: PDFPage) {
  return { width: page.getWidth(), height: page.getHeight() };
}

function pdfRect(box: PagePercent, page: { width: number; height: number }): PdfRect {
  const width = (box.width / 100) * page.width;
  const height = (box.height / 100) * page.height;
  return {
    x: (box.left / 100) * page.width,
    y: page.height - (box.top / 100) * page.height - height,
    width,
    height,
  };
}

function cellRect(cell: ImageCell, covered: PdfRect): PdfRect {
  const width = cell.width * covered.width;
  const height = cell.height * covered.height;
  return {
    x: covered.x + cell.x * covered.width,
    y: covered.y + covered.height - cell.y * covered.height - height,
    width,
    height,
  };
}

function fillColor(hex: string) {
  const match = /^#([0-9a-fA-F]{6})$/.exec(hex.trim());
  if (!match) {
    return STONE;
  }
  const value = Number.parseInt(match[1], 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

function sanitize(text: string, allowed: Set<number>): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0);
    if (code === undefined) {
      continue;
    }
    if (allowed.has(code)) {
      out += char;
    } else if (allowed.has(63)) {
      out += "?";
    }
  }
  return out;
}

function sameMark(
  left: EditorRun,
  right: { bold: boolean; italic: boolean; underline: boolean; href?: string | null },
): boolean {
  return (
    left.bold === right.bold &&
    left.italic === right.italic &&
    left.underline === right.underline &&
    (left.href ?? null) === (right.href ?? null)
  );
}

function runFrom(
  text: string,
  mark: { bold: boolean; italic: boolean; underline: boolean; href?: string | null },
): EditorRun {
  const run: EditorRun = {
    text,
    bold: mark.bold,
    italic: mark.italic,
    underline: mark.underline,
  };
  if (mark.href) {
    run.href = mark.href;
  }
  return run;
}

function linkHref(attrs: string): string | null {
  const quoted = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const raw = quoted?.[1] ?? quoted?.[2];
  if (!raw) {
    return null;
  }
  return httpUrl(decode(raw));
}

function attachLink(
  page: PDFPage,
  href: string,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const context = page.doc.context;
  const annot = context.obj({
    Type: "Annot",
    Subtype: "Link",
    Rect: [x, y, x + width, y + height],
    Border: [0, 0, 0],
    A: {
      Type: "Action",
      S: "URI",
      URI: PDFString.of(href),
    },
  });
  page.node.addAnnot(context.register(annot));
}

function styled(attrs: string, prev: Mark): Mark {
  const quoted = /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
  const style = quoted?.[1] ?? quoted?.[2] ?? "";
  const next = { ...prev };
  if (!style) {
    return next;
  }
  if (/font-weight\s*:\s*(bold|[6-9]00)\b/i.test(style)) {
    next.bold = true;
  } else if (/font-weight\s*:\s*(normal|[1-5]00)\b/i.test(style)) {
    next.bold = false;
  }
  if (/font-style\s*:\s*italic\b/i.test(style)) {
    next.italic = true;
  } else if (/font-style\s*:\s*normal\b/i.test(style)) {
    next.italic = false;
  }
  if (/text-decoration(?:-line)?\s*:[^;]*underline/i.test(style)) {
    next.underline = true;
  } else if (/text-decoration(?:-line)?\s*:[^;]*none/i.test(style)) {
    next.underline = false;
  }
  return next;
}

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|[A-Za-z]+);/g, (full, body: string) => {
    if (body.startsWith("#x") || body.startsWith("#X")) {
      return point(Number.parseInt(body.slice(2), 16), full);
    }
    if (body.startsWith("#")) {
      return point(Number.parseInt(body.slice(1), 10), full);
    }
    return NAMED[body] ?? full;
  });
}

function point(code: number, fallback: string): string {
  if (!Number.isInteger(code) || code < 0 || code > 0x10ffff) {
    return fallback;
  }
  return String.fromCodePoint(code);
}

type Token =
  | { kind: "text"; text: string }
  | { kind: "open"; name: string; attrs: string; closed: boolean }
  | { kind: "close"; name: string };

function tokenize(html: string): Token[] {
  const tokens: Token[] = [];
  const re =
    /<!--[\s\S]*?-->|<\/([A-Za-z][\w:-]*)\s*>|<([A-Za-z][\w:-]*)((?:\s[^<>]*?)?)\s*(\/?)>|([^<]+)/g;
  for (const match of html.matchAll(re)) {
    if (match[1]) {
      tokens.push({ kind: "close", name: match[1] });
    } else if (match[2]) {
      const name = match[2];
      tokens.push({
        kind: "open",
        name,
        attrs: match[3] ?? "",
        closed: match[4] === "/" || name.toLowerCase() === "br" || name.toLowerCase() === "hr",
      });
    } else if (match[5]) {
      tokens.push({ kind: "text", text: match[5] });
    }
  }
  return tokens;
}
