import { passwordChangedText, RECOVERY_CODES } from "@repo/api";
import { useQuery } from "@tanstack/react-query";
import { router, useLocalSearchParams } from "expo-router";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Screen } from "../components/Screen";
import { SettingsGroup, SettingsRow } from "../components/SettingsRows";
import { Text } from "../components/Text";
import { Toast } from "../components/Toast";
import { SESSIONS, TWO_STEP } from "../security";
import { useSession } from "../session/session";

const LOAD_FAILED = "Couldn’t load. Tap to try again.";

/**
 * Security (design M8a): the password, Two-step verification and its Recovery codes, and where the User is signed in;
 * each row opens its own screen. Coming back from signing in again to set up Two-step verification (`setup=two-step`)
 * goes straight on to the setup, as on the web.
 */
export default function Security() {
  const { state, api } = useSession();
  const params = useLocalSearchParams<{ news?: string; at?: string; setup?: string }>();
  const twoStep = useQuery({ queryKey: TWO_STEP, queryFn: () => api.twoStep() });
  const sessions = useQuery({ queryKey: SESSIONS, queryFn: () => api.sessions() });
  // "Last changed" counts from when the screen opened, as on the web; a password changed since is newer, so it reads
  // "just now".
  const [openedAt] = useState(() => new Date());

  const setupAsked = params.setup === "two-step";
  const handled = useRef(false);
  const loaded = twoStep.data;
  useEffect(() => {
    if (!setupAsked || handled.current || loaded === undefined) return;
    handled.current = true;
    router.setParams({ setup: undefined });
    if (!loaded.enabled) router.push("/two-step-setup");
  }, [setupAsked, loaded]);

  if (state.kind !== "signedIn") return null;
  const { user } = state;
  const toast = params.news && params.at ? { message: params.news, key: params.at } : null;

  const passwordDetail = !user.hasPassword
    ? "Not set · you sign in with Google or GitHub"
    : user.passwordChangedAt
      ? passwordChangedText(user.passwordChangedAt, openedAt)
      : "Set";

  const status = twoStep.data;
  const count = sessions.data?.length;
  return (
    <Screen scroll overlay={toast ? <Toast key={toast.key} message={toast.message} /> : null}>
      <BackLink label="Settings" onPress={() => router.back()} />
      <Text weight="semibold" size={32} accessibilityRole="header">
        Security
      </Text>

      <Group label="Sign-in">
        <SettingsRow
          title="Password"
          detail={passwordDetail}
          onPress={() => router.push("/password")}
        />
      </Group>

      <Group label="Two-step">
        <SettingsRow
          title="Two-step verification"
          detail={
            status
              ? status.enabled
                ? "On · authenticator app"
                : "Off · use an authenticator app"
              : twoStep.isError
                ? LOAD_FAILED
                : "Loading…"
          }
          onPress={() => {
            if (!status) void twoStep.refetch();
            else router.push(status.enabled ? "/two-step-off" : "/two-step-setup");
          }}
        />
        {status?.enabled ? (
          <SettingsRow
            title="Recovery codes"
            detail={`${status.recoveryCodesLeft ?? 0} of ${RECOVERY_CODES} left`}
            onPress={() => router.push("/recovery-codes")}
            divided
          />
        ) : null}
      </Group>

      <Group label="Sessions">
        <SettingsRow
          title="Where you’re signed in"
          detail={
            count !== undefined
              ? `${count} ${count === 1 ? "session" : "sessions"}`
              : sessions.isError
                ? LOAD_FAILED
                : "Loading…"
          }
          onPress={() => {
            if (count === undefined) void sessions.refetch();
            else router.push("/sessions");
          }}
        />
      </Group>
    </Screen>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text muted size={13} weight="semibold" style={styles.label}>
        {label}
      </Text>
      <SettingsGroup>{children}</SettingsGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  label: { paddingLeft: 18, textTransform: "uppercase", letterSpacing: 1 },
});
