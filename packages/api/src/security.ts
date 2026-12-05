// The Security settings' texts and checks, the same on the web and in the Mobile app.
import type { components } from "./schema";

type SessionInfo = components["schemas"]["SessionInfo"];

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const MONTH = 30 * DAY;
const YEAR = 365 * DAY;

/** A session counts as in use for this many seconds after it last got a new sign-in token, which the app renews about every 15 minutes. */
const ACTIVE_NOW = 15 * MINUTE;

/** How many Recovery codes a set has. */
export const RECOVERY_CODES = 10;

function counted(amount: number, unit: string): string {
  return `${amount} ${unit}${amount === 1 ? "" : "s"}`;
}

/**
 * The Password row's "Last changed 3 months ago", or "just now". A time ahead of this device's clock, which is behind
 * the server's, also counts as just now.
 */
export function passwordChangedText(changedAt: string, now: Date): string {
  const seconds = Math.floor((now.getTime() - new Date(changedAt).getTime()) / 1000);
  const ago = (amount: number, unit: string) => `Last changed ${counted(amount, unit)} ago`;
  if (seconds < MINUTE) return "Last changed just now";
  if (seconds < HOUR) return ago(Math.floor(seconds / MINUTE), "minute");
  if (seconds < DAY) return ago(Math.floor(seconds / HOUR), "hour");
  if (seconds < MONTH) return ago(Math.floor(seconds / DAY), "day");
  if (seconds < YEAR) return ago(Math.floor(seconds / MONTH), "month");
  return ago(Math.floor(seconds / YEAR), "year");
}

/**
 * "Active now", or how long ago the session was last used ("Active 3 hours ago"). This device is always active now.
 * The server says how long ago, by its own clock, so a wrong clock on this device can't make it wrong.
 */
export function activityText(session: Pick<SessionInfo, "current" | "idleSeconds">): string {
  const idle = session.idleSeconds;
  if (session.current || idle < ACTIVE_NOW) return "Active now";
  if (idle < HOUR) return `Active ${counted(Math.floor(idle / MINUTE), "minute")} ago`;
  if (idle < DAY) return `Active ${counted(Math.floor(idle / HOUR), "hour")} ago`;
  return `Active ${counted(Math.floor(idle / DAY), "day")} ago`;
}

/** "Signed in 12 Oct", in the viewer's locale, with the year only when it isn't this one. */
export function signedInText(startedAt: string, now: Date): string {
  const started = new Date(startedAt);
  const date = started.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    ...(started.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  });
  return `Signed in ${date}`;
}

/**
 * What names one session in a button or a toast: the device, and when it was signed in, since two browsers can have
 * the same device label ("Chrome on Windows (signed in 12 Oct)").
 */
export function sessionName(session: Pick<SessionInfo, "device" | "startedAt">, now: Date): string {
  return `${session.device} (${signedInText(session.startedAt, now).replace("Signed", "signed")})`;
}

/** Whether the label names a phone or tablet, which gets the phone icon: a mobile browser, or the Mobile app. */
export function isPhone(device: string): boolean {
  return / on (iOS|Android)$/.test(device) || /^Nimbus for (Android|iPhone|iPad)$/.test(device);
}

/** "JBSW Y3DP EHPK 3PXP": a Two-step key, easier to read and type than one long run of letters. */
export function groupedKey(key: string): string {
  return key.match(/.{1,4}/g)?.join(" ") ?? key;
}

/** A set of Recovery codes as a file or a shared message says them. */
export function recoveryCodesText(codes: string[]): string {
  return `Nimbus recovery codes\nEach code signs you in once if you lose your phone.\n\n${codes.join("\n")}\n`;
}

/** "Sign out 1 device", "Sign out 2 devices". */
export function signOutDevicesLabel(count: number): string {
  return `Sign out ${count} ${count === 1 ? "device" : "devices"}`;
}
