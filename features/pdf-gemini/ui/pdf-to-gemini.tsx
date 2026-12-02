"use client";

import { useRef, useState } from "react";
import { AttachmentBox } from "@/features/video-audio-cleanup/ui/attachment-box";

type Phase = "idle" | "sending" | "ready" | "error";

function isPdfFile(file: File) {
  if (file.type === "application/pdf") {
    return true;
  }
  return /\.pdf$/i.test(file.name);
}

type PdfToGeminiProps = {
  videoReady: boolean;
};

export function PdfToGemini({ videoReady }: PdfToGeminiProps) {
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  function onFile(next: File) {
    abortRef.current?.abort();
    requestRef.current += 1;
    setFile(next);
    setText(null);
    setError(null);
    setPhase("idle");
  }

  function submit() {
    if (!file || phase === "sending" || !videoReady) {
      return;
    }
    const requestId = ++requestRef.current;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;

    setText(null);
    setError(null);
    setPhase("sending");

    const body = new FormData();
    body.set("file", file);

    void fetch("/api/gemini", { method: "POST", body, signal: abort.signal })
      .then(async (response) => {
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
          setText(null);
          setPhase("error");
          setError(message ?? "Could not send this PDF.");
          return;
        }
        setText(reply);
        setPhase("ready");
      })
      .catch((caught: unknown) => {
        if (requestId !== requestRef.current || abort.signal.aborted) {
          return;
        }
        setText(null);
        setPhase("error");
        setError(
          caught instanceof Error ? caught.message : "Could not send this PDF.",
        );
      });
  }

  const status =
    phase === "sending"
      ? `Sending ${file?.name ?? "PDF"} to Gemini.`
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
        fileName={file?.name ?? null}
        onFile={onFile}
        accept="application/pdf,.pdf"
        dropLabel="Drop a PDF here, or click to choose a file"
        emptyHint="PDF"
        rejectText="Choose a PDF file."
        allowFile={isPdfFile}
      />
      <button
        type="submit"
        disabled={file === null || phase === "sending" || !videoReady}
        className="h-10 rounded-md bg-emerald-800 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:cursor-not-allowed disabled:bg-stone-100 disabled:text-stone-400"
      >
        {phase === "sending" ? "Sending…" : "Send PDF"}
      </button>
      {status ? (
        <p
          role={phase === "error" ? "alert" : "status"}
          className={`text-sm ${
            phase === "error"
              ? "text-red-700"
              : "text-stone-600"
          }`}
        >
          {status}
        </p>
      ) : null}
      {text ? (
        <section
          aria-label="Gemini reply"
          className="max-h-80 overflow-y-auto rounded-md border border-stone-200 bg-white px-4 py-3"
        >
          <h3 className="text-sm font-medium text-stone-900">
            Reply
          </h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-800">
            {text}
          </p>
        </section>
      ) : null}
    </form>
  );
}
