"use client";

import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";
import { shownError } from "../readable-error";

const actionClass =
  "h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800";

const primaryClass =
  "h-10 rounded-md bg-emerald-800 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800 disabled:opacity-50";

export type CapturedFrame = {
  seconds: number;
  url: string;
};

type CaptureDialogProps = {
  video: Blob;
  startSeconds: number;
  requestFrame: (seconds: number) => Promise<string>;
  onClose: () => void;
} & (
  | { kind: "observation"; onFrame: (frame: CapturedFrame) => void }
  | {
      kind: "unit";
      units: readonly string[];
      onSave: (
        shot: CapturedFrame & { title: string; componentIds: string[] },
      ) => void;
    }
);

export function CaptureDialog(props: CaptureDialogProps) {
  const { video, startSeconds, requestFrame, onClose } = props;
  const titleId = useId();
  const titleFieldId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const live = useRef(true);
  const [src, setSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<CapturedFrame | null>(null);
  const [title, setTitle] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);

  useEffect(() => {
    const url = URL.createObjectURL(video);
    setSrc(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [video]);

  useEffect(() => {
    const node = dialogRef.current;
    if (!node || node.open) {
      return;
    }
    node.showModal();
    return () => {
      if (node.open) {
        node.close();
      }
    };
  }, []);

  function onLoadedMetadata(event: SyntheticEvent<HTMLVideoElement>) {
    const node = event.currentTarget;
    node.currentTime = Math.max(0, startSeconds);
    setDuration(Number.isFinite(node.duration) ? node.duration : 0);
  }

  useEffect(() => {
    function onChange() {
      setFullscreen(document.fullscreenElement === stageRef.current);
    }
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) {
        return;
      }
      if (event.key === " " || event.key === "k") {
        event.preventDefault();
        if (video.paused) {
          void video.play();
        } else {
          video.pause();
        }
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 5);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        const limit = Number.isFinite(video.duration) ? video.duration : video.currentTime;
        video.currentTime = Math.min(limit, video.currentTime + 5);
      }
    }
    dialog.addEventListener("keydown", onKey);
    return () => dialog.removeEventListener("keydown", onKey);
  }, [src]);

  function togglePlay() {
    const node = videoRef.current;
    if (!node) {
      return;
    }
    if (node.paused) {
      void node.play();
    } else {
      node.pause();
    }
  }

  function toggleFullscreen() {
    const node = stageRef.current;
    if (!node) {
      return;
    }
    if (document.fullscreenElement === node) {
      void document.exitFullscreen();
    } else {
      void node.requestFullscreen();
    }
  }

  async function take() {
    const node = videoRef.current;
    if (!node || busy || pending) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const seconds = node.currentTime;
      if (!Number.isFinite(seconds)) {
        throw new Error("Could not read this frame.");
      }
      const url = await requestFrame(seconds);
      if (!live.current) {
        return;
      }
      const frame = { seconds, url };
      if (props.kind === "observation") {
        props.onFrame(frame);
      } else {
        node.pause();
        setPending(frame);
        setTitle("");
        setChosen([]);
      }
    } catch (caught: unknown) {
      if (live.current) {
        setError(shownError(caught, "Could not read this frame."));
      }
    } finally {
      if (live.current) {
        setBusy(false);
      }
    }
  }

  function toggleUnit(id: string) {
    setChosen((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function cancelAssign() {
    setPending(null);
    setTitle("");
    setChosen([]);
    setError(null);
  }

  function saveAssign() {
    if (props.kind !== "unit" || !pending) {
      return;
    }
    const trimmed = title.trim();
    if (trimmed === "" || chosen.length === 0) {
      setError("Enter a title and choose at least one component.");
      return;
    }
    props.onSave({ ...pending, title: trimmed, componentIds: chosen });
    cancelAssign();
  }

  const assigning = props.kind === "unit" && pending !== null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto flex max-h-[min(100vh-2rem,40rem)] w-[min(100vw-2rem,28rem)] max-w-none flex-col gap-4 overflow-auto rounded-md border border-stone-200 bg-white p-4 text-stone-900 backdrop:bg-stone-900/40"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold tracking-tight">
          {assigning ? "Save screenshot" : "Capture"}
        </h2>
        <button type="button" onClick={onClose} className={actionClass}>
          Close
        </button>
      </div>
      {src ? (
        <div
          ref={stageRef}
          className={`overflow-hidden rounded-md bg-black ${fullscreen ? "flex h-full flex-col" : ""}`}
        >
          <video
            ref={videoRef}
            src={src}
            playsInline
            onLoadedMetadata={onLoadedMetadata}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
            onClick={togglePlay}
            className={
              fullscreen
                ? "min-h-0 w-full flex-1 object-contain"
                : "mx-auto max-h-[min(40vh,15rem)] w-full max-w-sm cursor-pointer object-contain"
            }
            aria-label="Inspection video"
          />
          <div className="flex items-center gap-2 px-2 py-1.5 text-white">
            <button
              type="button"
              aria-label={playing ? "Pause" : "Play"}
              title={playing ? "Pause" : "Play"}
              onClick={togglePlay}
              className="grid size-8 place-items-center rounded-md"
            >
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <input
              aria-label="Seek"
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(time, duration || 0)}
              onChange={(event) => {
                const next = Number(event.target.value);
                const node = videoRef.current;
                if (node) {
                  node.currentTime = next;
                }
                setTime(next);
              }}
              className="min-w-0 flex-1"
            />
            <button
              type="button"
              aria-label={fullscreen ? "Exit full screen" : "Full screen"}
              title={fullscreen ? "Exit full screen" : "Full screen"}
              onClick={toggleFullscreen}
              className="grid size-8 place-items-center rounded-md"
            >
              {fullscreen ? <ExitFullIcon /> : <FullIcon />}
            </button>
            <button
              type="button"
              onClick={() => {
                void take();
              }}
              disabled={busy || assigning}
              className="h-8 rounded-md bg-white px-2 text-xs font-medium text-stone-900 disabled:opacity-50"
            >
              {busy ? "Capturing…" : "Capture"}
            </button>
          </div>
        </div>
      ) : null}
      {assigning && pending ? (
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            saveAssign();
          }}
        >
          {/* Blob URLs cannot go through the image optimizer. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={pending.url}
            alt="Screenshot to save"
            className="w-full rounded-md object-contain"
          />
          <label htmlFor={titleFieldId} className="flex flex-col gap-1 text-sm text-stone-900">
            Title
            <input
              id={titleFieldId}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="h-10 rounded-md border border-stone-300 px-3 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
            />
          </label>
          <fieldset className="flex flex-col gap-2">
            <legend className="text-sm font-medium text-stone-900">Components</legend>
            {props.units.length === 0 ? (
              <p className="text-sm text-stone-600">None.</p>
            ) : (
              props.units.map((id) => (
                <label key={id} className="flex items-center gap-2 text-sm text-stone-900">
                  <input
                    type="checkbox"
                    checked={chosen.includes(id)}
                    onChange={() => toggleUnit(id)}
                    className="h-4 w-4 accent-emerald-800"
                  />
                  {id}
                </label>
              ))
            )}
          </fieldset>
          <div className="flex gap-2">
            <button type="submit" className={primaryClass}>
              Save
            </button>
            <button type="button" onClick={cancelAssign} className={actionClass}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </dialog>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="currentColor">
      <path d="M8 5.5v13l11-6.5z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-5" fill="currentColor">
      <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" />
    </svg>
  );
}

function FullIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M8 4H4v4M16 4h4v4M8 20H4v-4M16 20h4v-4" />
    </svg>
  );
}

function ExitFullIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
    >
      <path d="M9 9H5V5M15 9h4V5M9 15H5v4M15 15h4v4" />
    </svg>
  );
}
