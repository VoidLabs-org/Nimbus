import { tooManyAttemptsIn, WRONG_SIGN_IN_CODE } from "@repo/api";
import { useQueryClient } from "@tanstack/react-query";
import { router, usePreventRemove } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { CODE_LENGTH, CodeField } from "../components/CodeField";
import { FormMessage } from "../components/FormMessage";
import { RecoveryCodesList } from "../components/RecoveryCodesList";
import { Screen } from "../components/Screen";
import { Text } from "../components/Text";
import { Toast } from "../components/Toast";
import { useCountdown } from "../countdown";
import { showCodeCheckFailure, TWO_STEP, useLeaveToSecurity } from "../security";
import { useSession } from "../session/session";

/**
 * New recovery codes (design M8e), as the web's View new codes: a Sign-in code from the User's app, then a new set of
 * 10 to save. The old set stops working as soon as the new one is shown, and the new codes are never shown again, so
 * the screen can't be left until the User says they saved them.
 */
export default function RecoveryCodes() {
  const { api } = useSession();
  const queryClient = useQueryClient();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ message: string; key: string } | null>(null);
  // Too many wrong codes for this User in the last hour: the boxes are off and the wait counts down.
  const [lockSeconds, setLockSeconds] = useCountdown();
  const locked = lockSeconds > 0;
  const unsaved = codes !== null && !saved;
  usePreventRemove(busy || unsaved, () => {});
  const leave = useLeaveToSecurity();

  async function make() {
    if (code.length !== CODE_LENGTH || busy || locked || error !== null) return;
    setBusy(true);
    try {
      const { recoveryCodes } = await api.newRecoveryCodes(code);
      setCodes(recoveryCodes);
      // The count is back to 10 of 10 now, whether or not the User saves these.
      void queryClient.invalidateQueries({ queryKey: TWO_STEP });
    } catch (failure) {
      showCodeCheckFailure(failure, {
        wrongCode: WRONG_SIGN_IN_CODE,
        setError,
        clearCode: () => setCode(""),
        setLockSeconds,
        onNotOn: () => {
          void queryClient.invalidateQueries({ queryKey: TWO_STEP });
          leave("Two-step verification is off.");
        },
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen scroll overlay={toast ? <Toast key={toast.key} message={toast.message} /> : null}>
      {codes === null ? (
        <BackLink
          label="Security"
          onPress={() => {
            if (!busy) router.back();
          }}
        />
      ) : null}
      <View style={styles.heading}>
        <Text weight="semibold" size={28} accessibilityRole="header">
          {codes ? "Save your new recovery codes" : "View new recovery codes"}
        </Text>
        <Text muted style={styles.body}>
          {codes
            ? "Your old codes no longer work. If you lose your phone, each of these signs you in once."
            : "Enter the 6-digit code from your authenticator app. Your old codes will stop working."}
        </Text>
      </View>
      {codes ? (
        <>
          <RecoveryCodesList
            codes={codes}
            saved={saved}
            onSavedChange={setSaved}
            onNews={(message) => setToast({ message, key: String(Date.now()) })}
          />
          <Button label="Done" disabled={!saved} onPress={() => router.back()} />
        </>
      ) : (
        <>
          <CodeField
            label="Sign-in code"
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setError(null);
            }}
            invalid={error !== null}
            disabled={busy || locked}
          />
          {locked || error ? (
            <FormMessage message={locked ? tooManyAttemptsIn(lockSeconds) : error!} />
          ) : null}
          <Button
            label="Continue"
            busy={busy}
            disabled={code.length !== CODE_LENGTH || locked || error !== null}
            onPress={() => void make()}
          />
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  body: { lineHeight: 22 },
});
