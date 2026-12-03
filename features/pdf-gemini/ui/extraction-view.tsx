"use client";

import dynamic from "next/dynamic";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { applyCrop, removeImage, type ImageGroup } from "../apply-crop";
import { detailCaption, detailComponentChoices } from "../detail-links";
import type { Box } from "../parse-extraction";
import {
  captureCrop,
  type CapturedExtraction,
  type CapturedImage,
  type PdfSource,
} from "../render-extraction";
import { renderScale } from "../render-scale";
import { withSourceName } from "../source-label";
import type { CropSelection } from "./crop-dialog";

const CropDialog = dynamic(
  () => import("./crop-dialog").then((mod) => mod.CropDialog),
  { ssr: false },
);

type ShownImage = CapturedImage & { url: string };

type CropTarget =
  | { mode: "add" }
  | { mode: "replace"; group: ImageGroup; index: number };

function withUrls(items: CapturedImage[]): ShownImage[] {
  return items.map((item) => ({
    ...item,
    url: URL.createObjectURL(item.blob),
  }));
}

function withFile(sources: PdfSource[], item: ShownImage, label: string): string {
  return withSourceName(label, sources[item.sourceIndex]?.name, sources.length);
}

export function ExtractionView({
  captured,
  onBack,
  onChange,
  onFinalise,
}: {
  captured: CapturedExtraction;
  onBack: () => void;
  onChange: (captured: CapturedExtraction) => void;
  onFinalise: () => void;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const [target, setTarget] = useState<CropTarget | null>(null);
  const images = useMemo(
    () => ({
      floorplans: withUrls(captured.floorplans),
      drawings: withUrls(captured.drawings),
      details: withUrls(captured.details),
    }),
    [captured],
  );

  useEffect(() => {
    backRef.current?.focus();
  }, []);

  useEffect(() => {
    const urls = [
      ...images.floorplans,
      ...images.drawings,
      ...images.details,
    ].map((item) => item.url);
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [images]);

  const initial = target ? initialCrop(captured, target) : null;

  async function confirm(selection: CropSelection) {
    if (!target) {
      return;
    }
    const source = captured.sources[selection.sourceIndex];
    if (!source) {
      throw new Error("Could not capture this page.");
    }
    const group =
      target.mode === "replace" ? target.group : (selection.group ?? "drawings");
    const blob = await captureCrop(
      source.data,
      selection.page,
      selection.box,
      renderScale(group),
    );
    const image: CapturedImage = {
      sourceIndex: selection.sourceIndex,
      page: selection.page,
      box: selection.box,
      blob,
      name: selection.name,
      components: selection.components,
    };
    onChange(
      target.mode === "add"
        ? applyCrop(captured, {
            mode: "add",
            group: selection.group ?? "drawings",
            image,
          })
        : applyCrop(captured, {
            mode: "replace",
            group: target.group,
            index: target.index,
            image,
          }),
    );
    setTarget(null);
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          Extraction
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTarget({ mode: "add" })}
            className="h-10 rounded-md bg-emerald-800 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            Add Component
          </button>
          <button
            type="button"
            onClick={onFinalise}
            className="h-10 rounded-md bg-emerald-800 px-4 text-sm font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            Finalise
          </button>
          <button
            ref={backRef}
            type="button"
            onClick={onBack}
            className="h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
          >
            Back
          </button>
        </div>
      </div>
      {captured.notes.length > 0 ? (
        <ul className="flex flex-col gap-1 text-sm text-stone-600">
          {captured.notes.map((note, index) => (
            <li key={`${note}-${index}`}>{note}</li>
          ))}
        </ul>
      ) : null}
      <ImageGroup
        title="Floorplans"
        items={images.floorplans}
        sources={captured.sources}
        label={(item) => `Page ${item.page}`}
        onAdjust={(index) =>
          setTarget({ mode: "replace", group: "floorplans", index })
        }
        onDelete={(index) => onChange(removeImage(captured, "floorplans", index))}
      />
      <ImageGroup
        title="Component drawings"
        items={images.drawings}
        sources={captured.sources}
        label={(item) => `${item.name ?? "Component"}, page ${item.page}`}
        onAdjust={(index) =>
          setTarget({ mode: "replace", group: "drawings", index })
        }
        onDelete={(index) => onChange(removeImage(captured, "drawings", index))}
      />
      <ImageGroup
        title="Component details"
        items={images.details}
        sources={captured.sources}
        label={(item) => detailCaption(item.components, item.page)}
        onAdjust={(index) =>
          setTarget({ mode: "replace", group: "details", index })
        }
        onDelete={(index) => onChange(removeImage(captured, "details", index))}
      />
      {target && initial ? (
        <CropDialog
          key={cropKey(target)}
          sources={captured.sources}
          mode={target.mode}
          initial={initial}
          componentChoices={detailComponentChoices(
            captured.drawings,
            linkedComponents(captured, target),
          )}
          initialComponents={linkedComponents(captured, target)}
          linksDetails={target.mode === "replace" && target.group === "details"}
          onClose={() => setTarget(null)}
          onConfirm={confirm}
        />
      ) : null}
    </section>
  );
}

function linkedComponents(
  captured: CapturedExtraction,
  target: CropTarget,
): string[] {
  if (target.mode !== "replace" || target.group !== "details") {
    return [];
  }
  return captured.details[target.index]?.components ?? [];
}

function cropKey(target: CropTarget): string {
  if (target.mode === "add") {
    return "add";
  }
  return `${target.group}-${target.index}`;
}

function initialCrop(
  captured: CapturedExtraction,
  target: CropTarget,
): { sourceIndex: number; page: number; box: Box | null } {
  if (target.mode === "add") {
    return { sourceIndex: 0, page: 1, box: null };
  }
  const item = captured[target.group][target.index];
  if (!item) {
    return { sourceIndex: 0, page: 1, box: null };
  }
  return { sourceIndex: item.sourceIndex, page: item.page, box: item.box };
}

function ImageGroup({
  title,
  items,
  sources,
  label,
  onAdjust,
  onDelete,
}: {
  title: string;
  items: ShownImage[];
  sources: PdfSource[];
  label: (item: ShownImage) => string;
  onAdjust: (index: number) => void;
  onDelete: (index: number) => void;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-base font-semibold text-stone-900">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-stone-600">None.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item, index) => {
            const caption = withFile(sources, item, label(item));
            return (
              <li key={item.url} className="flex flex-col gap-2">
                <p className="text-sm font-medium text-stone-800">{caption}</p>
                {/* Blob URLs cannot go through the image optimizer. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.url}
                  alt={caption}
                  className="max-w-full rounded-md border border-stone-200 bg-white"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => onAdjust(index)}
                    className="h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                  >
                    Adjust image
                    <span className="sr-only"> {caption}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(index)}
                    className="h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
                  >
                    Delete
                    <span className="sr-only"> {caption}</span>
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
