"use client";

import { useId, useRef, useState } from "react";

type AttachmentBoxProps = {
  fileName: string | null;
  onFile?: (file: File) => void;
  multiple?: boolean;
  fileCount?: number;
  onFiles?: (files: File[]) => void;
  accept?: string;
  dropLabel?: string;
  emptyHint?: string;
  rejectText?: string;
  allowFile?: (file: File) => boolean;
  progress?: number | null;
};

function isVideoFile(file: File): boolean {
  if (file.type.startsWith("video/")) {
    return true;
  }
  return /\.(mp4|webm|mov|mkv|m4v|ogv|avi)$/i.test(file.name);
}

export function AttachmentBox({
  fileName,
  onFile,
  multiple = false,
  fileCount = 0,
  onFiles,
  accept = "video/*",
  dropLabel = "Drop a video here, or click to choose a file",
  emptyHint = "MP4, WebM, or MOV",
  rejectText = "Choose a video file.",
  allowFile = isVideoFile,
  progress = null,
}: AttachmentBoxProps) {
  const inputId = useId();
  const depth = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const [rejectMessage, setRejectMessage] = useState<string | null>(null);

  function take(list: FileList | null) {
    if (!list || list.length === 0) {
      return;
    }
    if (multiple && onFiles) {
      setRejectMessage(null);
      onFiles(Array.from(list));
      return;
    }
    const file = list[0];
    if (!file) {
      return;
    }
    if (!allowFile(file)) {
      setRejectMessage(rejectText);
      return;
    }
    setRejectMessage(null);
    onFile?.(file);
  }

  const ratio =
    typeof progress === "number"
      ? Math.min(1, Math.max(0, progress))
      : null;
  const filled = ratio === null && (Boolean(fileName) || fileCount > 0);
  const tinted = dragOver || filled || ratio !== null;

  return (
    <div className="flex flex-col gap-2">
      <label
        htmlFor={inputId}
        onDragEnter={(event) => {
          event.preventDefault();
          depth.current += 1;
          setDragOver(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          depth.current -= 1;
          if (depth.current <= 0) {
            depth.current = 0;
            setDragOver(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          depth.current = 0;
          setDragOver(false);
          take(event.dataTransfer.files);
        }}
        className={`relative flex min-h-40 cursor-pointer flex-col items-center justify-center gap-1 overflow-hidden rounded-md border px-6 py-8 text-center transition-transform duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent active:scale-[0.985] motion-reduce:transition-none motion-reduce:active:scale-100 [@media(hover:hover)_and_(pointer:fine)]:hover:border-accent ${
          dragOver || filled
            ? "border-solid border-accent bg-accent-soft"
            : ratio !== null
              ? "border-solid border-accent bg-surface"
              : "border-dashed border-line bg-surface"
        }`}
      >
        {ratio !== null ? (
          <span
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
            aria-label="Processing video"
            className="fill-liquid"
            style={{ width: `${ratio * 100}%` }}
          />
        ) : null}
        <input
          id={inputId}
          type="file"
          accept={accept}
          multiple={multiple}
          className="sr-only"
          onChange={(event) => {
            take(event.target.files);
            event.target.value = "";
          }}
        />
        <span
          className={`relative z-10 max-w-full truncate text-base font-medium ${
            tinted ? "text-accent-ink" : "text-ink"
          }`}
        >
          {fileCount > 0
            ? `${fileCount} PDF${fileCount === 1 ? "" : "s"} attached`
            : (fileName ?? dropLabel)}
        </span>
        <span
          className={`relative z-10 text-sm ${
            tinted ? "text-accent-ink" : "text-muted"
          }`}
        >
          {fileCount > 0
            ? "Click or drop to add"
            : fileName
              ? "Click or drop to replace"
              : emptyHint}
        </span>
      </label>
      {rejectMessage ? (
        <p role="alert" className="text-sm text-danger">
          {rejectMessage}
        </p>
      ) : null}
    </div>
  );
}
