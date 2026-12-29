/*
 * Payment gateway settings, read lazily (dotenv loads after imports).
 *
 * eSewa  : ESEWA_SECRET_KEY, ESEWA_PRODUCT_CODE (merchant code), ESEWA_ENV=live
 *          (optional: ESEWA_FORM_URL, ESEWA_STATUS_URL to override the addresses)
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

/*
 * Development only: ESEWA_MOCK=true points the eSewa payment at a pretend
 * eSewa page served by this same server, for when eSewa's own test server
 * cannot be reached. It is ignored in production.
 */
export const isEsewaMock = () => process.env.ESEWA_MOCK === "true" && !isProduction();

export const getEsewaConfig = () => {
  const live = process.env.ESEWA_ENV === "live";
  const mock = isEsewaMock();
  const secret =
    process.env.ESEWA_SECRET_KEY?.trim() ||
    (!live && !isProduction() ? ESEWA_TEST_SECRET : "");

  const ownUrl = (process.env.API_URL?.trim() || `http://localhost:${process.env.PORT || 5001}`).replace(/\/+$/, "");

  return {
    enabled: !!secret,
    secret,
    mock,
    productCode: process.env.ESEWA_PRODUCT_CODE?.trim() || "EPAYTEST",
    // ESEWA_FORM_URL / ESEWA_STATUS_URL let you use whatever address eSewa gives you
    formUrl:
      process.env.ESEWA_FORM_URL?.trim() ||
      (mock
        ? `${ownUrl}/api/dev/esewa-mock/form`
        : live
          ? "https://epay.esewa.com.np/api/epay/main/v2/form"
          : "https://rc-epay.esewa.com.np/api/epay/main/v2/form"),
    statusUrl:
      process.env.ESEWA_STATUS_URL?.trim() ||
      (mock
        ? `${ownUrl}/api/dev/esewa-mock/status`
        : live
          ? "https://epay.esewa.com.np/api/epay/transaction/status/"
          : "https://rc.esewa.com.np/api/epay/transaction/status/"),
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
