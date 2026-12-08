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
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas font-sans text-ink">
      <main className="mx-auto flex w-full min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 py-3 sm:px-3 sm:py-4">
        <InspectionPanels mockAnalysis={mockAnalysis} />
      </main>
    </div>
  );
}
