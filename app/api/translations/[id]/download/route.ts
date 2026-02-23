import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth";
import { createDocxFromText, sanitizeDocxFileName } from "@/lib/docx";
import { prisma } from "@/lib/prisma";

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: Params) {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const translation = await prisma.translation.findFirst({
    where: {
      id,
      userId: session.userId,
      status: "COMPLETED",
      translatedText: { not: null },
    },
    select: {
      sourceFileName: true,
      translatedText: true,
    },
  });

  if (!translation?.translatedText) {
    return NextResponse.json({ error: "Translation not found" }, { status: 404 });
  }

  const buffer = await createDocxFromText(translation.translatedText);
  const baseName = translation.sourceFileName.replace(/\.docx$/i, "");
  const filename = `translated-${sanitizeDocxFileName(baseName)}.docx`;

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
