import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Privacy Policy | SYSONE Launcher",
  description: "How SYSONE Launcher handles account, Epic Games sign-in and product data.",
  alternates: { canonical: "https://sysone.top/legal/privacy" },
};

export default function PrivacyPage() {
  return <article className="legalPage shell" lang="en">
    <span className="eyebrow">SYSONE / LEGAL</span>
    <h1>SYSONE Launcher Privacy Policy</h1>
    <p className="legalLead">Last updated: 6 December 2026</p>
    <p>SYSONE operates SYSONE Launcher, a web and Windows application for discovering, acquiring, managing and launching games and software. This policy describes the information handled by SYSONE in connection with the Launcher and its account services.</p>
    <p><a href="https://sysone.top/">Open SYSONE Launcher</a> · <a href="mailto:sysoneoff@gmail.com">Privacy and support contact</a></p>
    <h2>1. Information we process</h2>
    <p>When you choose to sign in with Epic Games, the requested permission is Basic Profile. SYSONE uses your Epic Account ID and display name to identify or create your SYSONE account. The permission can also allow access to language and linked account display names, but the current sign-in implementation does not store those fields. Epic Games passwords are entered on Epic's own sign-in page, not provided to SYSONE. We do not use your Epic email to match or merge accounts automatically. The current Epic sign-in does not request friends, presence or country permissions.</p>
    <p>When Google sign-in is enabled and you choose it, SYSONE requests the OpenID, email and profile scopes. We use the Google account identifier, verified email, display name, profile image URL and available locale to create or identify your account. We do not request access to Gmail messages, Google Drive or contacts. We do not store Google access or refresh tokens in the account database, and do not automatically merge accounts that share an email address. Google handles your sign-in under its own <a href="https://policies.google.com/privacy" rel="noreferrer">privacy policy</a>. You can revoke access through your Google Account and contact our privacy address to request removal of Google identity information.</p>
    <p>SYSONE accounts may also contain a profile name, internal account ID, email address if supplied through another supported sign-in method, language, preferences, session information, library entitlements, orders, wallet transactions, support messages and account security records. We process request and device-related information as needed to operate, troubleshoot and protect the service. If you use a guest session, an account is not created simply by browsing the catalog.</p>
    <h2>2. Why we use information</h2>
    <p>We process account data to provide sign-in, recognize returning users, manage libraries and purchases, apply security and family controls, answer support requests and maintain reliable services. We use transaction records to reconcile purchases and refunds and to prevent abuse. Epic profile data is used for account functionality, not sold or used to build advertising profiles.</p>
    <h2>3. Service providers and disclosures</h2>
    <p>Cloudflare provides our website, API and data storage infrastructure. When you select Epic sign-in, our server exchanges an authorization code with Epic and requests the account information needed to identify you. Epic's handling of data is described in its own <a href="https://www.epicgames.com/site/en-US/privacypolicy" rel="noreferrer">privacy policy</a>. If other sign-in, email, payment or external game services are enabled and you choose to use them, information needed for that transaction may be processed by those providers. Individual games can have separate privacy notices. We may disclose limited information where legally required or necessary to protect the service and its users.</p>
    <h2>4. Cookies, sessions and security</h2>
    <p>SYSONE uses essential session cookies, short-lived authentication state and local interface preferences. Session identifiers are stored as hashes on the server; the browser receives a protected session cookie. Epic authorization credentials are processed on the server. The current Epic sign-in does not retain Epic access or refresh tokens in the account database. Windows sign-in via a secure external browser is planned; the current Epic sign-in is intended for the website. No security measure can guarantee absolute protection.</p>
    <h2>5. Retention and deletion</h2>
    <p>We retain account identity and library records while needed to provide an active account, and retain transaction and security records only as needed for operational, dispute, legal or security purposes. Session and temporary authorization records have expiry times. Expired authentication state is not usable. We do not specify a fixed retention period for every category because the necessary period depends on the purpose and applicable obligations.</p>
    <p>You may request access, correction, a copy or deletion of your personal information, including Epic account data held by SYSONE, by emailing <a href="mailto:sysoneoff@gmail.com">sysoneoff@gmail.com</a>. Use the subject "Privacy request" and identify your SYSONE account without sending a password or secret. We will verify your identity using an appropriate method, review the request and promptly remove Epic account data where required. Account deletion can affect access to purchases and the library; we will explain any records we must retain for legitimate legal obligations. Requests are handled manually; an automated deletion/export feature is not currently offered.</p>
    <h2>6. Disconnecting Epic Games</h2>
    <p>You can withdraw Epic authorization in your Epic account's connected application settings. To remove the Epic identity and associated information from SYSONE, also contact us using the privacy email above. Signing out of SYSONE alone ends the local session but does not erase an account. If Epic is your only sign-in method, disconnecting it may prevent further sign-in. We handle verified deletion requests and applicable notices from Epic separately from sign-out.</p>
    <h2>7. Children and family controls</h2>
    <p>Users must meet applicable age and consent requirements for the services they use. Where parental or guardian consent is required, it must be obtained. A parent or guardian may contact our privacy address regarding a child's account. The current Epic sign-in does not request a date of birth or independently establish a user's age.</p>
    <h2>8. International processing and changes</h2>
    <p>Our infrastructure and service providers may process data in locations outside your country. Applicable data protection rights depend on your jurisdiction. If we change our data practices, we will update this notice and request additional consent where required before using new permissions.</p>
    <h2>9. Contact</h2>
    <p>SYSONE, Uzbekistan · <a href="mailto:sysoneoff@gmail.com">sysoneoff@gmail.com</a>. Contact us for privacy questions, account data requests and deletion requests.</p>
    <hr />
    <section lang="uz">
      <h2>Maxfiylik siyosati — qisqacha</h2>
      <p>SYSONE Launcher o‘yin va dasturlar katalogi, kutubxona va hisobni boshqarish xizmatidir. Epic orqali kirishda akkaunt identifikatori va profil nomidan foydalanamiz. Epic parolingizni olmaymiz, do‘stlar ro‘yxati, online holati va mamlakat ruxsatlarini hozircha so‘ramaymiz.</p>
      <p>Hisob, kutubxona, xarid, sozlama va xavfsizlik ma’lumotlari xizmatni ko‘rsatish uchun ishlatiladi. Cloudflare infratuzilmasidan va tanlangan autentifikatsiya provayderidan foydalanamiz. Ma’lumotni ko‘rish, tuzatish, nusxa olish yoki o‘chirish uchun <a href="mailto:sysoneoff@gmail.com">sysoneoff@gmail.com</a> manziliga murojaat qiling. Parol yoki maxfiy kalit yubormang.</p>
    </section>
  </article>;
}
