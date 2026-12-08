"use client";

import { useEffect, useRef, useState } from "react";
import { processVideoAudio } from "../audio/process-video-audio";
import {
  FinishVideoAborted,
  finishVideo,
} from "../video/finish-video";
import { shownError } from "@/features/pdf-gemini/readable-error";
import { videoIdentity } from "@/features/pdf-gemini/video-upload";
import { AttachmentBox } from "./attachment-box";
import { ProcessedView } from "./processed-view";
import { ProcessStatus } from "./process-status";
import { UploadMeter, UploadRetry } from "./upload-status";

type Phase = "idle" | "processing" | "ready" | "error";

export type VideoSelection =
  | { status: "processing"; id: string }
  | {
      status: "ready";
      id: string;
      blob: Blob;
      mimeType: string;
      isBlurry: boolean;
    };

type VideoAudioCleanupProps = {
  onReady: (ready: boolean) => void;
  onVideo: (video: VideoSelection) => void;
  uploadProgress: number | null;
  uploadFailure: string | null;
  deleteError: string | null;
  onRetryUpload: () => void;
};

export function VideoAudioCleanup({
  onReady,
  onVideo,
  uploadProgress,
  uploadFailure,
  deleteError,
  onRetryUpload,
}: VideoAudioCleanupProps) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [processedUrl, setProcessedUrl] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const jobRef = useRef(0);
  const stopRef = useRef<(() => void) | null>(null);
  const urlRef = useRef<string | null>(null);
  const onReadyRef = useRef(onReady);
  const onVideoRef = useRef(onVideo);
  onReadyRef.current = onReady;
  onVideoRef.current = onVideo;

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
    const id = videoIdentity(file);
    onVideoRef.current({ status: "processing", id });
    const job = ++jobRef.current;
    stopRef.current?.();
    stopRef.current = null;
    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }

    setFileName(file.name);
    setProcessedUrl(null);
    setError(null);
    setProgress(0.02);
    setPhase("processing");

    const bump = (ratio: number) => {
      if (job !== jobRef.current) {
        return;
      }
      setProgress((current) => Math.max(current, ratio));
    };

    void processVideoAudio(file, bump)
      .then((buffer) => {
        if (job !== jobRef.current) {
          return null;
        }
        const task = finishVideo(file, buffer, (ratio) => {
          bump(0.48 + Math.min(1, Math.max(0, ratio)) * 0.52);
        });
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
        setProgress(1);
        onVideoRef.current({
          status: "ready",
          id,
          blob: result.blob,
          mimeType: result.blob.type || "video/mp4",
          isBlurry: result.isBlurry,
        });
        setPhase("ready");
      })
      .catch((caught: unknown) => {
        if (job !== jobRef.current || caught instanceof FinishVideoAborted) {
          return;
        }
        setProcessedUrl(null);
        setPhase("error");
        setError(shownError(caught, "Could not process this video."));
      });
  }

  return (
    <div className="flex flex-col gap-4">
      <AttachmentBox
        fileName={fileName}
        onFile={onFile}
        progress={phase === "processing" ? progress : null}
      />
      <ProcessStatus phase={phase} error={error} />
      {processedUrl ? <ProcessedView url={processedUrl} /> : null}
      {processedUrl && uploadProgress !== null ? (
        <UploadMeter progress={uploadProgress} />
      ) : null}
      {processedUrl && uploadFailure ? (
        <UploadRetry message={uploadFailure} onRetry={onRetryUpload} />
      ) : null}
      {deleteError ? (
        <p role="alert" className="mx-auto w-full max-w-sm text-sm text-danger">
          {deleteError}
        </p>
      ) : null}
    </div>
  );
}
