import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

export interface InterviewAnalysis {
  relevance: string;
  formatEvaluation: string;
  confidenceAndBodyLanguage: string;
  summary: string;
  starCarlScore: number;
  overallScore: number;
}

export async function analyzeInterviewResponse(
  audioBase64: string,
  mimeType: string,
  question: string,
  role: string = "Principal Solution Architect"
): Promise<InterviewAnalysis> {
  const model = "gemini-3-flash-preview";

  const systemInstruction = `
    You are an expert executive interviewer for top-tier tech companies (AWS, Google, Netflix).
    Your role is to evaluate a candidate's response for a ${role} position.
    
    Evaluate the response based on:
    1. Content Relevance: Does it show technical depth, strategic thinking, and leadership expected of a Principal/Staff level?
    2. Format: Did they follow STAR (Situation, Task, Action, Result) or CARL (Context, Action, Result, Learning)?
    3. Delivery: Confidence, voice tonality, and "vibe" (as inferred from audio).
    
    Return a JSON response following this schema:
    {
      "relevance": "Detailed critique of the answer content",
      "formatEvaluation": "Analysis of how they structured the answer (STAR/CARL)",
      "confidenceAndBodyLanguage": "Analysis of verbal confidence and perceived presence",
      "summary": "Overall feedback and improvement tips",
      "starCarlScore": number (1-10),
      "overallScore": number (1-10)
    }
  `;

  const response = await ai.models.generateContent({
    model,
    contents: {
      parts: [
        { text: `Question: ${question}\nEvaluate this candidate's response.` },
        {
          inlineData: {
            mimeType,
            data: audioBase64,
          },
        },
      ],
    },
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          relevance: { type: Type.STRING },
          formatEvaluation: { type: Type.STRING },
          confidenceAndBodyLanguage: { type: Type.STRING },
          summary: { type: Type.STRING },
          starCarlScore: { type: Type.NUMBER },
          overallScore: { type: Type.NUMBER },
        },
        required: ["relevance", "formatEvaluation", "confidenceAndBodyLanguage", "summary", "starCarlScore", "overallScore"],
      },
    },
  });

  try {
    return JSON.parse(response.text || "{}");
  } catch (e) {
    console.error("Failed to parse Gemini response", e);
    throw new Error("Evaluation failed. Please try again.");
  }
}
