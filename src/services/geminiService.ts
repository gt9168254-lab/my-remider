import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function parseReminder(input: string) {
  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: `Parse this reminder request into a JSON object: "${input}". 
    Current time is: ${new Date().toISOString()}.
    If no year is specified, assume the current or next occurrence.`,
    config: {
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          notes: { type: Type.STRING },
          dueDate: { type: Type.STRING, description: "ISO 8601 date string" },
          dueTime: { type: Type.STRING, description: "24h format HH:mm" },
          repeat: { 
            type: Type.STRING, 
            enum: ["none", "daily", "weekly", "monthly"] 
          }
        },
        required: ["title", "dueDate", "dueTime", "repeat"]
      }
    }
  });

  try {
    return JSON.parse(response.text);
  } catch (e) {
    console.error("Failed to parse Gemini response", e);
    return null;
  }
}

export async function getMindfulInsights(reminders: any[], completionRate: number) {
  const prompt = `
    User has a completion rate of ${completionRate}%.
    Upcoming reminders: ${JSON.stringify(reminders.slice(0, 5).map(r => ({ title: r.title, due: r.due_date })))}.
    Provide a short, encouraging "Mindful Insight" (max 2 sentences) about their productivity pattern or a suggestion for better timing.
  `;

  const response = await ai.models.generateContent({
    model: "gemini-3-flash-preview",
    contents: prompt,
  });

  return response.text;
}
