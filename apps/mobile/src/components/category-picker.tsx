import { Pressable, StyleSheet, View } from 'react-native';

import type { Category } from '@/api/client';
import { ThemedText } from '@/components/themed-text';
import { Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { CATEGORIES, categoryLabel } from '@/report/categories';

type CategoryPickerProps = {
  value: Category | null;
  onChange: (category: Category) => void;
  disabled?: boolean;
};

/** One button per category of the contract (see src/report/categories.ts). */
export function CategoryPicker({ value, onChange, disabled }: CategoryPickerProps) {
  const theme = useTheme();

  return (
    <View style={styles.row} accessibilityRole="radiogroup">
      {CATEGORIES.map((category) => {
        const selected = category === value;
        return (
          <Pressable
            key={category}
            onPress={() => onChange(category)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityState={{ selected, disabled }}
            style={({ pressed }) => [
              styles.chip,
              { backgroundColor: theme.backgroundElement, borderColor: theme.backgroundSelected },
              selected && styles.chipSelected,
              pressed && styles.pressed,
            ]}>
            <ThemedText type="small" style={selected ? styles.textSelected : undefined}>
              {categoryLabel(category)}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.two,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  chipSelected: {
    backgroundColor: '#208AEF',
    borderColor: '#208AEF',
  },
  textSelected: {
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.7,
  },
});
