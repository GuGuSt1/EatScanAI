"use client";

/**
 * Couche de stockage isolée par compte utilisateur :
 * - Sans compte connecté (`activeUserId === null`) : aucune écriture dans localStorage,
 *   uniquement en mémoire vive (effacé dès le rechargement de la page).
 * - Avec un compte connecté : stockage isolé sous `eatscanai:u:<userId>:<key>`
 *   et synchronisé automatiquement avec PostgreSQL via CloudSyncManager.
 */

const ACCOUNT_EVENTS = [
  "eatscanai-diary-updated",
  "eatscanai-plan-updated",
  "eatscanai-recipes-updated",
  "eatscanai-favorites-updated",
  "eatscanai-weight-updated",
  "eatscanai-profile-updated",
  "eatscanai-notifications-updated",
] as const;

const LEGACY_KEYS = [
  "eatscanai.diary.v1",
  "eatscanai.weekly-plan.v1",
  "eatscanai.recipes.v1",
  "eatscanai.favorite-recipes.v1",
  "eatscanai.weight-log.v1",
  "eatscanai.profile.v1",
  "eatscanai.meal-photos.v2",
  "eatscanai.notifications.settings.v1",
  "eatscanai.notifications.dismissed.v1",
  "eatscanai.notifications.sent_push.v1",
];

let activeUserId: string | null = null;
const guestMemoryStore = new Map<string, string>();
let legacyCleaned = false;

function scopedKey(userId: string, baseKey: string): string {
  return `eatscanai:u:${userId}:${baseKey}`;
}

function cleanLegacyGlobalKeys() {
  if (legacyCleaned || typeof window === "undefined") return;
  legacyCleaned = true;
  try {
    for (const k of LEGACY_KEYS) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getActiveStorageUserId(): string | null {
  return activeUserId;
}

export function broadcastAccountStorageRefresh() {
  if (typeof window === "undefined") return;
  for (const evt of ACCOUNT_EVENTS) {
    window.dispatchEvent(new Event(evt));
  }
}

export function setActiveStorageUser(userId: string | null) {
  cleanLegacyGlobalKeys();
  if (activeUserId === userId) return;
  activeUserId = userId;
  guestMemoryStore.clear();
  broadcastAccountStorageRefresh();
}

export function readAccountItem(baseKey: string): string | null {
  if (typeof window === "undefined") return null;
  cleanLegacyGlobalKeys();
  if (!activeUserId) {
    return guestMemoryStore.get(baseKey) ?? null;
  }
  try {
    return window.localStorage.getItem(scopedKey(activeUserId, baseKey));
  } catch {
    return null;
  }
}

export function writeAccountItem(baseKey: string, value: string): void {
  if (typeof window === "undefined") return;
  cleanLegacyGlobalKeys();
  if (!activeUserId) {
    // Mode invité : aucune persistance disque/localStorage
    guestMemoryStore.set(baseKey, value);
    return;
  }
  try {
    window.localStorage.setItem(scopedKey(activeUserId, baseKey), value);
  } catch {
    // Ignore quota errors
  }
}

export function removeAccountItem(baseKey: string): void {
  if (typeof window === "undefined") return;
  if (!activeUserId) {
    guestMemoryStore.delete(baseKey);
    return;
  }
  try {
    window.localStorage.removeItem(scopedKey(activeUserId, baseKey));
  } catch {
    // Ignore storage errors
  }
}

export function readAccountJson<T>(baseKey: string, fallback: T): T {
  const raw = readAccountItem(baseKey);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeAccountJson(baseKey: string, value: unknown): void {
  writeAccountItem(baseKey, JSON.stringify(value));
}
