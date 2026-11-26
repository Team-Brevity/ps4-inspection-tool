"use client";

import { useEffect, useRef, useState } from "react";
import { processVideoAudio } from "../audio/process-video-audio";
import { AttachmentBox } from "./attachment-box";
import { CompareView } from "./compare-view";
import { ProcessStatus } from "./process-status";

type Phase = "idle" | "processing" | "ready" | "error";

export function VideoAudioCleanup() {
  const [fileName, setFileName] = useState<string | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [processed, setProcessed] = useState<AudioBuffer | null>(null);
  const jobRef = useRef(0);
  const urlRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      jobRef.current += 1;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
      }
    };
  }, []);

  function onFile(file: File) {
    const job = ++jobRef.current;
    const url = URL.createObjectURL(file);
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = url;

    setFileName(file.name);
    setVideoUrl(url);
    setProcessed(null);
    setError(null);
    setPhase("processing");

    void processVideoAudio(file)
      .then((buffer) => {
        if (job !== jobRef.current) {
          return;
        }
        setProcessed(buffer);
        setPhase("ready");
      })
      .catch((caught: unknown) => {
        if (job !== jobRef.current) {
          return;
        }
        setProcessed(null);
        setPhase("error");
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not process this video.",
        );
      });
  }

  return (
    <div className="flex flex-col gap-6">
      <AttachmentBox fileName={fileName} onFile={onFile} />
      <ProcessStatus phase={phase} fileName={fileName} error={error} />
      {videoUrl ? (
        <CompareView videoUrl={videoUrl} processed={processed} />
      ) : null}
    </div>
  );
}
