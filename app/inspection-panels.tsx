"use client";

import { useState } from "react";
import { ExtractionView } from "@/features/pdf-gemini/ui/extraction-view";
import { PdfToGemini } from "@/features/pdf-gemini/ui/pdf-to-gemini";
import type { CapturedExtraction } from "@/features/pdf-gemini/render-extraction";
import { clearResults, screenForResults } from "@/features/pdf-gemini/view-state";
import { VideoAudioCleanup } from "@/features/video-audio-cleanup/ui/video-audio-cleanup";

export function InspectionPanels() {
  const [videoReady, setVideoReady] = useState(false);
  const [captured, setCaptured] = useState<CapturedExtraction | null>(null);
  const screen = screenForResults(captured);

  return (
    <>
      <div
        hidden={screen.screen === "results"}
        className="grid grid-cols-1 overflow-hidden rounded-md border border-stone-200 bg-white md:grid-cols-2"
      >
        <section className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
          <h2 className="text-lg font-semibold tracking-tight">
            Inspection video
          </h2>
          <VideoAudioCleanup onReady={setVideoReady} />
        </section>
        <section className="flex min-w-0 flex-col gap-4 border-t border-stone-200 p-4 sm:p-6 md:border-t-0 md:border-l">
          <h2 className="text-lg font-semibold tracking-tight">
            Inspection PDF
          </h2>
          <PdfToGemini videoReady={videoReady} onCaptured={setCaptured} />
        </section>
      </div>
      {screen.screen === "results" ? (
        <ExtractionView
          captured={screen.results}
          onBack={() => setCaptured(clearResults())}
          onChange={setCaptured}
        />
      ) : null}
    </>
  );
}
