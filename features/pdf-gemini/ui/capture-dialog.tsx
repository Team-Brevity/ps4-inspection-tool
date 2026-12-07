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
  const videoRef = useRef<HTMLVideoElement>(null);
  const live = useRef(true);
  const [src, setSrc] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<CapturedFrame | null>(null);
  const [title, setTitle] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);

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
    event.currentTarget.currentTime = Math.max(0, startSeconds);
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
      className="m-auto flex max-h-[min(100vh-2rem,48rem)] w-[min(100vw-2rem,40rem)] max-w-none flex-col gap-4 overflow-auto rounded-md border border-stone-200 bg-white p-4 text-stone-900 backdrop:bg-stone-900/40"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id={titleId} className="text-lg font-semibold tracking-tight">
          {assigning ? "Save screenshot" : "Take screenshot"}
        </h2>
        <button type="button" onClick={onClose} className={actionClass}>
          Close
        </button>
      </div>
      {src ? (
        <video
          ref={videoRef}
          src={src}
          controls
          playsInline
          onLoadedMetadata={onLoadedMetadata}
          className="w-full rounded-md bg-black"
          aria-label="Inspection video"
        />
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
      ) : (
        <button
          type="button"
          onClick={() => {
            void take();
          }}
          disabled={busy}
          className={primaryClass}
        >
          {busy ? "Taking screenshot…" : "Take screenshot"}
        </button>
      )}
      {error ? (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </dialog>
  );
}
