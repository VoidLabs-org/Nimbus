import {
  ApiError,
  groupedKey,
  NETWORK_ERROR,
  NetworkError,
  tooManyAttemptsMessage,
  WRONG_SIGN_IN_CODE,
} from "@repo/api";
import { useQueryClient } from "@tanstack/react-query";
import { router, usePreventRemove } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { CODE_LENGTH, CodeField } from "../components/CodeField";
import { FormMessage } from "../components/FormMessage";
import { copyText, PillButton, RecoveryCodesList } from "../components/RecoveryCodesList";
import { Screen } from "../components/Screen";
import { Sheet } from "../components/Sheet";
import { Text } from "../components/Text";
import { Toast } from "../components/Toast";
import { TWO_STEP, useLeaveToSecurity } from "../security";
import type { TwoStepSetup as Setup } from "../session/client";
import { useSession } from "../session/session";
import { fonts, useTheme } from "../theme";

/** Asking for a key, adding it to the app and proving it, saving the Recovery codes, or a setup timed out. */
type Step = "starting" | "add" | "save" | "expired";

const NO_APP =
  "No app on this phone opened the link. Copy the key into your authenticator app instead.";

/**
 * Turning on Two-step verification (designs M8d, M8e), as the web's window but with no QR code: "Open in
 * authenticator app" hands the setup's `otpauth://` link to the phone, and the key shows in groups of four with Copy
 * for an app that won't take it. A Sign-in code proves the app has it; then the Recovery codes to save, and only the
 * last button turns it on. Leaving before that throws the setup away on the server too. A sign-in too old for this
 * signs in again first, then comes back here through Security, as on the web.
 */
export default function TwoStepSetupScreen() {
  const theme = useTheme();
  const { api, signInAgainFor } = useSession();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>("starting");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);
  const [turnOnError, setTurnOnError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [signInAgain, setSignInAgain] = useState(false);
  const [signInAgainError, setSignInAgainError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; key: string } | null>(null);
  usePreventRemove(busy, () => {});
  const leave = useLeaveToSecurity();

  // A setup the server holds for this sign-in, until it is turned on or thrown away.
  const pending = useRef(false);
  useEffect(
    () => () => {
      if (pending.current) api.discardTwoStepSetup().catch(() => {});
    },
    [api],
  );

  async function start() {
    setStep("starting");
    setStartError(null);
    try {
      const started = await api.startTwoStepSetup();
      pending.current = true;
      setSetup(started);
      setCode("");
      setCodeError(null);
      setLinkError(null);
      setStep("add");
    } catch (failure) {
      // A 401 means this Session ended: the app is on "Your session expired" already.
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.code === "reauth_required") {
        setSignInAgain(true);
      } else if (failure instanceof ApiError && failure.code === "already_on") {
        await queryClient.invalidateQueries({ queryKey: TWO_STEP });
        leave("Two-step verification is already on.");
      } else {
        setStartError(
          failure instanceof NetworkError
            ? NETWORK_ERROR
            : "Couldn’t start setting up two-step verification. Please try again.",
        );
      }
    }
  }

  useEffect(() => {
    void start();
    // Once, on opening; Start again asks for a new one.
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  async function verify() {
    if (code.length !== CODE_LENGTH || busy || codeError !== null) return;
    setBusy(true);
    try {
      const { recoveryCodes } = await api.verifyTwoStepSetup(code);
      setCodes(recoveryCodes);
      setSaved(false);
      setStep("save");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.code === "invalid_code") {
        setCodeError(WRONG_SIGN_IN_CODE);
        setCode("");
      } else if (failure instanceof ApiError && failure.code === "setup_expired") {
        setStep("expired");
      } else if (failure instanceof ApiError && failure.status === 429) {
        setCodeError(tooManyAttemptsMessage(failure.retryAfterSeconds));
        setCode("");
      } else {
        setCodeError(
          failure instanceof NetworkError
            ? NETWORK_ERROR
            : "Something went wrong. Please try again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function turnOn() {
    setBusy(true);
    setTurnOnError(null);
    try {
      await api.turnOnTwoStep();
      pending.current = false;
      await queryClient.invalidateQueries({ queryKey: TWO_STEP });
      setBusy(false);
      leave("Two-step verification is on.");
    } catch (failure) {
      setBusy(false);
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.code === "setup_expired") {
        setStep("expired");
      } else if (failure instanceof ApiError && failure.code === "already_on") {
        pending.current = false;
        await queryClient.invalidateQueries({ queryKey: TWO_STEP });
        leave("Two-step verification is already on.");
      } else {
        setTurnOnError(
          failure instanceof NetworkError
            ? NETWORK_ERROR
            : "Couldn’t turn on two-step verification. Please try again.",
        );
      }
    }
  }

  async function openInApp(uri: string) {
    setLinkError(null);
    try {
      await Linking.openURL(uri);
    } catch {
      setLinkError(NO_APP);
    }
  }

  async function leaveToSignIn() {
    setSignInAgainError(null);
    try {
      await signInAgainFor("/security?setup=two-step");
    } catch {
      setSignInAgainError("Couldn't sign you out. Check your connection and try again.");
    }
  }

  function news(message: string) {
    setToast({ message, key: String(Date.now()) });
  }

  return (
    <Screen scroll overlay={toast ? <Toast key={toast.key} message={toast.message} /> : null}>
      <BackLink
        label="Security"
        onPress={() => {
          if (!busy) router.back();
        }}
      />
      {step === "starting" ? (
        startError ? (
          <>
            <FormMessage message={startError} />
            <Button label="Try again" onPress={() => void start()} />
          </>
        ) : (
          <ActivityIndicator style={styles.loading} color={theme.colorText} />
        )
      ) : step === "add" && setup ? (
        <>
          <Heading
            step="Step 1 of 2"
            title="Add Nimbus to your authenticator"
            body="Use Google Authenticator, 1Password, Authy or similar."
          />
          <Button
            label="Open in authenticator app"
            onPress={() => void openInApp(setup.otpauthUri)}
          />
          {linkError ? <FormMessage message={linkError} /> : null}
          <View style={styles.keyBlock}>
            <Text muted size={14}>
              Or copy this key into the app:
            </Text>
            <View
              style={[styles.keyPill, { backgroundColor: theme.card, borderColor: theme.line }]}
            >
              <Text size={16} selectable style={[styles.key, { fontFamily: fonts.medium }]}>
                {groupedKey(setup.key)}
              </Text>
              <PillButton
                title="Copy"
                label="Copy key"
                onPress={() => void copyText(setup.key, "Key copied.").then(news)}
              />
            </View>
          </View>
          <Text weight="semibold" size={15}>
            Then enter the 6-digit code it shows
          </Text>
          <CodeField
            label="Sign-in code"
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setCodeError(null);
            }}
            invalid={codeError !== null}
            disabled={busy}
          />
          {codeError ? <FormMessage message={codeError} /> : null}
          <Button
            label="Continue"
            busy={busy}
            disabled={code.length !== CODE_LENGTH || codeError !== null}
            onPress={() => void verify()}
          />
        </>
      ) : step === "save" ? (
        <>
          <Heading
            step="Step 2 of 2"
            title="Save your recovery codes"
            body="If you lose your phone, each code signs you in once. Keep them somewhere safe."
          />
          <RecoveryCodesList codes={codes} saved={saved} onSavedChange={setSaved} onNews={news} />
          {turnOnError ? <FormMessage message={turnOnError} /> : null}
          <Button
            label="Turn on two-step verification"
            busy={busy}
            disabled={!saved}
            onPress={() => void turnOn()}
          />
        </>
      ) : step === "expired" ? (
        <>
          <Heading title="Start again" body="This setup timed out. Start again to get a new key." />
          <Button label="Start again" onPress={() => void start()} />
        </>
      ) : null}

      <Sheet
        open={signInAgain}
        onClose={() => {
          setSignInAgain(false);
          router.back();
        }}
      >
        <Text weight="semibold" size={22} accessibilityRole="header">
          Sign in again to set up two-step verification
        </Text>
        <Text muted style={styles.body}>
          For your security, setting up two-step verification needs a recent sign-in. You’ll come
          back here afterwards.
        </Text>
        {signInAgainError ? <FormMessage message={signInAgainError} /> : null}
        <Button label="Sign in again" onPress={() => void leaveToSignIn()} />
        <Button
          label="Cancel"
          variant="secondary"
          onPress={() => {
            setSignInAgain(false);
            router.back();
          }}
        />
      </Sheet>
    </Screen>
  );
}

function Heading({ step, title, body }: { step?: string; title: string; body: string }) {
  return (
    <View style={styles.heading}>
      {step ? (
        <Text muted size={13} weight="semibold" style={styles.step}>
          {step}
        </Text>
      ) : null}
      <Text weight="semibold" size={28} accessibilityRole="header">
        {title}
      </Text>
      <Text muted style={styles.body}>
        {body}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: { marginTop: 48 },
  heading: { gap: 6 },
  step: { textTransform: "uppercase", letterSpacing: 1 },
  body: { lineHeight: 22 },
  keyBlock: { gap: 8 },
  keyPill: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 999,
    borderWidth: 1,
    paddingLeft: 20,
    paddingRight: 6,
    paddingVertical: 6,
  },
  key: { letterSpacing: 1 },
});
