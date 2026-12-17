'use client';

const store = new Map<string, unknown>();

export function getAdminCache<T>(key: string): T | undefined {
  return store.get(key) as T | undefined;
}

export function setAdminCache<T>(key: string, value: T): void {
  store.set(key, value);
}

export function deleteAdminCache(key: string): void {
  store.delete(key);
}

export function clearAdminCache(): void {
  store.clear();
}
