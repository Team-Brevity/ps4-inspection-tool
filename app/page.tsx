import { PdfToGemini } from "@/features/pdf-gemini/ui/pdf-to-gemini";
import { VideoAudioCleanup } from "@/features/video-audio-cleanup/ui/video-audio-cleanup";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 font-sans text-zinc-950 dark:bg-black dark:text-zinc-50">
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Inspection video
          </h1>
          <p className="max-w-2xl text-base text-zinc-600 dark:text-zinc-400">
            Upload a video. The browser cleans its audio, writes that audio
            back onto the picture, and checks whether the picture is blurry.
          </p>
        </header>
        <VideoAudioCleanup />
        <section className="flex flex-col gap-4 border-t border-zinc-200 pt-8 dark:border-zinc-800">
          <h2 className="text-xl font-semibold tracking-tight">
            Inspection PDF
          </h2>
          <p className="max-w-2xl text-base text-zinc-600 dark:text-zinc-400">
            Upload a PDF. The server sends that file to Gemini.
          </p>
          <PdfToGemini />
        </section>
      </main>
    </div>
  );
}
