import { describe, expect, it } from "vitest";
import {
  activityText,
  groupedKey,
  isPhone,
  passwordChangedText,
  recoveryCodesText,
  sessionName,
  signedInText,
  signOutDevicesLabel,
} from "./security";

const now = new Date("2026-10-18T12:00:00Z");
const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A session the server says was last active this many seconds ago. */
const idle = (idleSeconds: number, current = false) => ({ current, idleSeconds });

describe("activityText", () => {
  it("says Active now within 15 minutes", () => {
    expect(activityText(idle(0))).toBe("Active now");
    expect(activityText(idle(14 * MINUTE))).toBe("Active now");
  });

  it("says Active now for this device however old its last refresh", () => {
    expect(activityText(idle(2 * HOUR, true))).toBe("Active now");
  });

  it("counts whole minutes, hours and days, singular for one", () => {
    expect(activityText(idle(15 * MINUTE))).toBe("Active 15 minutes ago");
    expect(activityText(idle(59 * MINUTE))).toBe("Active 59 minutes ago");
    expect(activityText(idle(HOUR))).toBe("Active 1 hour ago");
    expect(activityText(idle(3 * HOUR + 40 * MINUTE))).toBe("Active 3 hours ago");
    expect(activityText(idle(DAY))).toBe("Active 1 day ago");
    expect(activityText(idle(5 * DAY + 3 * HOUR))).toBe("Active 5 days ago");
  });
});

describe("signedInText", () => {
  it("gives the day and month for a sign-in this year", () => {
    const text = signedInText("2026-10-12T08:00:00Z", now);

    expect(text).toMatch(/^Signed in /);
    expect(text).toContain("12");
    expect(text).toContain("Oct");
    expect(text).not.toContain("2026");
  });

  it("adds the year for an earlier year", () => {
    expect(signedInText("2025-12-30T12:00:00Z", now)).toContain("2025");
  });
});

describe("isPhone", () => {
  it("is true for phones and tablets, from the label", () => {
    expect(isPhone("Safari on iOS")).toBe(true);
    expect(isPhone("Chrome on Android")).toBe(true);
  });

  it("is true for the Mobile app on any phone or tablet", () => {
    expect(isPhone("Nimbus for Android")).toBe(true);
    expect(isPhone("Nimbus for iPhone")).toBe(true);
    expect(isPhone("Nimbus for iPad")).toBe(true);
    expect(isPhone("Nimbus for Windows")).toBe(false);
  });

  it("is false for everything else, including an unknown browser", () => {
    expect(isPhone("Chrome on Windows")).toBe(false);
    expect(isPhone("Unknown browser")).toBe(false);
  });
});

describe("sessionName", () => {
  it("names a session by its device and when it was signed in", () => {
    const now = new Date("2026-10-18T12:00:00Z");

    expect(
      sessionName({ device: "Chrome on Windows", startedAt: "2026-10-03T12:00:00Z" }, now),
    ).toMatch(/^Chrome on Windows \(signed in .*3.*\)$/);
  });
});

describe("passwordChangedText", () => {
  const ago = (seconds: number) => new Date(now.getTime() - seconds * 1000).toISOString();

  it("says just now within a minute", () => {
    expect(passwordChangedText(ago(0), now)).toBe("Last changed just now");
    expect(passwordChangedText(ago(59), now)).toBe("Last changed just now");
  });

  it("counts whole minutes, hours, days, months and years, singular for one", () => {
    expect(passwordChangedText(ago(MINUTE), now)).toBe("Last changed 1 minute ago");
    expect(passwordChangedText(ago(5 * HOUR + 10 * MINUTE), now)).toBe("Last changed 5 hours ago");
    expect(passwordChangedText(ago(DAY), now)).toBe("Last changed 1 day ago");
    expect(passwordChangedText(ago(29 * DAY), now)).toBe("Last changed 29 days ago");
    expect(passwordChangedText(ago(30 * DAY), now)).toBe("Last changed 1 month ago");
    expect(passwordChangedText(ago(95 * DAY), now)).toBe("Last changed 3 months ago");
    expect(passwordChangedText(ago(365 * DAY), now)).toBe("Last changed 1 year ago");
    expect(passwordChangedText(ago(800 * DAY), now)).toBe("Last changed 2 years ago");
  });

  it("says just now when this computer's clock is behind the server's", () => {
    expect(passwordChangedText(ago(-5 * MINUTE), now)).toBe("Last changed just now");
  });
});

describe("groupedKey", () => {
  it("puts the key in groups of four, the last one shorter", () => {
    expect(groupedKey("JBSWY3DPEHPK3PXP")).toBe("JBSW Y3DP EHPK 3PXP");
    expect(groupedKey("JBSWY3DPEH")).toBe("JBSW Y3DP EH");
  });
});

describe("recoveryCodesText", () => {
  it("says what the codes are for, one per line", () => {
    expect(recoveryCodesText(["aaaa-bbbb", "cccc-dddd"])).toBe(
      "Nimbus recovery codes\nEach code signs you in once if you lose your phone.\n\naaaa-bbbb\ncccc-dddd\n",
    );
  });
});

describe("signOutDevicesLabel", () => {
  it("counts the devices, singular for one", () => {
    expect(signOutDevicesLabel(1)).toBe("Sign out 1 device");
    expect(signOutDevicesLabel(3)).toBe("Sign out 3 devices");
  });
});
