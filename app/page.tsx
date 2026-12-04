import { readFileSync } from "node:fs";
import { join } from "node:path";
import { testAnalysisText } from "@/features/pdf-gemini/test-analysis";
import { InspectionPanels } from "./inspection-panels";

// REMOVE before publishing. Loads mock-data.json only when APP_ENV is test.
function mockAnalysisText(): string | null {
  return testAnalysisText(process.env.APP_ENV, () =>
    readFileSync(join(process.cwd(), "mock-data.json"), "utf8"),
  );
}

export default function Home() {
  const mockAnalysis = mockAnalysisText();
  return (
    <div className="flex flex-1 flex-col bg-white font-sans text-stone-900">
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-2xl font-semibold tracking-tight">Inspection tool</h1>
        <InspectionPanels mockAnalysis={mockAnalysis} />
      </main>
    </div>
  );
}
