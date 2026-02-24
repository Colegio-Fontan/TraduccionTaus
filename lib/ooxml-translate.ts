import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import Groq from "groq-sdk";
import JSZip from "jszip";

type ParagraphSegment = {
  id: number;
  text: string;
  textNodes: Element[];
  sourceLengths: number[];
};

type TranslationChunk = {
  paragraphIds: number[];
  text: string;
  vector: number[];
};

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
});

const MODEL = process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

function markerFor(paragraphId: number) {
  return `<<<P${paragraphId}>>>`;
}

function tokenize(text: string) {
  return (text.toLowerCase().match(/[a-z0-9áéíóúñü]+/gi) ?? []).filter(Boolean);
}

function hashToken(token: string, dimensions: number) {
  let hash = 0;
  for (let i = 0; i < token.length; i += 1) {
    hash = (hash * 31 + token.charCodeAt(i)) >>> 0;
  }
  return hash % dimensions;
}

function vectorizeText(text: string, dimensions = 256) {
  const vector = new Array<number>(dimensions).fill(0);
  for (const token of tokenize(text)) {
    const idx = hashToken(token, dimensions);
    vector[idx] += 1;
  }

  const norm = Math.sqrt(vector.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) {
    return vector;
  }
  return vector.map((value) => value / norm);
}

function cosineSimilarity(a: number[], b: number[]) {
  let dot = 0;
  const length = Math.min(a.length, b.length);
  for (let i = 0; i < length; i += 1) {
    dot += a[i] * b[i];
  }
  return dot;
}

function collectTextNodes(element: Element) {
  const nodes: Element[] = [];
  const children = element.getElementsByTagName("w:t");
  for (let i = 0; i < children.length; i += 1) {
    nodes.push(children.item(i) as Element);
  }
  return nodes;
}

function getDocParagraphSegments(xml: string, paragraphStartId: number) {
  const parser = new DOMParser();
  const document = parser.parseFromString(xml, "application/xml");
  const paragraphs = document.getElementsByTagName("w:p");
  const segments: ParagraphSegment[] = [];
  let currentId = paragraphStartId;

  for (let i = 0; i < paragraphs.length; i += 1) {
    const paragraph = paragraphs.item(i) as Element;
    const textNodes = collectTextNodes(paragraph);
    if (textNodes.length === 0) {
      continue;
    }

    const texts = textNodes.map((node) => node.textContent ?? "");
    const text = texts.join("").trim();
    if (!text) {
      continue;
    }

    segments.push({
      id: currentId,
      text,
      textNodes,
      sourceLengths: texts.map((item) => item.length || 1),
    });
    currentId += 1;
  }

  return {
    document,
    serializer: new XMLSerializer(),
    segments,
    nextParagraphId: currentId,
  };
}

function splitByRatios(text: string, sourceLengths: number[]) {
  const chars = Array.from(text);
  if (sourceLengths.length <= 1) {
    return [text];
  }

  const totalSourceLength = sourceLengths.reduce((acc, length) => acc + length, 0) || 1;
  const parts: string[] = [];
  let offset = 0;

  for (let i = 0; i < sourceLengths.length; i += 1) {
    if (i === sourceLengths.length - 1) {
      parts.push(chars.slice(offset).join(""));
      break;
    }

    const ratio = sourceLengths[i] / totalSourceLength;
    const targetSize = Math.max(0, Math.round(chars.length * ratio));
    const slice = chars.slice(offset, offset + targetSize).join("");
    parts.push(slice);
    offset += targetSize;
  }

  return parts;
}

function setTextNodeContent(node: Element, text: string) {
  node.textContent = text;
  const hasOuterSpaces = /^\s|\s$/.test(text);
  if (hasOuterSpaces) {
    node.setAttribute("xml:space", "preserve");
  } else {
    node.removeAttribute("xml:space");
  }
}

function buildChunks(segments: ParagraphSegment[], maxChars = 4500) {
  const chunks: TranslationChunk[] = [];
  let paragraphIds: number[] = [];
  let assembled = "";

  for (const segment of segments) {
    const block = `${markerFor(segment.id)}\n${segment.text}\n`;
    const candidate = assembled ? `${assembled}\n${block}` : block;
    if (candidate.length > maxChars && assembled) {
      chunks.push({
        paragraphIds,
        text: assembled,
        vector: vectorizeText(assembled),
      });
      paragraphIds = [segment.id];
      assembled = block;
    } else {
      paragraphIds.push(segment.id);
      assembled = candidate;
    }
  }

  if (assembled && paragraphIds.length > 0) {
    chunks.push({
      paragraphIds,
      text: assembled,
      vector: vectorizeText(assembled),
    });
  }

  return chunks;
}

function parseChunkByMarkers(
  translatedChunk: string,
  paragraphIds: number[],
  fallbackById: Map<number, string>,
) {
  const result = new Map<number, string>();
  const pattern = /<<<P(\d+)>>>\s*([\s\S]*?)(?=<<<P\d+>>>|$)/g;
  let match: RegExpExecArray | null;

  while (true) {
    match = pattern.exec(translatedChunk);
    if (!match) {
      break;
    }
    const paragraphId = Number(match[1]);
    if (!Number.isFinite(paragraphId)) {
      continue;
    }
    const translated = match[2].trim();
    if (translated) {
      result.set(paragraphId, translated);
    }
  }

  for (const paragraphId of paragraphIds) {
    if (!result.has(paragraphId)) {
      result.set(paragraphId, fallbackById.get(paragraphId) ?? "");
    }
  }

  return result;
}

async function translateChunksWithContext(chunks: TranslationChunk[]) {
  if (!process.env.GROQ_API_KEY) {
    throw new Error("GROQ_API_KEY is not configured");
  }

  const translations: string[] = [];

  for (let i = 0; i < chunks.length; i += 1) {
    const chunk = chunks[i];
    const similarPrevious = chunks
      .slice(0, i)
      .map((candidate, index) => ({
        index,
        score: cosineSimilarity(chunk.vector, candidate.vector),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map(({ index }) => translations[index])
      .filter(Boolean);

    const sequentialContext = translations.slice(Math.max(0, i - 2), i);

    const completion = await groq.chat.completions.create({
      model: MODEL,
      temperature: 0.1,
      messages: [
        {
          role: "system",
          content:
            "You translate Spanish academic content to English. Keep semantic meaning and terminology coherence. Keep all paragraph markers exactly as-is, for example <<<P12>>>. Do not remove, rename, or reorder markers. Return only translated text with markers.",
        },
        {
          role: "user",
          content: [
            `Chunk ${i + 1} of ${chunks.length}.`,
            sequentialContext.length > 0
              ? `Sequential context from previous translated chunks:\n${sequentialContext.join("\n\n")}`
              : "No sequential context yet.",
            similarPrevious.length > 0
              ? `Semantically similar translated chunks for term consistency:\n${similarPrevious.join("\n\n")}`
              : "No semantic context yet.",
            `Translate this chunk and preserve all markers exactly:\n${chunk.text}`,
          ].join("\n\n"),
        },
      ],
    });

    const translatedChunk = completion.choices[0]?.message?.content?.trim();
    if (!translatedChunk) {
      throw new Error(`Empty translation response for chunk ${i + 1}`);
    }
    translations.push(translatedChunk);
  }

  return translations;
}

export async function translateDocxPreservingFormat(buffer: Buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const candidateXmlFiles = Object.keys(zip.files).filter((filePath) =>
    /^word\/(document|header\d+|footer\d+|footnotes|endnotes)\.xml$/i.test(filePath),
  );

  const xmlDocs: {
    filePath: string;
    document: Document;
    serializer: XMLSerializer;
    segments: ParagraphSegment[];
  }[] = [];

  let nextParagraphId = 1;
  for (const filePath of candidateXmlFiles) {
    const xml = await zip.file(filePath)?.async("text");
    if (!xml) {
      continue;
    }

    const parsed = getDocParagraphSegments(xml, nextParagraphId);
    nextParagraphId = parsed.nextParagraphId;
    xmlDocs.push({
      filePath,
      document: parsed.document,
      serializer: parsed.serializer,
      segments: parsed.segments,
    });
  }

  const allSegments = xmlDocs.flatMap((entry) => entry.segments);
  if (allSegments.length === 0) {
    throw new Error("No translatable text was found in the .docx structure");
  }

  const sourceById = new Map(allSegments.map((segment) => [segment.id, segment.text]));
  const chunks = buildChunks(allSegments);
  const translatedChunks = await translateChunksWithContext(chunks);

  const translatedById = new Map<number, string>();
  for (let i = 0; i < chunks.length; i += 1) {
    const parsed = parseChunkByMarkers(translatedChunks[i], chunks[i].paragraphIds, sourceById);
    for (const [paragraphId, translatedParagraph] of parsed.entries()) {
      translatedById.set(paragraphId, translatedParagraph);
    }
  }

  for (const xmlDoc of xmlDocs) {
    for (const segment of xmlDoc.segments) {
      const translatedParagraph = translatedById.get(segment.id) ?? segment.text;
      const distributedText = splitByRatios(translatedParagraph, segment.sourceLengths);
      for (let i = 0; i < segment.textNodes.length; i += 1) {
        setTextNodeContent(segment.textNodes[i], distributedText[i] ?? "");
      }
    }

    const serialized = xmlDoc.serializer.serializeToString(xmlDoc.document);
    zip.file(xmlDoc.filePath, serialized);
  }

  const translatedBuffer = await zip.generateAsync({ type: "nodebuffer" });
  const sourceText = allSegments.map((segment) => segment.text).join("\n\n");
  const translatedText = allSegments
    .map((segment) => translatedById.get(segment.id) ?? segment.text)
    .join("\n\n");

  return {
    sourceText,
    translatedText,
    translatedBuffer,
  };
}
