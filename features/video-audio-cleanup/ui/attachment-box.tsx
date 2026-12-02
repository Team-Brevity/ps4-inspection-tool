"use client";

import { useId, useRef, useState } from "react";

type AttachmentBoxProps = {
  fileName: string | null;
  onFile: (file: File) => void;
  accept?: string;
  dropLabel?: string;
  emptyHint?: string;
  rejectText?: string;
  allowFile?: (file: File) => boolean;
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
  accept = "video/*",
  dropLabel = "Drop a video here, or click to choose a file",
  emptyHint = "MP4, WebM, or MOV",
  rejectText = "Choose a video file.",
  allowFile = isVideoFile,
}: AttachmentBoxProps) {
  const inputId = useId();
  const depth = useRef(0);
  const [dragOver, setDragOver] = useState(false);
  const [rejectMessage, setRejectMessage] = useState<string | null>(null);

  function take(list: FileList | null) {
    const file = list?.[0];
    if (!file) {
      return;
    }
    if (!allowFile(file)) {
      setRejectMessage(rejectText);
      return;
    }
    setRejectMessage(null);
    onFile(file);
  }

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
        className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed px-6 py-8 text-center focus-within:border-zinc-950 dark:focus-within:border-zinc-50 ${
          dragOver
            ? "border-zinc-950 bg-zinc-100 dark:border-zinc-50 dark:bg-zinc-900"
            : "border-zinc-300 bg-white dark:border-zinc-700 dark:bg-zinc-950"
        }`}
      >
        <input
          id={inputId}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(event) => {
            take(event.target.files);
            event.target.value = "";
          }}
        />
        <span className="text-base font-medium text-zinc-950 dark:text-zinc-50">
          {dropLabel}
        </span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {fileName ?? emptyHint}
        </span>
      </label>
      {rejectMessage ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {rejectMessage}
        </p>
      ) : null}
    </div>
  );
}
