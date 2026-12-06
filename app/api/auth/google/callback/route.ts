import { desktopDB, desktopConfirmUrl } from "@/lib/server/desktop-auth";
import {completeDesktop} from "@/tools/platform/desktop-auth.mjs";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import {
  decodeGoogleOAuthTransaction,
  exchangeGoogleAuthorizationCode,
  getGoogleUserProfile,
  GOOGLE_OAUTH_TRANSACTION_COOKIE,
  googleOAuthTransactionCookieOptions,
  isValidGoogleOAuthState,
} from "@/lib/server/google-oauth";

import {
  createUserWithIdentity,
  getUserByIdentity,
} from "@/lib/server/user-identities";

import {
  createUserSession,
  USER_SESSION_COOKIE,
  userSessionCookieOptions,
} from "@/lib/server/user-auth";

export const dynamic = "force-dynamic";

function redirectToLogin(
  request: Request,
  error: string,
) {
  const url = new URL("https://sysone.top/project-one/platform/");
  url.searchParams.set("auth", error.replace(/_/g, "-"));

  const response = NextResponse.redirect(
    url,
    {
      status: 302,
      headers: {
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
      },
    },
  );

  response.cookies.set(
    GOOGLE_OAUTH_TRANSACTION_COOKIE,
    "",
    googleOAuthTransactionCookieOptions(0),
  );

  return response;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.origin !== "https://sysone.top") return redirectToLogin(request, "google_invalid_request");

  const providerError =
    url.searchParams.get("error");

  if (providerError) {
    return redirectToLogin(
      request,
      "google_cancelled",
    );
  }

  const code =
    url.searchParams.get("code")?.trim();

  const state =
    url.searchParams.get("state");

  if (!code || !state || url.searchParams.getAll("code").length !== 1 || url.searchParams.getAll("state").length !== 1) {
    return redirectToLogin(
      request,
      "google_invalid_request",
    );
  }

  const cookieStore = await cookies();

  const transaction =
    decodeGoogleOAuthTransaction(
      cookieStore.get(
        GOOGLE_OAUTH_TRANSACTION_COOKIE,
      )?.value,
    );

  if (
    !transaction ||
    !isValidGoogleOAuthState(
      transaction.state,
      state,
    )
  ) {
    return redirectToLogin(
      request,
      "google_invalid_state",
    );
  }

  let stage = "google-token";
  try {
    const accessToken =
      await exchangeGoogleAuthorizationCode(
        request,
        code,
        transaction.verifier,
      );

    stage = "google-profile";
    const profile =
      await getGoogleUserProfile(accessToken);
    stage = "google-account";

    let user = await getUserByIdentity(
      "GOOGLE",
      profile.providerAccountId,
    );

    if (!user) {
      try {
        user = await createUserWithIdentity({
          provider: "GOOGLE",
          providerAccountId:
            profile.providerAccountId,
          email: profile.email,
          name: profile.name,
          imageUrl: profile.imageUrl,
          locale: profile.locale,
        });
      } catch (error) {
        if (
          error instanceof Error &&
          error.message ===
            "email_already_registered"
        ) {
          return redirectToLogin(
            request,
            "google_account_exists",
          );
        }

        user = await getUserByIdentity("GOOGLE", profile.providerAccountId);
        if (!user) throw error;
      }
    }

    stage = "google-session";
    const session = await createUserSession(
      user.id,
      {
        deviceLabel: "Google Sign-in",
      },
    );

    const desktop=await completeDesktop(desktopDB(),'google',state,session.id);
    const response = NextResponse.redirect(
      new URL(desktop?desktopConfirmUrl(desktop):"https://sysone.top/project-one/platform/?auth=google-success"),
      {
        status: 302,
        headers: {
          "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        },
      },
    );

    response.cookies.set(
      GOOGLE_OAUTH_TRANSACTION_COOKIE,
      "",
      googleOAuthTransactionCookieOptions(0),
    );

    response.cookies.set(
      USER_SESSION_COOKIE,
      session.token,
      userSessionCookieOptions(),
    );

    return response;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const safe = /^google_(token_exchange_failed|profile_fetch_failed|profile_invalid)(?:_[1-5][0-9]{2})?$/.test(message) ? message : "internal_failure";
    console.warn("google_auth_failure", { stage, reason: safe });
    return redirectToLogin(request, stage);
  }
}