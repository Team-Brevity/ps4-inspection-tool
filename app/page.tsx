import { InspectionPanels } from "./inspection-panels";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col bg-white font-sans text-stone-900">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Inspection tool</h1>
        <InspectionPanels />
      </main>
    </div>
  );
}
