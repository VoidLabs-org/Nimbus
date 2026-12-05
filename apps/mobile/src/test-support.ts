import { act } from "@testing-library/react-native";
import { renderRouter } from "expo-router/testing-library";
import * as ImagePicker from "expo-image-picker";
import * as WebBrowser from "expo-web-browser";
import * as Clipboard from "expo-clipboard";
import { AppState, Linking, Share } from "react-native";
import type { User } from "./session/client";

/** What the app keeps in the phone's secure storage (see jest.setup.ts), to seed and inspect. */
export const secureStore = (globalThis as unknown as { __secureStore: Map<string, string> })
  .__secureStore;

/** One request the app sent, as the fake API saw it. */
export type SentRequest = { method: string; path: string; headers: Headers; body: unknown };

type Answer = { status: number; body?: unknown; headers?: Record<string, string> } | "offline";

type Handler = (request: SentRequest) => Answer | Promise<Answer>;

/**
 * Stands in for the Nimbus API: `answer` sets what a path answers (in order, the last one repeating), and `sent` lists
 * every request the app made. Unknown paths answer 404, so a test sees a request it didn't expect.
 */
export function fakeApi() {
  const handlers = new Map<string, Handler[]>();
  const sent: SentRequest[] = [];

  globalThis.fetch = jest.fn(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const request: SentRequest = {
      method: init.method ?? "GET",
      path: url.pathname,
      headers: new Headers(init.headers),
      // JSON as sent, or an upload's form as it is.
      body: typeof init.body === "string" ? JSON.parse(init.body) : init.body,
    };
    sent.push(request);
    const queue = handlers.get(`${request.method} ${request.path}`);
    const handler = queue && (queue.length > 1 ? queue.shift()! : queue[0]!);
    const answer = handler ? await handler(request) : { status: 404 };
    if (answer === "offline") throw new TypeError("Network request failed");
    return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), {
      status: answer.status,
      headers: { "Content-Type": "application/json", ...answer.headers },
    });
  }) as typeof fetch;

  return {
    sent,
    /** Answers `METHOD /path` with each of `answers` in turn, the last one for every later request. */
    answer(route: string, ...answers: (Answer | Handler)[]) {
      handlers.set(
        route,
        answers.map((answer) => (typeof answer === "function" ? answer : () => answer)),
      );
    },
    /** The requests sent to `METHOD /path`. */
    to(route: string) {
      return sent.filter((request) => `${request.method} ${request.path}` === route);
    },
  };
}

export const ada: User = {
  id: "7a3c6c1e-0000-4000-8000-000000000001",
  email: "ada@example.com",
  displayName: "Ada Lovelace",
  avatarUrl: null,
  hasPassword: true,
  emailVerified: true,
  passwordChangedAt: null,
  hasUploadedPicture: false,
  pictureSource: "initials",
  pictureOptions: { uploadedAt: null, uploadedUrl: null, providers: [] },
};

/** Opens the real app, as on a phone. */
export function renderApp(initialUrl?: string) {
  return renderRouter("./src/app", initialUrl ? { initialUrl } : undefined);
}

/** An answer the test releases when it chooses, to hold a request "in flight". */
export function heldBack() {
  let release!: (answer: Answer) => void;
  const answer = new Promise<Answer>((resolve) => {
    release = resolve;
  });
  return { answer: () => answer, release: (value: Answer) => act(async () => release(value)) };
}

/**
 * The User leaves the app and comes back `minutes` later: the clock moves on, and the app hears it went to the
 * background and returned, as React Native's AppState (mocked in tests) would tell it.
 */
export async function comeBackToTheApp(minutes: number) {
  const now = Date.now() + minutes * 60_000;
  jest.spyOn(Date, "now").mockReturnValue(now);
  const listeners = (AppState.addEventListener as jest.Mock).mock.calls
    .filter(([event]) => event === "change")
    .map(([, listener]) => listener as (status: string) => void);
  await act(async () => {
    for (const listener of listeners) listener("background");
    for (const listener of listeners) listener("active");
  });
}

/**
 * How the next provider sign-in in the in-app browser ends: the link the API's callback handed back (such as
 * `nimbus://auth?code=c-1`), or the User closing the browser. Answers the mock, to check what was opened.
 */
export function browserReturns(outcome: string | "closed") {
  const open = WebBrowser.openAuthSessionAsync as jest.Mock;
  open.mockResolvedValueOnce(
    outcome === "closed" ? { type: "cancel" } : { type: "success", url: outcome },
  );
  return open;
}

/** A photo as the picker hands it over after its square crop. */
export const photo = {
  uri: "file:///cache/ImagePicker/crop-1.jpg",
  fileName: "crop-1.jpg",
  mimeType: "image/jpeg",
  fileSize: 120_000,
  width: 1024,
  height: 1024,
};

/**
 * What the User does in the camera or the photo library the next time it opens: picks `asset` (cropped), or backs
 * out. Answers the mock, to check how it was opened.
 */
export function photoPicked(
  from: "camera" | "library",
  asset: Partial<typeof photo> | "cancelled",
) {
  const launch = (
    from === "camera" ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync
  ) as jest.Mock;
  launch.mockResolvedValueOnce(
    asset === "cancelled"
      ? { canceled: true, assets: null }
      : { canceled: false, assets: [{ ...photo, ...asset }] },
  );
  return launch;
}

/**
 * Links the app hands to the phone, such as the `otpauth://` link that opens the authenticator app: none opens
 * anything. `fails` makes the phone say no app takes the link.
 */
export function linksOpened({ fails = false }: { fails?: boolean } = {}) {
  return jest.spyOn(Linking, "openURL").mockImplementation(async () => {
    if (fails) throw new Error("No app takes this link");
  });
}

/** The phone's share sheet: what the app shared, and the User sharing it. */
export function shareSheet() {
  return jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });
}

/** What was put on the clipboard, last first. */
export function copied(): string[] {
  return (Clipboard.setStringAsync as jest.Mock).mock.calls
    .map(([text]) => text as string)
    .reverse();
}
