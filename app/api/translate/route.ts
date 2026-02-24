import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { countWords } from "@/lib/text";
import { translateDocxPreservingFormat } from "@/lib/ooxml-translate";

const MAX_FILE_BYTES = 12 * 1024 * 1024;

export async function POST(request: Request) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file" }, { status: 400 });
  }

  if (!file.name.toLowerCase().endsWith(".docx")) {
    return NextResponse.json({ error: "Only .docx files are supported" }, { status: 400 });
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json({ error: "File too large. Limit is 12MB." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const pendingTranslation = await prisma.translation.create({
    data: {
      sourceFileName: file.name,
      sourceText: "",
      sourceWordCount: 0,
      sourceDocx: new Uint8Array(buffer),
      status: "PENDING",
      userId: session.userId,
    },
    select: { id: true },
  });

  try {
    const { sourceText, translatedText, translatedBuffer } = await translateDocxPreservingFormat(buffer);
    if (!sourceText || sourceText.length < 20) {
      throw new Error("The document has insufficient text content.");
    }

    const sourceWordCount = countWords(sourceText);
    const translatedWordCount = countWords(translatedText);

    await prisma.translation.update({
      where: { id: pendingTranslation.id },
      data: {
        sourceText,
        sourceWordCount,
        translatedText,
        translatedWordCount,
        translatedDocx: new Uint8Array(translatedBuffer),
        status: "COMPLETED",
      },
    });

    return NextResponse.json({
      translationId: pendingTranslation.id,
      sourceWordCount,
      translatedWordCount,
    });
  } catch (error) {
    await prisma.translation.update({
      where: { id: pendingTranslation.id },
      data: {
        status: "FAILED",
        sourceText: "",
        sourceWordCount: 0,
        errorMessage: error instanceof Error ? error.message : "Unexpected translation error",
      },
    });

    return NextResponse.json(
      {
        error: "Translation failed.",
        detail: error instanceof Error ? error.message : "Unexpected translation error",
      },
      { status: 500 },
    );
  }
}
