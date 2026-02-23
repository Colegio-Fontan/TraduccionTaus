import Groq from "groq-sdk";
import { splitIntoChunks } from "@/lib/text";

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

export async function translateToEnglish(sourceText: string) {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const chunks = splitIntoChunks(sourceText, 7000);
  const translatedChunks: string[] = [];

  for (const [index, chunk] of chunks.entries()) {
    const previousContext = translatedChunks.slice(-2).join("\n\n");

    const completion = await groq.chat.completions.create({
      model: MODEL,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content:
            "You are an expert academic translator. Translate Spanish content to English preserving meaning, tone, and technical terminology. Keep headings and list structure. Return only translated text.",
        },
        {
          role: "user",
          content: [
            `Chunk ${index + 1} of ${chunks.length}.`,
            previousContext
              ? `Previously translated context (for terminology consistency):\n${previousContext}`
              : "No previous context.",
            `Text to translate:\n${chunk}`,
          ].join("\n\n"),
        },
      ],
    });

    const translatedChunk = completion.choices[0]?.message?.content?.trim();
    if (!translatedChunk) {
      throw new Error(`Empty translation response for chunk ${index + 1}`);
    }
    translatedChunks.push(translatedChunk);
  }

  return translatedChunks.join("\n\n");
}
