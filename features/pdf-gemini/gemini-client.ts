import { GoogleGenAI } from "@google/genai";
import type { GeminiAccess } from "./gemini-config";

export function createGenAI(access: GeminiAccess, timeout: number) {
  return new GoogleGenAI({
    apiKey: access.apiKey,
    apiVersion: access.apiVersion,
    httpOptions: { baseUrl: access.apiBase, timeout },
  });
}
