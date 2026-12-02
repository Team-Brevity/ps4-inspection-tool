"use client";

import { useEffect, useRef, useState } from "react";
import { processVideoAudio } from "../audio/process-video-audio";
import {
  FinishVideoAborted,
  finishVideo,
} from "../video/finish-video";
import { AttachmentBox } from "./attachment-box";
import { ProcessedView } from "./processed-view";
import { ProcessStatus } from "./process-status";

type Phase = "idle" | "processing" | "ready" | "error";

type VideoAudioCleanupProps = {
  onReady: (ready: boolean) => void;
};

export function VideoAudioCleanup({ onReady }: VideoAudioCleanupProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [isBlurry, setIsBlurry] = useState<boolean | null>(null);
  const [variance, setVariance] = useState<number | null>(null);
  const jobRef = useRef(0);
  const stopRef = useRef<(() => void) | null>(null);
  const urlRef = useRef<string | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  useEffect(() => {
    onReadyRef.current(phase === "ready");
  }, [phase]);

  useEffect(() => {
    return () => {
      jobRef.current += 1;
      stopRef.current?.();
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
      }
    };
  }, []);

  function onFile(file: File) {
    const job = ++jobRef.current;
    stopRef.current?.();
    stopRef.current = null;
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }

    setFileName(file.name);
    setProcessedUrl(null);
    setIsBlurry(null);
    setVariance(null);
    setError(null);
    setPhase("processing");

    void processVideoAudio(file)
      .then((buffer) => {
        if (job !== jobRef.current) {
          return null;
        }
        const task = finishVideo(file, buffer);
        stopRef.current = task.stop;
        return task.done;
      })
      .then((result) => {
        if (!result || job !== jobRef.current) {
          return;
        }
        const url = URL.createObjectURL(result.blob);
        urlRef.current = url;
        setProcessedUrl(url);
        setIsBlurry(result.isBlurry);
        setVariance(result.variance);
        setPhase("ready");
      })
      .catch((caught: unknown) => {
        if (job !== jobRef.current || caught instanceof FinishVideoAborted) {
          return;
        }
        setProcessedUrl(null);
        setIsBlurry(null);
        setVariance(null);
        setPhase("error");
        setError(
          caught instanceof Error
            ? caught.message
            : "Could not process this video.",
        );
      });
  }

  return (
    <div className="flex flex-col gap-4">
      <AttachmentBox fileName={fileName} onFile={onFile} />
      <ProcessStatus phase={phase} fileName={fileName} error={error} />
      {processedUrl && isBlurry !== null && variance !== null ? (
        <ProcessedView
          url={processedUrl}
          isBlurry={isBlurry}
          variance={variance}
        />
      ) : null}
    </div>
  );
}
