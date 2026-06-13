import type { OllamaGenerateResult, OllamaStatus } from "../types";

export async function loadOllamaStatus(baseUrl: string): Promise<OllamaStatus> {
  const query = new URLSearchParams({ baseUrl });
  const response = await fetch(`/api/ollama/status?${query}`);

  if (!response.ok) {
    throw new Error(`Ollama status failed with ${response.status}`);
  }

  return (await response.json()) as OllamaStatus;
}

export async function generateOllamaText({
  baseUrl,
  model,
  prompt
}: {
  baseUrl: string;
  model: string;
  prompt: string;
}): Promise<OllamaGenerateResult> {
  const response = await fetch("/api/ollama/generate", {
    method: "POST",
    headers: {
      "content-type": "application/json"
    },
    body: JSON.stringify({ baseUrl, model, prompt })
  });

  if (!response.ok) {
    throw new Error(`Ollama generation failed with ${response.status}`);
  }

  return (await response.json()) as OllamaGenerateResult;
}
