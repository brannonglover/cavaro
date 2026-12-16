import { Pressable, StyleSheet, Text } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, spacing } from '../theme';

/**
 * A slim one-line reminder that the user is a guest. Deliberately quiet (no
 * card fill, muted copy, one gold call to action) so it stays visible on Home
 * without competing with the content below it.
 */
export default function GuestAccountBanner({ onCreateAccount }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.strip, pressed && styles.pressed]}
      onPress={onCreateAccount}
      accessibilityRole="button"
      accessibilityLabel="Guest mode. Sign up to back up your collection."
      hitSlop={4}
    >
      <MaterialCommunityIcons name="cloud-upload-outline" size={16} color={colors.goldMuted} />
      <Text style={styles.message} numberOfLines={1}>
        Guest mode · Back up your collection
      </Text>
      <Text style={styles.action}>Sign up</Text>
      <MaterialCommunityIcons name="chevron-right" size={16} color={colors.gold} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: spacing.xs + 2,
    paddingVertical: spacing.xs + 2,
    paddingLeft: spacing.md - 4,
    paddingRight: spacing.sm,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.gold + '40',
    marginBottom: spacing.lg,
  },
  pressed: {
    backgroundColor: colors.gold + '14',
  },
  message: {
    flexShrink: 1,
    fontSize: 13,
    color: colors.textMuted,
  },
  action: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.gold,
    marginLeft: spacing.xs,
  },
});
