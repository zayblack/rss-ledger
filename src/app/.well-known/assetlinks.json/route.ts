import { NextResponse } from "next/server";

// Digital Asset Links for the Android (TWA) build. Android fetches this file to
// prove the app and the domain are owned by the same party; when it matches, the
// app runs without a browser address bar. See "Android app (TWA)" in the README.
//
// Must be dynamic: the fingerprints come from the deploy environment, and a
// static build would bake in whatever was set at build time (usually nothing).
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Deliberately under `com.example`, which Google Play refuses to publish. The
// placeholder therefore cannot be shipped by accident; the real ID must be
// chosen (and set in the deploy env) before the first upload.
const DEFAULT_PACKAGE_NAME = "com.example.stockledger";

// Accepts fingerprints pasted from keytool or the Play Console, which differ in
// case and separators (`AA:BB:…`, `aa:bb:…`, `AA BB …`). Separators *inside* a
// fingerprint are stripped, so a chunk is only split when the caller used a
// comma, newline or semicolon between fingerprints.
function parseFingerprints(raw: string): string[] {
  const fingerprints: string[] = [];

  for (const chunk of raw.split(/[,\n;]+/)) {
    const hex = chunk.replace(/[^0-9a-f]/gi, "").toUpperCase();
    if (hex.length === 0 || hex.length % 64 !== 0) continue;

    for (let i = 0; i < hex.length; i += 64) {
      fingerprints.push(hex.slice(i, i + 64).match(/.{2}/g)!.join(":"));
    }
  }

  return fingerprints;
}

export async function GET() {
  const packageName = process.env.ANDROID_PACKAGE_NAME?.trim() || DEFAULT_PACKAGE_NAME;
  const fingerprints = parseFingerprints(process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? "");

  if (fingerprints.length === 0) {
    // Fail loudly. An empty or missing file makes Android show a URL bar, which
    // is far harder to diagnose than a 404 during setup.
    return NextResponse.json(
      {
        error:
          "No signing certificates configured. Set ANDROID_SHA256_CERT_FINGERPRINTS to the " +
          "SHA-256 fingerprints of the app signing key(s), comma-separated.",
        packageName,
      },
      { status: 404 },
    );
  }

  return NextResponse.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ],
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
}
