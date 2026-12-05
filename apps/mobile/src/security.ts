import { ApiError, GENERIC_ERROR, NETWORK_ERROR, NetworkError } from "@repo/api";
import { router } from "expo-router";

/** The query keys of what Security shows, for the screens that change it. */
export const TWO_STEP = ["twoStep"];
export const SESSIONS = ["sessions"];

/** Back to Security from one of its screens, which says `news` in a toast. */
export function backToSecurity(news: string) {
  router.dismissTo({ pathname: "/security", params: { news, at: String(Date.now()) } });
}

/**
 * What a screen that checks a Sign-in code or a Recovery code (New recovery codes, Turn off) does with a refused
 * check, as on the web: a wrong code, the User's hourly lock, Two-step verification being off by now, or anything else.
 */
export function showCodeCheckFailure(
  failure: unknown,
  screen: {
    /** What to say about a wrong code, which depends on the kind of code. */
    wrongCode: string;
    setError: (message: string) => void;
    /** Empties the 6-digit boxes. */
    clearCode: () => void;
    setLockSeconds: (seconds: number) => void;
    /** Two-step verification is off already. */
    onNotOn: () => void;
  },
) {
  // A 401 means this Session ended: the app is already on "Your session expired".
  if (failure instanceof ApiError && failure.status === 401) return;
  if (failure instanceof ApiError && failure.code === "invalid_code") {
    screen.setError(screen.wrongCode);
    screen.clearCode();
  } else if (failure instanceof ApiError && failure.status === 429) {
    screen.clearCode();
    if (failure.retryAfterSeconds) screen.setLockSeconds(failure.retryAfterSeconds);
    else screen.setError("Too many attempts. Try again later.");
  } else if (failure instanceof ApiError && failure.code === "not_on") {
    screen.onNotOn();
  } else {
    screen.setError(failure instanceof NetworkError ? NETWORK_ERROR : GENERIC_ERROR);
  }
}
