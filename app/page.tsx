import { PdfToGemini } from "@/features/pdf-gemini/ui/pdf-to-gemini";
import { VideoAudioCleanup } from "@/features/video-audio-cleanup/ui/video-audio-cleanup";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-white font-sans text-stone-900">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Inspection tool</h1>
        <div className="grid grid-cols-1 overflow-hidden rounded-md border border-stone-200 bg-white md:grid-cols-2">
          <section className="flex min-w-0 flex-col gap-4 p-4 sm:p-6">
            <h2 className="text-lg font-semibold tracking-tight">
              Inspection video
            </h2>
            <VideoAudioCleanup />
          </section>
          <section className="flex min-w-0 flex-col gap-4 border-t border-stone-200 p-4 sm:p-6 md:border-t-0 md:border-l">
            <h2 className="text-lg font-semibold tracking-tight">
              Inspection PDF
            </h2>
            <PdfToGemini />
          </section>
        </div>
      </main>
    </div>
  );
}
