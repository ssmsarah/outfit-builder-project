// Where the signed-in user is kept in the browser.
const SESSION_ONLY = "sessionOnly";
// A cookie without an expiry date is deleted when the browser closes
const MARKER = "shoppea_session=1";

export const saveSession = ({ token, user }, remember = true) => {
  localStorage.setItem("token", token);
  localStorage.setItem("user", JSON.stringify(user));

  if (remember) {
    localStorage.removeItem(SESSION_ONLY);
  } else {
    localStorage.setItem(SESSION_ONLY, "1");
    document.cookie = `${MARKER}; path=/; SameSite=Lax`;
  }
};

export const clearSession = () => {
  localStorage.removeItem("token");
  localStorage.removeItem("user");
  localStorage.removeItem(SESSION_ONLY);
};

// Run at startup: signs out someone who did not tick "Remember me" once the
// browser has been closed.
export const endExpiredSession = () => {
  if (localStorage.getItem(SESSION_ONLY) && !document.cookie.includes(MARKER)) {
    clearSession();
  }
};
