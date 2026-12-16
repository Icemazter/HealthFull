import { homeColors, space, TOUCH } from '@/components/home/theme';
import { FoodEntry } from '@/hooks/use-food-manager';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface FoodEntryCardProps {
  item: FoodEntry;
  isDark: boolean;
  diabetesMode: boolean;
  isFavorite: boolean;
  onRemove: (id: string) => void;
  onToggleFavorite: (item: FoodEntry) => void;
  onEdit?: (item: FoodEntry) => void;
  /** Hairline above the row (every row in a meal group but the first) */
  divider?: boolean;
}

const r = (n: number | undefined) => Math.round(n ?? 0);
// Non-breaking spaces keep each "P 22g" together, and a wrapped line never starts with "·"
const SEP = '\u00a0· ';
const m = (label: string, n: number | undefined) => `${label}\u00a0${r(n)}g`;

/** One logged food: tap it to edit; quiet favourite and delete buttons. */
export const FoodEntryCard = React.memo(
  ({ item, isDark, diabetesMode, isFavorite, onRemove, onToggleFavorite, onEdit, divider }: FoodEntryCardProps) => {
    const c = homeColors(isDark);
    const iconColor = c.sub;

    return (
      <View style={[styles.row, divider && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.border }]}>
        <Pressable
          disabled={!onEdit}
          accessibilityRole={onEdit ? 'button' : undefined}
          accessibilityLabel={onEdit ? `Edit ${item.name}` : undefined}
          accessibilityHint={onEdit ? 'Change the amount, macros or meal' : undefined}
          onPress={() => onEdit?.(item)}
          style={({ pressed }) => [styles.content, pressed && { opacity: 0.6 }]}>
          <Text style={[styles.name, { color: c.text }]} numberOfLines={2}>
            {item.name}
          </Text>
          {diabetesMode ? (
            <Text style={[styles.macros, { color: c.sub }]}>
              <Text style={[styles.strong, { color: c.macro.carbs }]}>{`${r(item.carbs)}\u00a0g\u00a0carbs`}</Text>
              {[`${r(item.calories)}\u00a0kcal`, m('P', item.protein), m('F', item.fat), m('Fi', item.fiber)].map((t) => `${SEP}${t}`).join('')}
            </Text>
          ) : (
            <Text style={[styles.macros, { color: c.sub }]}>
              <Text style={[styles.strong, { color: c.text }]}>{`${r(item.calories)}\u00a0kcal`}</Text>
              {[m('P', item.protein), m('C', item.carbs), m('F', item.fat), m('Fi', item.fiber)].map((t) => `${SEP}${t}`).join('')}
            </Text>
          )}
        </Pressable>
        <View style={styles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isFavorite ? `Remove ${item.name} from favorites` : `Add ${item.name} to favorites`}
            accessibilityState={{ selected: isFavorite }}
            style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: c.quiet }]}
            onPress={() => onToggleFavorite(item)}>
            <MaterialCommunityIcons name={isFavorite ? 'star' : 'star-outline'} size={20} color={isFavorite ? c.star : iconColor} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Delete ${item.name}`}
            style={({ pressed }) => [styles.iconBtn, pressed && { backgroundColor: c.quiet }]}
            onPress={() => onRemove(item.id)}>
            <MaterialCommunityIcons name="trash-can-outline" size={20} color={iconColor} />
          </Pressable>
        </View>
      </View>
    );
  },
  (prev, next) =>
    // Re-render when the entry itself changes (an edit keeps the same id)
    prev.item === next.item &&
    prev.isFavorite === next.isFavorite &&
    prev.diabetesMode === next.diabetesMode &&
    prev.isDark === next.isDark &&
    prev.divider === next.divider &&
    prev.onEdit === next.onEdit &&
    prev.onRemove === next.onRemove &&
    prev.onToggleFavorite === next.onToggleFavorite
);

FoodEntryCard.displayName = 'FoodEntryCard';

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: space.sm,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    gap: space.xs,
  },
  content: { flex: 1, minWidth: 0, minHeight: TOUCH, justifyContent: 'center', paddingVertical: space.xs },
  name: { fontSize: 15, fontWeight: '600', lineHeight: 20 },
  macros: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  strong: { fontWeight: '700' },
  actions: { flexDirection: 'row', alignItems: 'center' },
  iconBtn: {
    width: TOUCH,
    height: TOUCH,
    borderRadius: TOUCH / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
