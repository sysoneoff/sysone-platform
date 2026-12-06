import { desktopDB, desktopConfirmUrl } from "@/lib/server/desktop-auth";
import {bindDesktop} from "@/tools/platform/desktop-auth.mjs";
import { NextResponse } from "next/server";
import {
  createGoogleAuthorizationRequest,
  encodeGoogleOAuthTransaction,
  GOOGLE_OAUTH_TRANSACTION_COOKIE,
  googleOAuthTransactionCookieOptions,
} from "@/lib/server/google-oauth";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (new URL(request.url).origin !== "https://sysone.top") {
    return NextResponse.redirect("https://sysone.top/api/auth/google", 302);
  }
  try {
    const {
      authorizationUrl,
      transaction,
    } = await createGoogleAuthorizationRequest(request);

    const desktop=new URL(request.url).searchParams.get('desktop');
    if(desktop!==null)await bindDesktop(desktopDB(),desktop,'google',transaction.state);
    const response = NextResponse.redirect(
      authorizationUrl,
      {
        status: 302,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );

    response.cookies.set(
      GOOGLE_OAUTH_TRANSACTION_COOKIE,
      encodeGoogleOAuthTransaction(transaction),
      googleOAuthTransactionCookieOptions(),
    );

    return response;
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "google_auth_unavailable",
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }
}