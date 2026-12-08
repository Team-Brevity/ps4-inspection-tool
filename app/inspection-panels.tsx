"use client";

import { useRef, useState } from "react";
import { AnalysisView } from "@/features/pdf-gemini/ui/analysis-view";
import { ExtractionView } from "@/features/pdf-gemini/ui/extraction-view";
import { PdfToGemini } from "@/features/pdf-gemini/ui/pdf-to-gemini";
import {
  reusedAnalysisText,
  type SavedAnalysis,
} from "@/features/pdf-gemini/analysis-cache";
import type { CapturedExtraction } from "@/features/pdf-gemini/render-extraction";
import { opensAnalysisOnSend } from "@/features/pdf-gemini/test-analysis";
import {
  backFromAnalysis,
  clearResults,
  openAnalysis,
  screenForResults,
} from "@/features/pdf-gemini/view-state";
import { shownError } from "@/features/pdf-gemini/readable-error";
import { uploadInspectionVideo } from "@/features/pdf-gemini/upload-video";
import {
  onVideoIdentityChange,
  runVideoUpload,
  shouldUploadVideo,
  type VideoUploadRef,
} from "@/features/pdf-gemini/video-upload";
import {
  VideoAudioCleanup,
  type VideoSelection,
} from "@/features/video-audio-cleanup/ui/video-audio-cleanup";

type ReadyVideo = Extract<VideoSelection, { status: "ready" }>;

const panelClass =
  "flex min-w-0 flex-col gap-4 rounded-md border border-line bg-surface p-4 shadow-[0_1px_2px_rgb(28_25_23/0.06),0_14px_32px_-20px_rgb(28_25_23/0.28)] sm:p-6";

export function InspectionPanels({
  mockAnalysis = null,
}: {
  mockAnalysis?: string | null;
}) {
  const [videoReady, setVideoReady] = useState(false);
  const [readyVideo, setReadyVideo] = useState<ReadyVideo | null>(null);
  const [upload, setUpload] = useState<VideoUploadRef | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadFailure, setUploadFailure] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<CapturedExtraction | null>(null);
  const [cached, setCached] = useState<CapturedExtraction | null>(null);
  const [savedAnalysis, setSavedAnalysis] = useState<SavedAnalysis | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const uploadGeneration = useRef(0);
  const uploadAbort = useRef<AbortController | null>(null);
  const uploading = useRef(false);
  const uploadFailed = useRef(false);
  const videoId = useRef<string | null>(null);
  const uploadState = useRef(upload);
  const readyState = useRef(readyVideo);
  const capturedState = useRef(captured);
  uploadState.current = upload;
  readyState.current = readyVideo;
  capturedState.current = captured;

  const listed = screenForResults(captured);
  const screen =
    analysing && listed.screen === "results" ? openAnalysis(listed.results) : listed;

  async function reportDelete(name: string) {
    const message = await deleteRemote(name);
    setDeleteError(message);
  }

  function handleVideo(next: VideoSelection) {
    if (videoId.current !== next.id) {
      uploadGeneration.current += 1;
      uploadAbort.current?.abort();
      uploadAbort.current = null;
      uploading.current = false;
      videoId.current = next.id;
      setUploadProgress(null);
      uploadFailed.current = false;
      setUploadFailure(null);
    }
    const decision = onVideoIdentityChange(uploadState.current, next.id);
    if (decision.deleteName) {
      void reportDelete(decision.deleteName);
    }
    const ref =
      decision.ref && next.status === "ready"
        ? { ...decision.ref, isBlurry: next.isBlurry }
        : decision.ref;
    uploadState.current = ref;
    setUpload(ref);
    const ready = next.status === "ready" ? next : null;
    readyState.current = ready;
    setReadyVideo(ready);
    if (ready) {
      beginUpload();
    }
  }

  function beginUpload() {
    // REMOVE before publishing. APP_ENV=test does not upload the video.
    if (mockAnalysis !== null) {
      return;
    }
    const video = readyState.current;
    if (
      !video ||
      uploading.current ||
      !shouldUploadVideo(uploadState.current, video.id)
    ) {
      return;
    }
    uploadFailed.current = false;
    setUploadFailure(null);
    setUploadProgress(0);
    const generation = uploadGeneration.current;
    const controller = new AbortController();
    uploadAbort.current = controller;
    uploading.current = true;
    void runVideoUpload(
      () =>
        uploadInspectionVideo(
          video.blob,
          video.mimeType,
          controller.signal,
          (ratio) => {
            if (generation !== uploadGeneration.current) {
              return;
            }
            setUploadProgress(ratio);
          },
        ),
      {
        isCancelled: () => generation !== uploadGeneration.current,
        deleteFile: async (name) => {
          await reportDelete(name);
        },
      },
    )
      .then((result) => {
        if (generation !== uploadGeneration.current) {
          if (result.ok) {
            void reportDelete(result.file.name);
          }
          return;
        }
        uploading.current = false;
        if (!result.ok) {
          if ("cancelled" in result && result.cancelled) {
            return;
          }
          failUpload();
          return;
        }
        setUploadProgress(null);
        const stored = {
          videoId: video.id,
          name: result.file.name,
          uri: result.file.uri,
          mimeType: result.file.mimeType,
          isBlurry: video.isBlurry,
        };
        uploadState.current = stored;
        setUpload(stored);
      })
      .catch(() => {
        if (generation !== uploadGeneration.current) {
          return;
        }
        uploading.current = false;
        failUpload();
      });
  }

  function failUpload() {
    uploadFailed.current = true;
    setUploadProgress(null);
    setUploadFailure("The video failed.");
    setAnalysing(false);
    setCaptured(clearResults());
  }

  function store(next: CapturedExtraction) {
    setCached(next);
    if (!uploadFailed.current) {
      const fromAttach = captured === null;
      setCaptured(next);
      // REMOVE before publishing. Analyze PDF opens the analysis page when APP_ENV is test.
      if (opensAnalysisOnSend(mockAnalysis, fromAttach)) {
        setAnalysing(true);
      }
    }
  }

  function rememberAnalysis(text: string) {
    const video = uploadState.current;
    const images = capturedState.current;
    if (!video || !images) {
      return;
    }
    setSavedAnalysis({
      captured: images,
      videoName: video.name,
      isBlurry: video.isBlurry,
      text,
    });
  }

  function leaveAnalysis() {
    if (screen.screen !== "analysis") {
      return;
    }
    const previous = backFromAnalysis(screen.results);
    setAnalysing(false);
    setCaptured(previous.results);
  }

  function goHome() {
    setAnalysing(false);
    setCaptured(clearResults());
  }

  return (
    <div
      className={`flex flex-col gap-4 ${
        screen.screen === "results" ? "" : "min-h-0 flex-1"
      }`}
    >
      {screen.screen === "analysis" ? (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={goHome}
            aria-label="Home"
            title="Home"
            className="grid size-10 place-items-center rounded-md border border-line bg-surface text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <HomeIcon />
          </button>
          <button
            type="button"
            onClick={leaveAnalysis}
            className="h-10 rounded-md border border-line bg-surface px-4 text-sm font-medium text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Back
          </button>
        </div>
      ) : (
        <h1 className="text-2xl font-semibold tracking-tight">Inspection tool</h1>
      )}
      <div
        hidden={screen.screen !== "attach"}
        className={`grid grid-cols-1 gap-4 md:grid-cols-2 ${
          screen.screen === "attach" ? "screen-enter" : ""
        }`}
      >
        <section className={panelClass}>
          <h2 className="text-lg font-semibold tracking-tight">
            Inspection video
          </h2>
          <VideoAudioCleanup
            onReady={setVideoReady}
            onVideo={handleVideo}
            uploadProgress={uploadProgress}
            uploadFailure={uploadFailure}
            deleteError={deleteError}
            onRetryUpload={beginUpload}
          />
        </section>
        <section className={panelClass}>
          <h2 className="text-lg font-semibold tracking-tight">
            Drawings PDF
          </h2>
          <PdfToGemini
            videoReady={videoReady && uploadFailure === null}
            cached={cached}
            onCaptured={store}
            onAttachmentsChanged={() => setCached(null)}
            skipSend={mockAnalysis !== null}
          />
        </section>
      </div>
      {screen.screen === "results" ? (
        <ExtractionView
          captured={screen.results}
          onBack={() => {
            setAnalysing(false);
            setCaptured(clearResults());
          }}
          onChange={store}
          onFinalise={() => setAnalysing(true)}
        />
      ) : null}
      {screen.screen === "analysis" ? (
        <AnalysisView
          captured={screen.results}
          upload={upload}
          video={readyVideo?.blob ?? null}
          mockAnalysis={mockAnalysis}
          cachedText={reusedAnalysisText(
            savedAnalysis,
            upload
              ? {
                  captured: screen.results,
                  videoName: upload.name,
                  isBlurry: upload.isBlurry,
                }
              : null,
          )}
          onComplete={rememberAnalysis}
        />
      ) : null}
    </div>
  );
}

function HomeIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 10.5 12 4l8 6.5" />
      <path d="M6 10v9h12v-9" />
    </svg>
  );
}

async function deleteRemote(name: string) {
  try {
    const response = await fetch(
      `/api/gemini/files?name=${encodeURIComponent(name)}`,
      { method: "DELETE" },
    );
    if (!response.ok) {
      const payload: unknown = await response.json().catch(() => null);
      const message = shownError(
        payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof payload.error === "string"
          ? payload.error
          : null,
        "Could not delete the previous video.",
      );
      return message;
    }
    return null;
  } catch {
    return "Could not delete the previous video.";
  }
}
