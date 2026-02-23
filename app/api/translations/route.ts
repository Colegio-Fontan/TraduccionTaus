import { NextResponse } from "next/server";
import { getSessionFromCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const session = await getSessionFromCookie();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const translations = await prisma.translation.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      sourceFileName: true,
      status: true,
      sourceWordCount: true,
      translatedWordCount: true,
      createdAt: true,
      errorMessage: true,
    },
  });

  return NextResponse.json({ translations });
}
