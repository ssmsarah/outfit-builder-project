// The OAuth client ID is public: every visitor's browser receives it. The
// client SECRET is different - it is not used here and must never be added.
// Read when needed, because .env is loaded after the modules are imported.
export const getGoogleClientId = () =>
  process.env.GOOGLE_CLIENT_ID?.trim() ||
  "373458920355-nqk1mkh0p4k3af8huhv0q30b94t0dqcp.apps.googleusercontent.com";
