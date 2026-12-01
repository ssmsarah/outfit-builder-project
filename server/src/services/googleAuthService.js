import { createPublicKey } from "crypto";
import jwt from "jsonwebtoken";

// Verifies the ID token that "Continue with Google" sends from the browser.
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token
const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

// Google rotates its signing keys, so cache them only as long as it allows.
let cachedKeys = [];
let cacheExpiresAt = 0;

const getSigningKey = async (kid) => {
  let key = cachedKeys.find((k) => k.kid === kid);

  if (!key || Date.now() >= cacheExpiresAt) {
    const response = await fetch(GOOGLE_CERTS_URL);

    if (!response.ok) {
      throw new Error("Could not fetch Google signing keys");
    }

    const maxAge = /max-age=(\d+)/.exec(
      response.headers.get("cache-control") || ""
    );

    cachedKeys = (await response.json()).keys;
    cacheExpiresAt = Date.now() + Number(maxAge?.[1] || 0) * 1000;
    key = cachedKeys.find((k) => k.kid === kid);
  }

  return key;
};

// Returns the token's claims, or null if the token is not a valid Google
// sign-in for this app. Throws if Google cannot be reached.
export const verifyGoogleToken = async (idToken, clientId) => {
  const kid = jwt.decode(idToken, { complete: true })?.header?.kid;

  if (!kid) return null;

  const jwk = await getSigningKey(kid);

  if (!jwk) return null;

  try {
    return jwt.verify(idToken, createPublicKey({ key: jwk, format: "jwk" }), {
      algorithms: ["RS256"],
      audience: clientId,
      issuer: GOOGLE_ISSUERS,
    });
  } catch {
    return null;
  }
};
