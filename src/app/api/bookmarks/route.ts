import { NextResponse } from "next/server";
import { isAuthenticated } from "@/lib/auth";
import {
  createBookmarkList,
  deleteBookmarkList,
  getBookmarksStore,
  removeBookmarkedArticle,
  renameBookmarkList,
  toggleArticleInList,
} from "@/lib/store";

export async function GET() {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(getBookmarksStore());
}

export async function POST(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as
    | {
        type: "list";
        name: string;
      }
    | {
        type: "toggle";
        listId: string;
        article: {
          articleId?: number;
          title: string;
          link: string;
          source: string;
          score?: number;
          summary?: string;
        };
      }
    | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (body.type === "list") {
    if (!body.name?.trim()) {
      return NextResponse.json({ error: "Name required" }, { status: 400 });
    }
    return NextResponse.json(createBookmarkList(body.name));
  }

  if (body.type === "toggle") {
    if (!body.listId || !body.article?.link) {
      return NextResponse.json({ error: "listId and article.link required" }, { status: 400 });
    }
    return NextResponse.json(toggleArticleInList(body.article, body.listId));
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function PATCH(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => null)) as { id?: string; name?: string } | null;
  if (!body?.id || !body.name?.trim()) {
    return NextResponse.json({ error: "id and name required" }, { status: 400 });
  }

  return NextResponse.json(renameBookmarkList(body.id, body.name));
}

export async function DELETE(req: Request) {
  if (!(await isAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const listId = searchParams.get("listId");
  const itemId = searchParams.get("itemId");

  if (listId) {
    return NextResponse.json(deleteBookmarkList(listId));
  }
  if (itemId) {
    return NextResponse.json(removeBookmarkedArticle(itemId));
  }

  return NextResponse.json({ error: "listId or itemId required" }, { status: 400 });
}
