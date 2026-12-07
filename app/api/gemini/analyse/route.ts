import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { readAnalyseForm } from "@/features/pdf-gemini/analyse-request";
import { analysisPieces } from "@/features/pdf-gemini/analysis-pieces";
import { geminiErrorText, geminiHttpStatus, withBackoff } from "@/features/pdf-gemini/gemini-backoff";
import { createGenAI } from "@/features/pdf-gemini/gemini-client";
import {
  GeminiRequestError,
  readVideoGeminiConfig,
} from "@/features/pdf-gemini/gemini-config";
import { sendVideoAnalysis } from "@/features/pdf-gemini/send-video";

export const maxDuration = 300;

const TIMEOUT_MS = 300_000;

export async function POST(request: Request) {
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "Expected an analysis request." }, { status: 400 });
  }

  const parsed = await readAnalyseForm(form);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const config = readVideoGeminiConfig();
    const ai = createGenAI(config, TIMEOUT_MS);
    const systemPrompt = await readSystemPrompt();
    const text = await withBackoff(async () => {
      const current = await ai.files.get({ name: parsed.request.name });
      if (current.state === "FAILED") {
        throw new GeminiRequestError(
          current.error?.message || "The video failed to process.",
          409,
        );
      }
      if (current.state !== "ACTIVE" || !current.uri || !current.mimeType) {
        throw new GeminiRequestError("The video is still processing.", 409);
      }
      return sendVideoAnalysis(
        {
          blurry: parsed.request.blurry,
          systemPrompt,
          pieces: analysisPieces({
            video: { uri: current.uri, mimeType: current.mimeType },
            floorplans: parsed.request.floorplans,
            drawings: parsed.request.drawings,
            details: parsed.request.details,
            component: parsed.request.component,
          }),
        },
        {
          config,
          generate: (params) => ai.models.generateContent(params),
        },
      );
    });
    return Response.json({ text });
  } catch (caught) {
    const accessKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    return Response.json(
      { error: geminiErrorText(caught, "Could not analyse this video.", accessKey) },
      { status: geminiHttpStatus(caught) },
    );
  }
}

async function readSystemPrompt() {
  try {
    return await readFile(
      join(process.cwd(), "prompts", "video-analysis.md"),
      "utf8",
    );
  } catch {
    throw new GeminiRequestError(
      "Write the system prompt in prompts/video-analysis.md.",
      500,
    );
  }
}
