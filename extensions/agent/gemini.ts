import { GoogleGenerativeAI } from '@google/generative-ai';

// Initialize the API with the key from Vite's environment variables
const apiKey = import.meta.env.VITE_AGENT_API_KEY;

if (!apiKey) {
  console.warn("Gemini API key (VITE_AGENT_API_KEY) is missing. Make sure it is set in .env.local");
}

const genAI = new GoogleGenerativeAI(apiKey || "");

/**
 * A simple abstraction to send a prompt to Gemini and get a text response.
 */
export async function askGemini(prompt: string, modelName: string = "gemini-1.5-flash"): Promise<string> {
  if (!apiKey) {
    return "Error: VITE_AGENT_API_KEY is not set in your .env.local file.";
  }

  try {
    const model = genAI.getGenerativeModel({ model: modelName });
    const result = await model.generateContent(prompt);
    return result.response.text();
  } catch (error: any) {
    console.error("Error communicating with Gemini:", error);
    return `Sorry, I ran into an error connecting to the AI: ${error?.message || "Unknown error"}`;
  }
}

