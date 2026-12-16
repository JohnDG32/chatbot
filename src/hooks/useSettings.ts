import { useEffect, useState } from "react";
import type { GenerationOptions } from "@/lib/chatHistory";

function readBooleanSetting(key: string, defaultValue: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return defaultValue;
    const parsed = JSON.parse(saved);
    return typeof parsed === "boolean" ? parsed : defaultValue;
  } catch {
    return defaultValue;
  }
}

function readStringSetting(key: string, defaultValue = ""): string {
  try {
    const saved = localStorage.getItem(key);
    if (saved === null) return defaultValue;
    const parsed = JSON.parse(saved);
    return typeof parsed === "string" ? parsed : defaultValue;
  } catch {
    // Backward-compat if a plain string was stored
    try {
      const raw = localStorage.getItem(key);
      return raw ?? defaultValue;
    } catch {
      return defaultValue;
    }
  }
}

function asFiniteNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const n = Number(value);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function sanitizeGenerationOptions(input: unknown): GenerationOptions {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const r = input as Record<string, unknown>;
  const options: GenerationOptions = {};

  const temperature = asFiniteNumber(r.temperature);
  const topP = asFiniteNumber(r.topP ?? r.top_p);
  const topK = asFiniteNumber(r.topK ?? r.top_k);
  const numCtx = asFiniteNumber(r.numCtx ?? r.num_ctx);
  const seed = asFiniteNumber(r.seed);
  const repeatPenalty = asFiniteNumber(r.repeatPenalty ?? r.repeat_penalty);

  if (temperature !== undefined) options.temperature = temperature;
  if (topP !== undefined) options.topP = topP;
  if (topK !== undefined) options.topK = Math.trunc(topK);
  if (numCtx !== undefined) options.numCtx = Math.trunc(numCtx);
  if (seed !== undefined) options.seed = Math.trunc(seed);
  if (repeatPenalty !== undefined) options.repeatPenalty = repeatPenalty;

  return options;
}

function readGenerationOptionsSetting(key: string): GenerationOptions {
  try {
    const saved = localStorage.getItem(key);
    if (!saved) return {};
    return sanitizeGenerationOptions(JSON.parse(saved));
  } catch {
    return {};
  }
}

export function useSettings() {
  const [thinkingMode, setThinkingMode] = useState(() =>
    readBooleanSetting("thinkingMode", false)
  );
  const [streamingMode, setStreamingMode] = useState(() =>
    readBooleanSetting("streamingMode", true)
  );
  const [globalSystemPrompt, setGlobalSystemPrompt] = useState(() =>
    readStringSetting("globalSystemPrompt", "")
  );
  const [globalGenerationOptions, setGlobalGenerationOptions] = useState<GenerationOptions>(() =>
    readGenerationOptionsSetting("globalGenerationOptions")
  );

  // Save settings to localStorage
  useEffect(() => {
    localStorage.setItem("thinkingMode", JSON.stringify(thinkingMode));
  }, [thinkingMode]);

  useEffect(() => {
    localStorage.setItem("streamingMode", JSON.stringify(streamingMode));
  }, [streamingMode]);

  useEffect(() => {
    localStorage.setItem("globalSystemPrompt", JSON.stringify(globalSystemPrompt));
  }, [globalSystemPrompt]);

  useEffect(() => {
    localStorage.setItem("globalGenerationOptions", JSON.stringify(globalGenerationOptions));
  }, [globalGenerationOptions]);

  return {
    thinkingMode,
    setThinkingMode,
    streamingMode,
    setStreamingMode,
    globalSystemPrompt,
    setGlobalSystemPrompt,
    globalGenerationOptions,
    setGlobalGenerationOptions,
  };
}