"use client";

import { useEffect, useId, useMemo, useRef } from "react";
import type { CapturedExtraction, CapturedImage } from "../render-extraction";

type ShownImage = CapturedImage & { url: string };

function withUrls(items: CapturedImage[]): ShownImage[] {
  return items.map((item) => ({
    ...item,
    url: URL.createObjectURL(item.blob),
  }));
}

export function ExtractionView({
  captured,
  onBack,
}: {
  captured: CapturedExtraction;
  onBack: () => void;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  const headingId = useId();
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

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-8">
      <div className="flex items-center justify-between gap-4">
        <h2 id={headingId} className="text-lg font-semibold tracking-tight">
          Extraction
        </h2>
        <button
          ref={backRef}
          type="button"
          onClick={onBack}
          className="h-10 rounded-md border border-stone-300 bg-white px-4 text-sm font-medium text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-800"
        >
          Back
        </button>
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
        label={(item) => `Page ${item.page}`}
      />
      <ImageGroup
        title="Component drawings"
        items={images.drawings}
        label={(item) => `${item.name ?? "Component"}, page ${item.page}`}
      />
      <ImageGroup
        title="Component details"
        items={images.details}
        label={(item) => `Page ${item.page}`}
      />
    </section>
  );
}

function ImageGroup({
  title,
  items,
  label,
}: {
  title: string;
  items: ShownImage[];
  label: (item: ShownImage) => string;
}) {
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-base font-semibold text-stone-900">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-stone-600">None.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {items.map((item) => {
            const caption = label(item);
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
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
