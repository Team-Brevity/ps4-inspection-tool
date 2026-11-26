import { VideoAudioCleanup } from "@/features/video-audio-cleanup/ui/video-audio-cleanup";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-zinc-50 font-sans text-zinc-950 dark:bg-black dark:text-zinc-50">
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-6 py-10">
        <header className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">Video audio</h1>
          <p className="max-w-2xl text-base text-zinc-600 dark:text-zinc-400">
            Upload a video. Its audio is cleaned in the browser: high-pass,
            noise suppression, then light compression.
          </p>
        </header>
        <VideoAudioCleanup />
      </main>
    </div>
  );
}
