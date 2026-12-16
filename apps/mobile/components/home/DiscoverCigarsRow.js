import { FlatList, StyleSheet, Text, View } from 'react-native';
import { CigarImage, PressableScale, SectionHeader } from '../ui';
import { hapticLight } from '../../lib/haptics';
import { borderRadius, colors, spacing, typography } from '../../theme';

const TILE_WIDTH = 136;
const IMAGE_HEIGHT = 150;

function DiscoverTile({ cigar, onPress }) {
  return (
    <PressableScale
      onPress={() => {
        hapticLight();
        onPress(cigar);
      }}
      scaleTo={0.97}
      style={styles.tile}
      accessibilityLabel={`${cigar.brand} ${cigar.name}`}
    >
      <View style={styles.imageWrap}>
        <CigarImage
          imageUrl={cigar.image}
          wrapper={cigar.wrapper}
          variant="inventory"
          style={styles.image}
        />
      </View>
      <View style={styles.copy}>
        <Text style={styles.brand} numberOfLines={1}>
          {cigar.brand}
        </Text>
        <Text style={styles.name} numberOfLines={2}>
          {cigar.name}
        </Text>
      </View>
    </PressableScale>
  );
}

/**
 * Horizontal row of catalog cigars for a new user's Home, so the screen has
 * something to browse before they add anything.
 */
export default function DiscoverCigarsRow({ cigars, onPressCigar, style }) {
  if (!cigars?.length) return null;

  return (
    <View style={style}>
      {/* Shown before the user has a palate, so the copy promises tasting notes
          (which every catalog cigar has) rather than a taste match. */}
      <SectionHeader
        title="Discover Cigars"
        subtitle="Tap one for tasting notes, then add it to your humidor"
      />
      <FlatList
        horizontal
        data={cigars}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => <DiscoverTile cigar={item} onPress={onPressCigar} />}
        showsHorizontalScrollIndicator={false}
        // Bleed to the screen edges; ScreenContainer pads 24pt each side.
        style={styles.list}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    marginHorizontal: -spacing.lg,
  },
  listContent: {
    paddingHorizontal: spacing.lg,
  },
  separator: {
    width: spacing.md,
  },
  tile: {
    width: TILE_WIDTH,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceWarm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(143, 116, 64, 0.45)',
    overflow: 'hidden',
  },
  imageWrap: {
    height: IMAGE_HEIGHT,
    backgroundColor: colors.surface,
  },
  image: {
    ...StyleSheet.absoluteFillObject,
  },
  copy: {
    padding: spacing.sm,
    gap: 2,
    minHeight: 64,
  },
  brand: {
    ...typography.caption,
    color: colors.goldMuted,
  },
  name: {
    ...typography.body,
    color: colors.text,
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 18,
  },
});
