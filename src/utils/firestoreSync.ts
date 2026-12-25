/**
 * Pure helper utilities for Firestore serialization and minimal diff syncing.
 * Decoupled from Firebase SDK so they can be unit tested directly with node:test.
 */

export interface CollectionDiff<T extends { id: string }> {
  upserts: T[];
  deletes: string[];
}

/**
 * Recursively strips keys with `undefined` values because Firestore rejects
 * `undefined` anywhere inside document payloads.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as unknown as T;
  }

  if (typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (val !== undefined) {
        result[key] = sanitizeForFirestore(val);
      }
    }
    return result as T;
  }

  return value;
}

/**
 * Computes exact document upserts and deletions between two arrays of keyed entities.
 * Uses canonical JSON comparison after sanitization to avoid redundant Firestore writes.
 */
export function computeCollectionDiff<T extends { id: string }>(
  prevItems: T[],
  nextItems: T[]
): CollectionDiff<T> {
  const prevMap = new Map<string, string>();
  for (const item of prevItems) {
    prevMap.set(item.id, JSON.stringify(sanitizeForFirestore(item)));
  }

  const nextIds = new Set<string>();
  const upserts: T[] = [];

  for (const item of nextItems) {
    nextIds.add(item.id);
    const sanitized = sanitizeForFirestore(item);
    const serialized = JSON.stringify(sanitized);
    if (prevMap.get(item.id) !== serialized) {
      upserts.push(sanitized);
    }
  }

  const deletes: string[] = [];
  for (const prevId of prevMap.keys()) {
    if (!nextIds.has(prevId)) {
      deletes.push(prevId);
    }
  }

  return { upserts, deletes };
}

/**
 * Splits an array of operations into chunks safely below Firestore's 500-op WriteBatch limit.
 */
export function chunkOperations<T>(items: T[], maxBatchSize = 400): T[][] {
  if (items.length === 0) return [];
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += maxBatchSize) {
    chunks.push(items.slice(i, i + maxBatchSize));
  }
  return chunks;
}
