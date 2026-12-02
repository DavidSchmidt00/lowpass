import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import { searchRssHubCatalog } from "@/lib/rsshub";

export async function GET(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const query = searchParams.get("q") || "";
    const category = searchParams.get("category") || "all";
    const limit = Number(searchParams.get("limit") || "40");
    const refresh = searchParams.get("refresh") === "1";

    const result = await searchRssHubCatalog({
      query,
      category,
      limit: Number.isFinite(limit) ? limit : 40,
      refresh,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "RSSHub Katalog konnte nicht geladen werden.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
