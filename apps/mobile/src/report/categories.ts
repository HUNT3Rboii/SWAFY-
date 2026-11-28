import type { Category } from '@/api/client';

/**
 * The text shown for each category.
 *
 * The keys are checked against the contract: `satisfies Record<Category, ...>` makes TypeScript
 * fail (and CI with it) if a category from the generated client is missing here, or if this
 * object has a category the contract does not know. So the list can never drift from the API.
 *
 * Example: if the contract adds "flooding", `npx tsc --noEmit` reports
 * "Property 'flooding' is missing" until a label is added below.
 */
const CATEGORY_LABELS = {
  pothole: 'Pothole',
  trash: 'Trash',
  graffiti: 'Graffiti',
  broken_light: 'Broken light',
  other: 'Other',
} as const satisfies Record<Category, string>;

/** Every category of the contract, in the order above. */
export const CATEGORIES = Object.keys(CATEGORY_LABELS) as Category[];

export function categoryLabel(category: Category): string {
  return CATEGORY_LABELS[category];
}
