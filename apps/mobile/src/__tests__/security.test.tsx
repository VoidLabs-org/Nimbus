import { recoveryCodesText, WRONG_RECOVERY_CODE, WRONG_SIGN_IN_CODE } from "@repo/api";
import { fireEvent, screen } from "@testing-library/react-native";
import type { User } from "../session/client";
import {
  ada,
  copied,
  fakeApi,
  linksOpened,
  renderApp,
  secureStore,
  shareSheet,
} from "../test-support";

const DAY_MS = 24 * 60 * 60 * 1000;

type TwoStep = { enabled: boolean; enabledAt: string | null; recoveryCodesLeft: number | null };
const off: TwoStep = { enabled: false, enabledAt: null, recoveryCodesLeft: null };
const on: TwoStep = { enabled: true, enabledAt: "2026-10-18T10:00:00Z", recoveryCodesLeft: 8 };

const thisPhone = {
  id: "s-1",
  device: "Nimbus for Android",
  current: true,
  startedAt: "2026-11-30T09:00:00Z",
  idleSeconds: 0,
};
const laptop = {
  id: "s-2",
  device: "Chrome on Windows",
  current: false,
  startedAt: "2026-11-02T09:00:00Z",
  idleSeconds: 3 * 60 * 60,
};

/** Signed in before, as `user`, with Two-step `twoStep`, and on Security. */
async function openSecurity(
  api: ReturnType<typeof fakeApi>,
  {
    user = ada,
    twoStep = off,
    sessions = [thisPhone, laptop],
  }: {
    user?: User;
    twoStep?: TwoStep;
    sessions?: unknown[];
  } = {},
) {
  secureStore.set("nimbus.welcomed", "yes");
  secureStore.set("nimbus.refreshToken", "stored-1");
  api.answer("POST /api/auth/refresh", {
    status: 200,
    body: { accessToken: "access-1", refreshToken: "stored-2", user },
  });
  api.answer("GET /api/users/me", { status: 200, body: user });
  api.answer("GET /api/users/me/two-step", { status: 200, body: twoStep });
  api.answer("GET /api/users/me/sessions", { status: 200, body: sessions });
  await renderApp();
  await screen.findByText(/Projects and issues are on the web for now/);
  await fireEvent.press(screen.getByText("Settings"));
  await fireEvent.press(await screen.findByRole("button", { name: /Security/ }));
  await screen.findByRole("header", { name: "Security" });
}

it("is in Settings: the password, Two-step verification and where the User is signed in", async () => {
  const api = fakeApi();
  const changed = new Date(Date.now() - 95 * DAY_MS).toISOString();

  await openSecurity(api, { user: { ...ada, passwordChangedAt: changed }, twoStep: on });

  expect(screen.getByRole("button", { name: "Password, Last changed 3 months ago" })).toBeTruthy();
  expect(
    await screen.findByRole("button", { name: "Two-step verification, On · authenticator app" }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "Recovery codes, 8 of 10 left" })).toBeTruthy();
  expect(
    await screen.findByRole("button", { name: "Where you’re signed in, 2 sessions" }),
  ).toBeTruthy();
});

describe("the password", () => {
  it("changes with the current one, with the web's checks, and other devices are signed out", async () => {
    const api = fakeApi();
    api.answer("PUT /api/users/me/password", { status: 204 });

    await openSecurity(api);
    api.answer("GET /api/users/me", {
      status: 200,
      body: { ...ada, passwordChangedAt: new Date().toISOString() },
    });
    await fireEvent.press(screen.getByRole("button", { name: /^Password/ }));
    await screen.findByRole("header", { name: "Change password" });
    await fireEvent.changeText(screen.getByLabelText("New password"), "short");
    await fireEvent.press(screen.getByRole("button", { name: "Update password" }));
    expect(screen.getByText("Enter your current password")).toBeTruthy();
    expect(screen.getByText("Use 8 to 128 characters")).toBeTruthy();
    expect(api.to("PUT /api/users/me/password")).toHaveLength(0);

    await fireEvent.changeText(screen.getByLabelText("Current password"), "old horse");
    await fireEvent.changeText(screen.getByLabelText("New password"), "correct horse battery");
    await fireEvent.press(screen.getByRole("button", { name: "Update password" }));

    expect(
      await screen.findByText("Password updated. Other devices were signed out."),
    ).toBeTruthy();
    expect(api.to("PUT /api/users/me/password")[0]!.body).toEqual({
      currentPassword: "old horse",
      newPassword: "correct horse battery",
    });
    expect(screen.getByRole("button", { name: "Password, Last changed just now" })).toBeTruthy();
  });

  it.each([
    [
      { status: 400, body: { detail: "No", errors: { currentPassword: "Wrong" } } },
      "That password isn’t right.",
    ],
    [
      { status: 429, body: { detail: "Slow down" }, headers: { "Retry-After": "120" } },
      "Too many attempts. Try again in 2 minutes.",
    ],
    ["offline" as const, "Couldn’t save your password. Check your connection and try again."],
  ])("says why it wasn't changed", async (answer, message) => {
    const api = fakeApi();
    api.answer("PUT /api/users/me/password", answer);

    await openSecurity(api);
    await fireEvent.press(screen.getByRole("button", { name: /^Password/ }));
    await fireEvent.changeText(await screen.findByLabelText("Current password"), "old horse");
    await fireEvent.changeText(screen.getByLabelText("New password"), "correct horse battery");
    await fireEvent.press(screen.getByRole("button", { name: "Update password" }));

    expect(await screen.findByText(message)).toBeTruthy();
  });

  it("is set for a User without one, who keeps Google and GitHub", async () => {
    const api = fakeApi();
    api.answer("PUT /api/users/me/password", { status: 204 });
    const noPassword = { ...ada, hasPassword: false };

    await openSecurity(api, { user: noPassword });
    expect(
      screen.getByRole("button", {
        name: "Password, Not set · you sign in with Google or GitHub",
      }),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /^Password/ }));
    await screen.findByRole("header", { name: "Set a password" });
    expect(screen.queryByLabelText("Current password")).toBeNull();
    expect(screen.getByText("Google and GitHub stay connected.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("New password"), "correct horse battery");
    await fireEvent.press(screen.getByRole("button", { name: "Set password" }));

    expect(await screen.findByText("Password set.")).toBeTruthy();
    expect(api.to("PUT /api/users/me/password")[0]!.body).toEqual({
      newPassword: "correct horse battery",
    });
  });
});

const setup = {
  key: "JBSWY3DPEHPK3PXP",
  otpauthUri: "otpauth://totp/Nimbus:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Nimbus",
};
const codes = ["k7qx-2m9d", "p4wz-8n3c", "a1b2-c3d4"];

async function startSetup() {
  await fireEvent.press(await screen.findByRole("button", { name: /^Two-step verification, Off/ }));
}

describe("turning on Two-step verification", () => {
  it("opens the authenticator app, shows the key to copy, checks a code, then turns on once the codes are saved", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    api.answer("POST /api/users/me/two-step/setup/verify", {
      status: 200,
      body: { recoveryCodes: codes },
    });
    api.answer("POST /api/users/me/two-step", { status: 204 });
    const opened = linksOpened();
    const share = shareSheet();

    await openSecurity(api);
    await startSetup();
    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    expect(screen.getByRole("header", { name: "Add Nimbus to your authenticator" })).toBeTruthy();
    expect(screen.queryByLabelText(/QR/)).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Open in authenticator app" }));
    expect(opened).toHaveBeenCalledWith(setup.otpauthUri);
    expect(screen.getByText("JBSW Y3DP EHPK 3PXP")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Copy key" }));
    expect(copied()[0]).toBe("JBSWY3DPEHPK3PXP");
    expect(await screen.findByText("Key copied.")).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "318204");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Step 2 of 2")).toBeTruthy();
    expect(api.to("POST /api/users/me/two-step/setup/verify")[0]!.body).toEqual({ code: "318204" });
    for (const code of codes) expect(screen.getByText(code)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Copy codes" }));
    expect(copied()[0]).toBe(codes.join("\n"));
    await fireEvent.press(screen.getByRole("button", { name: "Share" }));
    expect(share).toHaveBeenCalledWith({ message: recoveryCodesText(codes) });
    const turnOn = screen.getByRole("button", { name: "Turn on two-step verification" });
    expect(turnOn.props.accessibilityState?.disabled).toBe(true);

    api.answer("GET /api/users/me/two-step", {
      status: 200,
      body: { ...on, recoveryCodesLeft: 10 },
    });
    await fireEvent.press(screen.getByRole("checkbox", { name: "I’ve saved these codes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Turn on two-step verification" }));

    expect(await screen.findByText("Two-step verification is on.")).toBeTruthy();
    expect(api.to("POST /api/users/me/two-step")).toHaveLength(1);
    expect(
      await screen.findByRole("button", { name: "Two-step verification, On · authenticator app" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Recovery codes, 10 of 10 left" })).toBeTruthy();
  });

  it("says when no app on the phone takes the link, so the key is the way", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    linksOpened({ fails: true });

    await openSecurity(api);
    await startSetup();
    await fireEvent.press(await screen.findByRole("button", { name: "Open in authenticator app" }));

    expect(await screen.findByText(/No app on this phone opened the link/)).toBeTruthy();
  });

  it("says when the code is wrong, and empties the boxes", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    api.answer("POST /api/users/me/two-step/setup/verify", {
      status: 400,
      body: { detail: "Wrong", code: "invalid_code" },
    });

    await openSecurity(api);
    await startSetup();
    await fireEvent.changeText(await screen.findByLabelText("Sign-in code"), "111111");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText(WRONG_SIGN_IN_CODE)).toBeTruthy();
    expect(screen.getByLabelText("Sign-in code").props.value).toBe("");
  });

  it("starts again after the setup timed out", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    api.answer("POST /api/users/me/two-step/setup/verify", {
      status: 409,
      body: { detail: "Expired", code: "setup_expired" },
    });

    await openSecurity(api);
    await startSetup();
    await fireEvent.changeText(await screen.findByLabelText("Sign-in code"), "111111");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(
      await screen.findByText("This setup timed out. Start again to get a new key."),
    ).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Start again" }));

    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    expect(api.to("POST /api/users/me/two-step/setup")).toHaveLength(2);
  });

  it("throws the setup away when the User leaves before turning it on", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    api.answer("DELETE /api/users/me/two-step/setup", { status: 204 });

    await openSecurity(api);
    await startSetup();
    await screen.findByText("Step 1 of 2");
    await fireEvent.press(screen.getByRole("button", { name: "Security" }));

    expect(await screen.findByRole("header", { name: "Security" })).toBeTruthy();
    expect(api.to("DELETE /api/users/me/two-step/setup")).toHaveLength(1);
  });

  it("has the User sign in again for an old sign-in, then goes on to the setup", async () => {
    const api = fakeApi();
    api.answer(
      "POST /api/users/me/two-step/setup",
      { status: 403, body: { detail: "Sign in again", code: "reauth_required" } },
      { status: 200, body: setup },
    );
    api.answer("POST /api/auth/logout", { status: 204 });

    await openSecurity(api);
    await startSetup();
    expect(await screen.findByText("Sign in again to set up two-step verification")).toBeTruthy();
    const buttons = screen.getAllByRole("button", { name: "Sign in again" });
    await fireEvent.press(buttons[buttons.length - 1]!);
    api.answer("POST /api/auth/login", {
      status: 200,
      body: { accessToken: "access-2", refreshToken: "refresh-2", user: ada },
    });
    await fireEvent.changeText(await screen.findByLabelText("Email"), "ada@example.com");
    await fireEvent.changeText(screen.getByLabelText("Password"), "correct horse");
    await fireEvent.press(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByText("Step 1 of 2")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Security" }));
    expect(await screen.findByRole("header", { name: "Security" })).toBeTruthy();
  });
});

describe("new Recovery codes", () => {
  it("replaces them after a Sign-in code, and stays until the User saved the new ones", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/recovery-codes", {
      status: 200,
      body: { recoveryCodes: codes },
    });

    await openSecurity(api, { twoStep: on });
    await fireEvent.press(await screen.findByRole("button", { name: /^Recovery codes/ }));
    expect(await screen.findByRole("header", { name: "View new recovery codes" })).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "318204");
    api.answer("GET /api/users/me/two-step", {
      status: 200,
      body: { ...on, recoveryCodesLeft: 10 },
    });
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(
      await screen.findByRole("header", { name: "Save your new recovery codes" }),
    ).toBeTruthy();
    expect(api.to("POST /api/users/me/two-step/recovery-codes")[0]!.body).toEqual({
      code: "318204",
    });
    for (const code of codes) expect(screen.getByText(code)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Security" })).toBeNull();
    await fireEvent.press(screen.getByRole("checkbox", { name: "I’ve saved these codes" }));
    await fireEvent.press(screen.getByRole("button", { name: "Done" }));

    expect(
      await screen.findByRole("button", { name: "Recovery codes, 10 of 10 left" }),
    ).toBeTruthy();
  });

  it("says when the code is wrong, and how long to wait after too many", async () => {
    const api = fakeApi();
    api.answer(
      "POST /api/users/me/two-step/recovery-codes",
      { status: 400, body: { detail: "Wrong", code: "invalid_code" } },
      { status: 429, body: { detail: "Slow down" }, headers: { "Retry-After": "90" } },
    );

    await openSecurity(api, { twoStep: on });
    await fireEvent.press(await screen.findByRole("button", { name: /^Recovery codes/ }));
    await fireEvent.changeText(await screen.findByLabelText("Sign-in code"), "111111");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(WRONG_SIGN_IN_CODE)).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "222222");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText(/^Too many attempts. Try again in 1:30/)).toBeTruthy();
  });
});

describe("turning off Two-step verification", () => {
  it("turns off with a Sign-in code", async () => {
    const api = fakeApi();
    api.answer("DELETE /api/users/me/two-step", { status: 204 });

    await openSecurity(api, { twoStep: on });
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Two-step verification, On/ }),
    );
    expect(
      await screen.findByRole("header", { name: "Turn off two-step verification?" }),
    ).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Sign-in code"), "318204");
    api.answer("GET /api/users/me/two-step", { status: 200, body: off });
    await fireEvent.press(screen.getByRole("button", { name: "Turn off" }));

    expect(await screen.findByText("Two-step verification is off.")).toBeTruthy();
    expect(api.to("DELETE /api/users/me/two-step")[0]!.body).toEqual({ code: "318204" });
    expect(await screen.findByRole("button", { name: /^Two-step verification, Off/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Recovery codes/ })).toBeNull();
  });

  it("takes a Recovery code instead, and keeps a wrong one to fix", async () => {
    const api = fakeApi();
    api.answer(
      "DELETE /api/users/me/two-step",
      { status: 400, body: { detail: "Wrong", code: "invalid_code" } },
      { status: 204 },
    );

    await openSecurity(api, { twoStep: on });
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Two-step verification, On/ }),
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Use a recovery code" }));
    await fireEvent.changeText(screen.getByLabelText("Recovery code"), "k7qx-2m9x");
    await fireEvent.press(screen.getByRole("button", { name: "Turn off" }));
    expect(await screen.findByText(WRONG_RECOVERY_CODE)).toBeTruthy();
    expect(screen.getByLabelText("Recovery code").props.value).toBe("k7qx-2m9x");
    await fireEvent.changeText(screen.getByLabelText("Recovery code"), "k7qx-2m9d");
    await fireEvent.press(screen.getByRole("button", { name: "Turn off" }));

    expect(await screen.findByText("Two-step verification is off.")).toBeTruthy();
    expect(api.to("DELETE /api/users/me/two-step")[1]!.body).toEqual({
      recoveryCode: "k7qx-2m9d",
    });
  });

  it("says when it was off already", async () => {
    const api = fakeApi();
    api.answer("DELETE /api/users/me/two-step", {
      status: 409,
      body: { detail: "Off", code: "not_on" },
    });

    await openSecurity(api, { twoStep: on });
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Two-step verification, On/ }),
    );
    await fireEvent.changeText(await screen.findByLabelText("Sign-in code"), "318204");
    await fireEvent.press(screen.getByRole("button", { name: "Turn off" }));

    expect(await screen.findByText("Two-step verification is already off.")).toBeTruthy();
  });
});

describe("where the User is signed in", () => {
  async function openSessions(
    api: ReturnType<typeof fakeApi>,
    sessions: unknown[] = [thisPhone, laptop],
  ) {
    await openSecurity(api, { sessions });
    await fireEvent.press(
      await screen.findByRole("button", { name: /^Where you’re signed in, \d/ }),
    );
    await screen.findByRole("header", { name: "Where you’re signed in" });
  }

  it("lists this phone first, as this device, and signs out another device", async () => {
    const api = fakeApi();
    api.answer("DELETE /api/users/me/sessions/s-2", { status: 204 });

    await openSessions(api);
    expect(screen.getByText("Nimbus for Android")).toBeTruthy();
    expect(screen.getByText("This device")).toBeTruthy();
    expect(screen.getByText("Chrome on Windows")).toBeTruthy();
    expect(screen.getByText(/Signed in .*2.* · Active 3 hours ago/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^Sign out / })).toHaveLength(2);
    api.answer("GET /api/users/me/sessions", { status: 200, body: [thisPhone] });
    await fireEvent.press(
      screen.getByRole("button", { name: /^Sign out Chrome on Windows \(signed in / }),
    );

    expect(
      await screen.findByText(/^Signed out Chrome on Windows \(signed in .*\)\.$/),
    ).toBeTruthy();
    expect(api.to("DELETE /api/users/me/sessions/s-2")).toHaveLength(1);
    expect(await screen.findByText("You’re not signed in anywhere else.")).toBeTruthy();
  });

  it("says when that device was signed out already", async () => {
    const api = fakeApi();
    api.answer("DELETE /api/users/me/sessions/s-2", { status: 404, body: { detail: "Gone" } });

    await openSessions(api);
    await fireEvent.press(
      screen.getByRole("button", { name: /^Sign out Chrome on Windows \(signed in / }),
    );

    expect(await screen.findByText(/was already signed out\.$/)).toBeTruthy();
  });

  it("signs out every other device after asking, naming them", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/sessions/sign-out-others", { status: 204 });
    const tablet = { ...laptop, id: "s-3", device: "Safari on iOS" };

    await openSessions(api, [thisPhone, laptop, tablet]);
    await fireEvent.press(screen.getByRole("button", { name: "Sign out all other devices" }));
    expect(await screen.findByText("Sign out all other devices?")).toBeTruthy();
    expect(screen.getByText(/^Chrome on Windows \(signed in/)).toBeTruthy();
    expect(screen.getByText(/^Safari on iOS \(signed in/)).toBeTruthy();
    api.answer("GET /api/users/me/sessions", { status: 200, body: [thisPhone] });
    await fireEvent.press(screen.getByRole("button", { name: "Sign out 2 devices" }));

    expect(await screen.findByText("Signed out your other devices.")).toBeTruthy();
    expect(api.to("POST /api/users/me/sessions/sign-out-others")).toHaveLength(1);
    expect(await screen.findByText("You’re not signed in anywhere else.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Sign out all other devices" })).toBeNull();
  });

  it("goes to Your session expired when this phone's Session was ended elsewhere", async () => {
    const api = fakeApi();
    api.answer("DELETE /api/users/me/sessions/s-2", { status: 401, body: { detail: "Ended" } });

    await openSessions(api);
    api.answer("POST /api/auth/refresh", { status: 401, body: { detail: "Ended" } });
    await fireEvent.press(
      screen.getByRole("button", { name: /^Sign out Chrome on Windows \(signed in / }),
    );

    expect(await screen.findByText("Your session expired.")).toBeTruthy();
    expect(secureStore.has("nimbus.refreshToken")).toBe(false);
  });
});

describe("after the review", () => {
  it("says how long to wait when setting a first password was refused for too many tries", async () => {
    const api = fakeApi();
    api.answer("PUT /api/users/me/password", {
      status: 429,
      body: { detail: "Slow down" },
      headers: { "Retry-After": "120" },
    });

    await openSecurity(api, { user: { ...ada, hasPassword: false } });
    await fireEvent.press(screen.getByRole("button", { name: /^Password/ }));
    await fireEvent.changeText(
      await screen.findByLabelText("New password"),
      "correct horse battery",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Set password" }));

    expect(await screen.findByText("Too many attempts. Try again in 2 minutes.")).toBeTruthy();
  });

  it("says the password changed just now even when reading the User again fails", async () => {
    const api = fakeApi();
    api.answer("PUT /api/users/me/password", { status: 204 });

    await openSecurity(api);
    api.answer("GET /api/users/me", "offline");
    await fireEvent.press(screen.getByRole("button", { name: /^Password/ }));
    await fireEvent.changeText(await screen.findByLabelText("Current password"), "old horse");
    await fireEvent.changeText(screen.getByLabelText("New password"), "correct horse battery");
    await fireEvent.press(screen.getByRole("button", { name: "Update password" }));

    expect(
      await screen.findByRole("button", { name: "Password, Last changed just now" }),
    ).toBeTruthy();
  });

  it("says how long to wait after too many wrong codes in the setup", async () => {
    const api = fakeApi();
    api.answer("POST /api/users/me/two-step/setup", { status: 200, body: setup });
    api.answer("POST /api/users/me/two-step/setup/verify", {
      status: 429,
      body: { detail: "Slow down" },
      headers: { "Retry-After": "120" },
    });

    await openSecurity(api);
    await startSetup();
    await fireEvent.changeText(await screen.findByLabelText("Sign-in code"), "111111");
    await fireEvent.press(screen.getByRole("button", { name: "Continue" }));

    expect(await screen.findByText("Too many attempts. Try again in 2 minutes.")).toBeTruthy();
  });
});
