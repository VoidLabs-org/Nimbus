import { tooManyAttemptsIn, WRONG_RECOVERY_CODE, WRONG_SIGN_IN_CODE } from "@repo/api";
import { useQueryClient } from "@tanstack/react-query";
import { router, usePreventRemove } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Button, LinkButton } from "../components/Button";
import { FormMessage } from "../components/FormMessage";
import { Screen } from "../components/Screen";
import {
  SecondCodeField,
  secondCodeReady,
  switchSecondCodeLabel,
} from "../components/SecondCodeField";
import { Text } from "../components/Text";
import { useCountdown } from "../countdown";
import { showCodeCheckFailure, TWO_STEP, useLeaveToSecurity } from "../security";
import { useSession } from "../session/session";

/**
 * Turn off Two-step verification (design M8f), as the web's Remove: a Sign-in code from the User's app, or one of
 * their Recovery codes when they lost their phone. The key and the Recovery codes are deleted, so turning it on again
 * starts fresh.
 */
export default function TwoStepOff() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [recovery, setRecovery] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The hourly lock is about the User, not the kind of code, so switching keeps it.
  const [lockSeconds, setLockSeconds] = useCountdown();
  const locked = lockSeconds > 0;
  usePreventRemove(busy, () => {});
  const leave = useLeaveToSecurity();

  /** Security reads Two-step verification again, then the screen goes back to it once it isn't busy. */
  async function back(news: string) {
    await queryClient.invalidateQueries({ queryKey: TWO_STEP });
    setBusy(false);
    leave(news);
  }

  async function turnOff() {
    if (!secondCodeReady(recovery, code, error) || busy || locked) return;
    setBusy(true);
    try {
      await api.turnOffTwoStep(recovery ? { recoveryCode: code } : { code });
    } catch (failure) {
      setBusy(false);
      showCodeCheckFailure(failure, {
        wrongCode: recovery ? WRONG_RECOVERY_CODE : WRONG_SIGN_IN_CODE,
        setError,
        // A Recovery code stays, so a typo in it can be fixed.
        clearCode: () => {
          if (!recovery) setCode("");
        },
        setLockSeconds,
        onNotOn: () => void back("Two-step verification is already off."),
      });
      return;
    }
    await back("Two-step verification is off.");
  }

  return (
    <Screen scroll>
      <BackLink
        label="Security"
        onPress={() => {
          if (!busy) router.back();
        }}
      />
      <View style={styles.heading}>
        <Text weight="semibold" size={28} accessibilityRole="header">
          Turn off two-step verification?
        </Text>
        <Text muted style={styles.body}>
          {recovery
            ? "Enter one of the recovery codes you saved. Signing in will only ask for your password or Google or GitHub."
            : "Enter the 6-digit code from your authenticator app. Signing in will only ask for your password or Google or GitHub."}
        </Text>
      </View>
      <SecondCodeField
        recovery={recovery}
        value={code}
        onChangeText={(value) => {
          setCode(value);
          setError(null);
        }}
        refused={error !== null}
        disabled={busy || locked}
        onSubmitEditing={() => void turnOff()}
      />
      {locked || error ? (
        <FormMessage message={locked ? tooManyAttemptsIn(lockSeconds) : error!} />
      ) : null}
      <View style={styles.switch}>
        <LinkButton
          label={switchSecondCodeLabel(recovery)}
          disabled={busy}
          onPress={() => {
            setRecovery(!recovery);
            setCode("");
            setError(null);
          }}
        />
      </View>
      <Button
        label="Turn off"
        variant="danger"
        busy={busy}
        disabled={!secondCodeReady(recovery, code, error) || locked}
        onPress={() => void turnOff()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  body: { lineHeight: 22 },
  switch: { alignItems: "flex-start" },
});
