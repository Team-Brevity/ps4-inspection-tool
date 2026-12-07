"use client";

import { useRef, useState } from "react";
import { PDFDocument } from "@cantoo/pdf-lib";
import { AttachmentBox } from "@/features/video-audio-cleanup/ui/attachment-box";
import { mergePdfs } from "../merge-pdfs";
import { ExtractionParseError, parseExtraction } from "../parse-extraction";
import { shownError } from "../readable-error";
import {
  renderExtraction,
  type CapturedExtraction,
  type PdfSource,
} from "../render-extraction";
import {
  addPdfFiles,
  attachmentsChanged,
  isPdfFile,
  PDF_FILE_LIMIT,
  removePdfFile,
} from "../select-pdfs";
import { sourcePageRefs } from "../source-page-refs";

type Phase = "idle" | "sending" | "ready" | "error";

type PdfToGeminiProps = {
  videoReady: boolean;
  cached: CapturedExtraction | null;
  uploadError: string | null;
  onCaptured: (captured: CapturedExtraction) => void;
  onAttachmentsChanged: () => void;
  onBeginUpload: () => void;
  // REMOVE before publishing. APP_ENV=test skips Gemini and opens analysis.
  skipSend?: boolean;
};

const EMPTY_CAPTURE: CapturedExtraction = {
  sources: [],
  floorplans: [],
  drawings: [],
  details: [],
  notes: [],
};

export function PdfToGemini({
  videoReady,
  cached,
  uploadError,
  onCaptured,
  onAttachmentsChanged,
  onBeginUpload,
  skipSend = false,
}: PdfToGeminiProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  function resetRequest() {
    abortRef.current?.abort();
    requestRef.current += 1;
    setError(null);
    setPhase("idle");
  }

  function onFiles(incoming: File[]) {
    resetRequest();
    const next = addPdfFiles(files, incoming, isPdfFile);
    if (attachmentsChanged(files, next.files)) {
      onAttachmentsChanged();
    }
    setFiles(next.files);
    setError(
      next.error === "limit"
        ? `Only ${PDF_FILE_LIMIT} PDFs can be attached.`
        : next.error === "type"
          ? "Choose a PDF file."
          : null,
    );
    if (next.error) {
      setPhase("error");
    }
  }

  function removeAt(index: number) {
    resetRequest();
    onAttachmentsChanged();
    setFiles((current) => removePdfFile(current, index));
  }

  function submit() {
    if (files.length === 0 || phase === "sending" || !videoReady) {
      return;
    }
    // REMOVE before publishing. APP_ENV=test goes straight to the analysis page.
    if (skipSend) {
      onCaptured(cached ?? EMPTY_CAPTURE);
      setPhase("ready");
      return;
    }
    onBeginUpload();
    if (cached) {
      onCaptured(cached);
      setPhase("ready");
      return;
    }
    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const selected = files;

    setError(null);
    setPhase("sending");

    void (async () => {
      try {
        const parts = await Promise.all(
          selected.map((file) => file.arrayBuffer()),
        );
        if (requestId !== requestRef.current || abort.signal.aborted) {
          return;
        }
        const sources: PdfSource[] = selected.map((file, index) => ({
          name: file.name,
          data: new Uint8Array(parts[index]),
        }));
        const pageCounts: number[] = [];
        for (const source of sources) {
          const loaded = await PDFDocument.load(source.data.slice());
          pageCounts.push(loaded.getPageCount());
        }
        const merged = await mergePdfs(sources.map((source) => source.data.slice()));
        const body = new FormData();
        body.set(
          "file",
          new File([new Uint8Array(merged)], "merged.pdf", {
            type: "application/pdf",
          }),
        );
        const response = await fetch("/api/gemini", {
          method: "POST",
          body,
          signal: abort.signal,
        });
        const payload: unknown = await response.json();
        if (requestId !== requestRef.current) {
          return;
        }
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : null;
        const reply =
          payload &&
          typeof payload === "object" &&
          "text" in payload &&
          typeof payload.text === "string"
            ? payload.text
            : null;
        if (!response.ok || !reply) {
          setPhase("error");
          setError(shownError(message, "Could not send this PDF."));
          return;
        }
        let extraction;
        try {
          extraction = parseExtraction(reply);
        } catch (caught) {
          setPhase("error");
          setError(
            caught instanceof ExtractionParseError
              ? shownError(caught.raw, "Could not read the Gemini reply.")
              : "Could not read the Gemini reply.",
          );
          return;
        }
        const captured = await renderExtraction(
          merged,
          extraction,
          sourcePageRefs(pageCounts),
        );
        if (requestId !== requestRef.current || abort.signal.aborted) {
          return;
        }
        onCaptured({ ...captured, sources });
        setPhase("ready");
      } catch (caught: unknown) {
        if (requestId !== requestRef.current || abort.signal.aborted) {
          return;
        }
        setPhase("error");
        setError(shownError(caught, "Could not send this PDF."));
      }
    })();
  }

  const status =
    phase === "sending"
      ? `Processing ${files.length === 1 ? files[0]?.name : `${files.length} PDFs`}...`
      : phase === "error"
        ? (error ?? "Could not send this PDF.")
        : null;

  return (
    <form
      className="flex flex-col gap-4"
      aria-busy={phase === "sending"}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <AttachmentBox
        multiple
        fileCount={files.length}
        fileName={null}
        onFiles={onFiles}
        accept="application/pdf,.pdf"
        dropLabel="Drop your drawing PDFs here, or click to choose files"
        emptyHint=""
      />
      {files.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${file.lastModified}-${index}`}
              className="flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-3 py-2"
            >
              <span className="min-w-0 truncate text-sm text-ink">
                {file.name}
              </span>
              <button
                type="button"
                onClick={() => removeAt(index)}
                className="shrink-0 rounded-md px-2 py-1 text-sm font-medium text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Remove
                <span className="sr-only"> {file.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="submit"
        disabled={files.length === 0 || phase === "sending" || !videoReady}
        className="h-10 rounded-md bg-accent px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:bg-[#efece7] disabled:text-[#57534e]"
      >
        {phase === "sending" ? "Analyzing..." : "Analyze PDF"}
      </button>
      {uploadError ? (
        <p role="alert" className="text-sm text-danger">
          {uploadError}
        </p>
      ) : null}
      {status ? (
        <p
          role={phase === "error" ? "alert" : "status"}
          className={`max-h-80 overflow-y-auto whitespace-pre-wrap text-sm ${
            phase === "error" ? "text-danger" : "text-muted"
          }`}
        >
          {status}
        </p>
      ) : null}
    </form>
  );
}
