import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from './client';

export function useDebounced<T>(value: T, ms = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return debounced;
}

/** Skill names for autocomplete, matched by canonical name or alias. */
export function useSkillOptions(input: string): string[] {
  const search = useDebounced(input.trim(), 200);
  const { data } = useQuery({
    queryKey: ['skills', search],
    queryFn: () => api.skills(search),
    staleTime: 5 * 60_000,
    placeholderData: (prev) => prev,
  });
  return data?.map((s) => s.name) ?? [];
}
