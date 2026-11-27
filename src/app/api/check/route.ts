import { NextRequest, NextResponse } from "next/server";
import { isRequestAuthorized } from "@/lib/auth";
import { runListingsCheck } from "@/lib/scrapers/runner";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!(await isRequestAuthorized(req))) {
    return NextResponse.json({ error: "Требуется PIN-код" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    listingId?: string;
    dispatchGithub?: boolean;
  };

  let githubDispatched = false;
  const ghToken = process.env.GITHUB_WORKFLOW_TOKEN?.trim();
  const ghRepo = process.env.GITHUB_REPO?.trim();

  if (body.dispatchGithub && ghToken && ghRepo) {
    const ghRes = await fetch(
      `https://api.github.com/repos/${ghRepo}/actions/workflows/check-stock.yml/dispatches`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ref: "main" }),
      }
    ).catch(() => null);

    githubDispatched = Boolean(ghRes?.ok);
  }

  const summary = await runListingsCheck({
    listingId: body.listingId,
  });

  return NextResponse.json({
    ok: true,
    summary,
    githubDispatched,
  });
}
