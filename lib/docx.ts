import { Document, Packer, Paragraph, TextRun } from "docx";

export async function createDocxFromText(text: string) {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map(
      (paragraph) =>
        new Paragraph({
          children: [new TextRun(paragraph)],
          spacing: { after: 200 },
        }),
    );

  const doc = new Document({
    sections: [
      {
        children: paragraphs.length > 0 ? paragraphs : [new Paragraph("")],
      },
    ],
  });

  return Packer.toBuffer(doc);
}

export function sanitizeDocxFileName(baseName: string) {
  return baseName.replace(/[^a-zA-Z0-9-_]/g, "_");
}
