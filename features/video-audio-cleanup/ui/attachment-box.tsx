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
        className={`flex min-h-40 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border px-6 py-8 text-center focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-800 ${
          dragOver
            ? "border-solid border-emerald-800 bg-emerald-50"
            : fileName || fileCount > 0
              ? "border-solid border-emerald-800 bg-emerald-50"
              : "border-dashed border-stone-200 bg-white"
        }`}
      >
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
        <span className="max-w-full truncate text-base font-medium text-stone-900">
          {fileCount > 0
            ? `${fileCount} PDF${fileCount === 1 ? "" : "s"} attached`
            : (fileName ?? dropLabel)}
        </span>
        <span className="text-sm text-stone-600">
          {fileCount > 0
            ? "Click or drop to add"
            : fileName
              ? "Click or drop to replace"
              : emptyHint}
        </span>
      </label>
      {rejectMessage ? (
        <p role="alert" className="text-sm text-red-700">
          {rejectMessage}
        </p>
      ) : null}
    </div>
  );
}
