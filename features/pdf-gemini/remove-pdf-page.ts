import { PDFDocument, type PDFField, type PDFPage, type PDFRef } from "@cantoo/pdf-lib";

export async function removePdfPage(
  bytes: Uint8Array,
  pageIndex: number,
): Promise<{ bytes: Uint8Array; pageCount: number }> {
  const source = await PDFDocument.load(bytes.slice());
  const count = source.getPageCount();
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= count) {
    throw new Error("That page is not in this PDF.");
  }
  if (count < 2) {
    throw new Error("This PDF has no other page.");
  }
  const page = source.getPages()[pageIndex];
  if (!page) {
    throw new Error("That page is not in this PDF.");
  }
  dropFieldsOnlyOn(source, page);
  source.removePage(pageIndex);
  return { bytes: await source.save(), pageCount: source.getPageCount() };
}

function dropFieldsOnlyOn(doc: PDFDocument, page: PDFPage) {
  if (!doc.catalog.getAcroForm()) {
    return;
  }
  const kept = new Set(
    doc
      .getPages()
      .filter((item) => item.ref !== page.ref)
      .map((item) => item.ref),
  );
  const form = doc.getForm();
  for (const field of form.getFields()) {
    if (onlyOnPage(field, page.ref, kept)) {
      form.removeField(field);
    }
  }
}

function onlyOnPage(field: PDFField, doomed: PDFRef, kept: ReadonlySet<PDFRef>): boolean {
  const refs = field.acroField.getWidgets().map((widget) => widget.P());
  const onDoomed = refs.some((ref) => ref === doomed);
  const onKept = refs.some((ref) => ref !== undefined && kept.has(ref));
  return onDoomed && !onKept;
}
