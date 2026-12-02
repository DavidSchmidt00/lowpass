import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { refinePreferenceProfile } from "@/lib/gemini";
import { getPreferences } from "@/lib/newscope";

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      currentProfile?: string;
      instruction?: string;
      mode?: "refine" | "compress";
    };

    const mode = body.mode === "compress" ? "compress" : "refine";
    const instruction = (body.instruction || "").trim();

    if (mode === "refine" && !instruction) {
      return NextResponse.json(
        { error: "Bitte gib eine Anweisung für die Profil-Anpassung an." },
        { status: 400 }
      );
    }

    let currentProfile =
      typeof body.currentProfile === "string" ? body.currentProfile.trim() : "";
    if (!currentProfile) {
      const prefs = await getPreferences().catch(() => null);
      currentProfile = prefs?.summary?.trim() || "";
    }

    const result = await refinePreferenceProfile(
      currentProfile,
      mode === "compress" ? undefined : instruction
    );

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Profil konnte nicht aktualisiert werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
