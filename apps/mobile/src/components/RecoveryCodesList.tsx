import { recoveryCodesText } from "@repo/api";
import * as Clipboard from "expo-clipboard";
import { Pressable, Share, StyleSheet, View } from "react-native";
import { fonts, useTheme } from "../theme";
import { Checkbox } from "./Checkbox";
import { Text } from "./Text";

/**
 * Puts `text` on the phone's clipboard; answers what to tell the User. The clipboard failing is rare, but then the
 * User copies by hand.
 */
export async function copyText(text: string, done: string): Promise<string> {
  try {
    await Clipboard.setStringAsync(text);
    return done;
  } catch {
    return "Couldn’t copy. Write it down instead.";
  }
}

/** A small pill beside what it acts on, such as Copy next to the key; `label` names it for screen readers. */
export function PillButton({
  title,
  label,
  onPress,
}: {
  title: string;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        styles.pill,
        { backgroundColor: pressed ? theme.lineStrong : theme.seg },
      ]}
    >
      <Text weight="semibold" size={14}>
        {title}
      </Text>
    </Pressable>
  );
}

/**
 * A set of Recovery codes the User sees once (design M8e): the list, Copy, Share (to a password manager or notes,
 * where the web offers Download .txt) and "I've saved these codes", which the screen's main button waits for.
 */
export function RecoveryCodesList({
  codes,
  saved,
  onSavedChange,
  onNews,
}: {
  codes: string[];
  saved: boolean;
  onSavedChange: (saved: boolean) => void;
  /** Says what Copy did. */
  onNews: (message: string) => void;
}) {
  const theme = useTheme();
  return (
    <>
      <View
        accessibilityLabel="Recovery codes"
        style={[styles.codes, { backgroundColor: theme.card, borderColor: theme.line }]}
      >
        {codes.map((code) => (
          <Text key={code} size={16} style={[styles.code, { fontFamily: fonts.medium }]}>
            {code}
          </Text>
        ))}
      </View>
      <View style={styles.actions}>
        <PillButton
          title="Copy"
          label="Copy codes"
          onPress={() => void copyText(codes.join("\n"), "Recovery codes copied.").then(onNews)}
        />
        <PillButton
          title="Share"
          label="Share"
          onPress={() => void Share.share({ message: recoveryCodesText(codes) }).catch(() => {})}
        />
      </View>
      <Checkbox label="I’ve saved these codes" checked={saved} onChange={onSavedChange} />
    </>
  );
}

const styles = StyleSheet.create({
  codes: {
    flexDirection: "row",
    flexWrap: "wrap",
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 14,
    paddingHorizontal: 18,
    rowGap: 8,
  },
  code: { width: "50%", letterSpacing: 1 },
  actions: { flexDirection: "row", gap: 10 },
  pill: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8 },
});
