import {
  ApiError,
  NetworkError,
  passwordError,
  tooManyAttemptsMessage,
  WRONG_PASSWORD,
} from "@repo/api";
import { router, usePreventRemove } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { FormMessage } from "../components/FormMessage";
import { Screen } from "../components/Screen";
import { Text } from "../components/Text";
import { TextField } from "../components/TextField";
import { useLeaveToSecurity } from "../security";
import { useSession } from "../session/session";

/**
 * Change password, or Set a password (design M8c), as the web's window: changing needs the current password and
 * signs every other device out; setting a first one (a User who signs in only with Google or GitHub) needs none and
 * keeps the provider connected. The rules are the server's; these checks catch most mistakes before sending.
 */
export default function Password() {
  const { state, api, changePassword, userChanged } = useSession();
  // Whether the User had a password when the screen opened: the form doesn't change under them as they type.
  const [hasPassword] = useState(state.kind === "signedIn" && state.user.hasPassword);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [currentError, setCurrentError] = useState<string | null>(null);
  const [newError, setNewError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // No leaving while the change is out, so its answer lands on a screen that is still there.
  usePreventRemove(saving, () => {});
  const leave = useLeaveToSecurity();

  async function save() {
    if (saving) return;
    const missing = hasPassword && currentPassword === "" ? "Enter your current password" : null;
    const wrongLength = passwordError(newPassword);
    setCurrentError(missing);
    setNewError(wrongLength);
    if (missing || wrongLength) return;
    setSaving(true);
    try {
      await changePassword(hasPassword ? { currentPassword, newPassword } : { newPassword });
      setSaving(false);
      leave(hasPassword ? "Password updated. Other devices were signed out." : "Password set.");
    } catch (failure) {
      setSaving(false);
      refused(failure);
    }
  }

  function refused(failure: unknown) {
    if (failure instanceof ApiError && !hasPassword && failure.fieldErrors.currentPassword) {
      // Another device set a password first: read the User again, so Security offers Change password.
      setNewError("This account already has a password. Go back, then use Change password.");
      void api
        .me()
        .then(userChanged)
        .catch(() => {});
    } else if (failure instanceof ApiError && failure.status === 429) {
      // Under the field the User has: Set a password has no current password.
      const message = tooManyAttemptsMessage(failure.retryAfterSeconds);
      if (hasPassword) setCurrentError(message);
      else setNewError(message);
    } else if (
      failure instanceof ApiError &&
      (failure.fieldErrors.currentPassword || failure.fieldErrors.newPassword)
    ) {
      if (failure.fieldErrors.currentPassword) setCurrentError(WRONG_PASSWORD);
      if (failure.fieldErrors.newPassword) setNewError(failure.fieldErrors.newPassword);
    } else if (failure instanceof NetworkError) {
      setNewError("Couldn’t save your password. Check your connection and try again.");
    } else {
      setNewError("Couldn’t save your password. Please try again.");
    }
  }

  return (
    <Screen scroll>
      <BackLink
        label="Security"
        onPress={() => {
          if (!saving) router.back();
        }}
      />
      <View style={styles.heading}>
        <Text weight="semibold" size={28} accessibilityRole="header">
          {hasPassword ? "Change password" : "Set a password"}
        </Text>
        <Text muted style={styles.body}>
          {hasPassword
            ? "Use 8 to 128 characters. Your other devices will be signed out."
            : "Then you can sign in with your email as well as Google or GitHub."}
        </Text>
      </View>
      {hasPassword ? (
        <>
          <TextField
            label="Current password"
            value={currentPassword}
            onChangeText={(value) => {
              setCurrentPassword(value);
              setCurrentError(null);
            }}
            secureTextEntry
            autoFocus
            autoComplete="current-password"
            textContentType="password"
            maxLength={128}
            invalid={currentError !== null}
            editable={!saving}
          />
          {currentError ? <FormMessage message={currentError} indent /> : null}
        </>
      ) : null}
      <TextField
        label="New password"
        value={newPassword}
        onChangeText={(value) => {
          setNewPassword(value);
          setNewError(null);
        }}
        secureTextEntry
        autoFocus={!hasPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        maxLength={128}
        invalid={newError !== null}
        editable={!saving}
        onSubmitEditing={() => void save()}
      />
      {newError ? (
        <FormMessage message={newError} indent />
      ) : (
        <FormMessage message="8 to 128 characters" kind="hint" indent />
      )}
      {!hasPassword ? (
        <FormMessage message="Google and GitHub stay connected." kind="notice" />
      ) : null}
      <Button
        label={hasPassword ? "Update password" : "Set password"}
        busy={saving}
        onPress={() => void save()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  body: { lineHeight: 22 },
});
