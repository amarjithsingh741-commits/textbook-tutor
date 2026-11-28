import { GoogleGenAI } from "@google/genai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  throw new Error("GEMINI_API_KEY is not set.");
}

const ai = new GoogleGenAI({ apiKey });

for await (const model of await ai.models.list()) {
  if (model.supportedActions?.includes("generateContent")) {
    console.log(model.name);
  }
}
