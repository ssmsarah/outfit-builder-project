/*
 * Payment gateway settings, read lazily (dotenv loads after imports).
 *
 * eSewa  : ESEWA_SECRET_KEY, ESEWA_PRODUCT_CODE (merchant code), ESEWA_ENV=live
 * Khalti : KHALTI_SECRET_KEY (the "live secret key" of the merchant), KHALTI_ENV=live
 * Both   : CLIENT_URL (where shoppers are sent back to after paying)
 *
 * Without ESEWA_ENV / KHALTI_ENV set to "live" the gateways' test servers are
 * used, so no real money moves. A method with no keys is simply not offered.
 * eSewa's public test key is only used outside production, so a deployed
 * site can never mark orders as paid with test money by accident.
 */

const ESEWA_TEST_SECRET = "8gBm/:&EnhH.1/q"; // published by eSewa for its test server

const isProduction = () => process.env.NODE_ENV === "production";

export const getEsewaConfig = () => {
  const live = process.env.ESEWA_ENV === "live";
  const secret =
    process.env.ESEWA_SECRET_KEY?.trim() ||
    (!live && !isProduction() ? ESEWA_TEST_SECRET : "");

  return {
    enabled: !!secret,
    secret,
    productCode: process.env.ESEWA_PRODUCT_CODE?.trim() || "EPAYTEST",
    formUrl: live
      ? "https://epay.esewa.com.np/api/epay/main/v2/form"
      : "https://rc-epay.esewa.com.np/api/epay/main/v2/form",
    statusUrl: live
      ? "https://epay.esewa.com.np/api/epay/transaction/status/"
      : "https://rc.esewa.com.np/api/epay/transaction/status/",
  };
};

export const getKhaltiConfig = () => {
  const live = process.env.KHALTI_ENV === "live";
  const secret = process.env.KHALTI_SECRET_KEY?.trim() || "";

  return {
    enabled: !!secret,
    secret,
    baseUrl: live ? "https://khalti.com/api/v2" : "https://dev.khalti.com/api/v2",
  };
};

export const getClientUrl = () =>
  (
    process.env.CLIENT_URL?.trim() ||
    (isProduction() ? "https://outfit-builder-project.vercel.app" : "http://localhost:5173")
  ).replace(/\/+$/, "");

export const ONLINE_METHODS = ["esewa", "khalti"];
