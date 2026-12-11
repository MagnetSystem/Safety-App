import { useEffect, useState } from 'react';
import { getMyProfile } from '../services/membersService';
import { getIndustryCatalog } from '../services/adminService';
import { CATEGORY_OPTIONS, categoryLabel } from '../types';

export interface CategoryOption { key: string; label: string }

const FALLBACK: CategoryOption[] = CATEGORY_OPTIONS.map((key) => ({ key, label: categoryLabel(key) }));

/**
 * Report categories for the member's organization. Each organization type has its own list
 * (a care home is not a college), stored in the org's settings; labels come from the public catalog.
 */
export function useOrgCategories() {
  const [options, setOptions] = useState<CategoryOption[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.allSettled([getMyProfile(), getIndustryCatalog()]).then(([p, c]) => {
      if (cancelled) return;
      const profile = p.status === 'fulfilled' ? p.value : null;
      const catalog = c.status === 'fulfilled' ? c.value as unknown as { id: string; categories?: { key: string; label: string }[] }[] : [];
      const industry = profile?.organization?.industry ?? profile?.organization?.organizationType?.slug;
      const typeCategories = catalog.find((t) => t.id === industry)?.categories ?? [];
      const labels = new Map(catalog.flatMap((t) => t.categories ?? []).map((cat) => [cat.key, cat.label]));
      const keys = (profile?.organization?.settings as { categories?: string[] } | undefined)?.categories
        ?? typeCategories.map((cat) => cat.key);
      setOptions(keys.length ? keys.map((key) => ({ key, label: labels.get(key) ?? categoryLabel(key as never) })) : FALLBACK);
    });
    return () => { cancelled = true; };
  }, []);

  return options;
}
