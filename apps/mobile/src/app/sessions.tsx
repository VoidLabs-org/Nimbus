import {
  activityText,
  ApiError,
  NETWORK_ERROR,
  NetworkError,
  sessionName,
  signedInText,
  signOutDevicesLabel,
} from "@repo/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";
import { BackLink } from "../components/BackLink";
import { Button } from "../components/Button";
import { FormMessage } from "../components/FormMessage";
import { Screen } from "../components/Screen";
import { SettingsGroup } from "../components/SettingsRows";
import { Sheet } from "../components/Sheet";
import { Text } from "../components/Text";
import { Toast } from "../components/Toast";
import { SESSIONS } from "../security";
import type { SessionInfo } from "../session/client";
import { useSession } from "../session/session";
import { useTheme } from "../theme";

/**
 * Where you're signed in (designs M8g, M8h), as on the web: this phone first, marked as this device (the server names
 * it "Nimbus for Android", "Nimbus for iPhone" or "Nimbus for iPad"), then every other Session with when it signed in
 * and was last active. Each other one signs out on its own; "Sign out all other devices" asks first, naming them.
 */
export default function Sessions() {
  const theme = useTheme();
  const { api } = useSession();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: SESSIONS, queryFn: () => api.sessions() });
  const [signingOut, setSigningOut] = useState<string | null>(null);
  // The devices the sheet was opened with: what the User agrees to is what they were shown, not a later read.
  const [confirming, setConfirming] = useState<SessionInfo[] | null>(null);
  const [signingOutOthers, setSigningOutOthers] = useState(false);
  const [othersError, setOthersError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ message: string; key: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Only for the date of a sign-in (and whether it was this year); how long ago comes from the server.
  const now = new Date(query.dataUpdatedAt);
  const busy = signingOut !== null || signingOutOthers;

  function news(message: string) {
    setToast((current) => ({ message, key: String(Number(current?.key ?? 0) + 1) }));
  }

  async function signOut(session: SessionInfo) {
    setSigningOut(session.id);
    setError(null);
    try {
      await api.endSession(session.id);
      news(`Signed out ${sessionName(session, now)}.`);
      await queryClient.invalidateQueries({ queryKey: SESSIONS });
    } catch (failure) {
      // A 401 means this phone's Session ended too: the app is on "Your session expired" already.
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.status === 404) {
        // Over already (another device did it, or it expired): what's left is in the list.
        news(`${sessionName(session, now)} was already signed out.`);
        await queryClient.invalidateQueries({ queryKey: SESSIONS });
      } else {
        setError(
          failure instanceof NetworkError
            ? NETWORK_ERROR
            : "Couldn’t sign out that device. Please try again.",
        );
      }
    } finally {
      setSigningOut(null);
    }
  }

  async function signOutOthers() {
    setSigningOutOthers(true);
    setOthersError(null);
    try {
      await api.endOtherSessions();
      await queryClient.invalidateQueries({ queryKey: SESSIONS });
      setConfirming(null);
      news("Signed out your other devices.");
    } catch (failure) {
      if (!(failure instanceof ApiError && failure.status === 401)) {
        setOthersError(
          failure instanceof NetworkError
            ? NETWORK_ERROR
            : "Couldn’t sign out your other devices. Please try again.",
        );
      }
    } finally {
      setSigningOutOthers(false);
    }
  }

  const sessions = query.data;
  const others = sessions?.filter((session) => !session.current) ?? [];
  return (
    <Screen scroll overlay={toast ? <Toast key={toast.key} message={toast.message} /> : null}>
      <BackLink label="Security" onPress={() => router.back()} />
      <View style={styles.heading}>
        <Text weight="semibold" size={28} accessibilityRole="header">
          Where you’re signed in
        </Text>
        <Text muted style={styles.body}>
          Sign out anything you don’t recognise.
        </Text>
      </View>
      {sessions ? (
        <>
          <SettingsGroup>
            {sessions.map((session, index) => (
              <View
                key={session.id}
                style={[styles.row, index > 0 && [styles.divided, { borderTopColor: theme.line }]]}
              >
                <View style={styles.text}>
                  <View style={styles.name}>
                    <Text weight="medium" size={16} style={styles.device}>
                      {session.device}
                    </Text>
                    {session.current ? (
                      <View style={[styles.badge, { backgroundColor: theme.colorAccent100 }]}>
                        <Text
                          weight="semibold"
                          size={11}
                          style={{
                            color: theme.dark ? theme.colorAccent700 : theme.colorAccent800,
                          }}
                        >
                          This device
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text muted size={13}>
                    {signedInText(session.startedAt, now)} · {activityText(session)}
                  </Text>
                </View>
                {session.current ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Sign out ${sessionName(session, now)}`}
                    accessibilityState={{ disabled: busy, busy: signingOut === session.id }}
                    disabled={busy}
                    onPress={() => void signOut(session)}
                    hitSlop={6}
                    style={({ pressed }) => [
                      styles.pill,
                      { backgroundColor: pressed ? theme.lineStrong : theme.seg },
                      busy && styles.dimmed,
                    ]}
                  >
                    {signingOut === session.id ? (
                      <ActivityIndicator size="small" color={theme.colorText} />
                    ) : (
                      <Text weight="semibold" size={14}>
                        Sign out
                      </Text>
                    )}
                  </Pressable>
                )}
              </View>
            ))}
          </SettingsGroup>
          {error ? <FormMessage message={error} /> : null}
          {others.length === 0 ? (
            <Text muted style={styles.alone}>
              You’re not signed in anywhere else.
            </Text>
          ) : (
            <Button
              label="Sign out all other devices"
              variant="secondary"
              disabled={busy}
              onPress={() => {
                setOthersError(null);
                setConfirming(others);
              }}
            />
          )}
        </>
      ) : query.isError ? (
        <>
          <FormMessage message="Couldn’t load where you’re signed in." />
          <Button label="Try again" onPress={() => void query.refetch()} />
        </>
      ) : (
        <ActivityIndicator style={styles.loading} color={theme.colorText} />
      )}

      <Sheet
        open={confirming !== null}
        onClose={() => {
          if (!signingOutOthers) setConfirming(null);
        }}
      >
        <Text weight="semibold" size={22} accessibilityRole="header">
          Sign out all other devices?
        </Text>
        <Text muted style={styles.body}>
          You stay signed in on this phone. Each one below is signed out the next time it renews its
          sign-in, within 15 minutes.
        </Text>
        {(confirming ?? []).map((session) => (
          <Text key={session.id} size={15}>
            {sessionName(session, now)}
          </Text>
        ))}
        {othersError ? <FormMessage message={othersError} /> : null}
        <Button
          label={signOutDevicesLabel(confirming?.length ?? 0)}
          variant="danger"
          busy={signingOutOthers}
          onPress={() => void signOutOthers()}
        />
        <Button
          label="Cancel"
          variant="secondary"
          disabled={signingOutOthers}
          onPress={() => setConfirming(null)}
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 6 },
  body: { lineHeight: 22 },
  row: {
    minHeight: 64,
    paddingHorizontal: 18,
    paddingVertical: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  text: { flex: 1, minWidth: 0, gap: 2 },
  name: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  device: { flexShrink: 1 },
  badge: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minWidth: 92,
    alignItems: "center",
  },
  dimmed: { opacity: 0.6 },
  alone: { textAlign: "center" },
  loading: { marginTop: 48 },
});
