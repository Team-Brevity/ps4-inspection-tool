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

export function PdfToGemini() {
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
    if (!file || phase === "sending") {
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
        disabled={file === null || phase === "sending"}
        className="h-10 w-fit rounded-md bg-zinc-950 px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-40 dark:bg-zinc-50 dark:text-zinc-950"
      >
        Send PDF
      </button>
      {status ? (
        <p
          role={phase === "error" ? "alert" : "status"}
          className={`text-sm ${
            phase === "error"
              ? "text-red-700 dark:text-red-400"
              : "text-zinc-600 dark:text-zinc-400"
          }`}
        >
          {status}
        </p>
      ) : null}
      {text ? (
        <section
          aria-label="Gemini reply"
          className="rounded-md border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <h3 className="text-sm font-medium text-zinc-950 dark:text-zinc-50">
            Gemini
          </h3>
          <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-800 dark:text-zinc-200">
            {text}
          </p>
        </section>
      ) : null}
    </form>
  );
}
