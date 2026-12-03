import { analysisContents, sdkThinkingLevel } from "./analysis-contents";
import type { AnalysisPiece } from "./analysis-pieces";
import {
  GeminiRequestError,
  settingsForVideo,
  type VideoGeminiConfig,
} from "./gemini-config";

type GenerateResult = { text?: string };

type Generate = (params: {
  model: string;
  contents: ReturnType<typeof analysisContents>;
  config: {
    systemInstruction: string;
    thinkingConfig: { thinkingLevel: ReturnType<typeof sdkThinkingLevel> };
  };
}) => Promise<GenerateResult>;

export async function sendVideoAnalysis(
  input: {
    blurry: boolean;
    pieces: readonly AnalysisPiece[];
    systemPrompt: string;
  },
  deps: { config: VideoGeminiConfig; generate: Generate },
): Promise<string> {
  const prompt = input.systemPrompt.trim();
  if (!prompt) {
    throw new GeminiRequestError(
      "Write the system prompt in prompts/video-analysis.md.",
      500,
    );
  }
  const settings = settingsForVideo(deps.config, input.blurry);
  const response = await deps.generate({
    model: settings.model,
    contents: analysisContents(input.pieces, settings.mediaResolution),
    config: {
      systemInstruction: prompt,
      thinkingConfig: { thinkingLevel: sdkThinkingLevel(settings.thinkingLevel) },
    },
  });
  const text = response.text?.trim() ?? "";
  if (!text) {
    throw new GeminiRequestError("Gemini returned no text.", 502);
  }
  return text;
}
