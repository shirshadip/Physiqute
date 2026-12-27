/**
 * Persistent binary asset store backed by IndexedDB in the browser
 * (with an in-memory Map fallback for SSR and Bun tests).
 * Keeps large GLB/GLTF/OBJ/STL/FBX/PLY binary files separate from scene JSON metadata.
 */

import type { SupportedAssetFormat } from "./scene-types";

export const MAX_ASSET_FILE_BYTES = 50 * 1024 * 1024; // 50 MB safety cap
export const SUPPORTED_ASSET_EXTENSIONS: readonly SupportedAssetFormat[] = [
  "glb",
  "gltf",
  "obj",
  "stl",
  "fbx",
  "ply",
];

export interface StoredAssetBlob {
  assetId: string;
  fileName: string;
  format: SupportedAssetFormat;
  sizeBytes: number;
  uploadedAt: string;
  data: ArrayBuffer;
  /** Optional sidecar textures/bins dropped alongside .gltf or .obj */
  companionFiles?: Array<{ name: string; data: ArrayBuffer }>;
}

const DB_NAME = "physiqute_assets_v1";
const STORE_NAME = "blobs";
const memoryFallback = new Map<string, StoredAssetBlob>();

export function detectAssetFormat(fileName: string): SupportedAssetFormat | null {
  const dot = fileName.lastIndexOf(".");
  if (dot < 0) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return (SUPPORTED_ASSET_EXTENSIONS as readonly string[]).includes(ext)
    ? (ext as SupportedAssetFormat)
    : null;
}

export function validateAssetFile(file: { name: string; size: number }): {
  ok: true;
  format: SupportedAssetFormat;
} | {
  ok: false;
  error: string;
} {
  const format = detectAssetFormat(file.name);
  if (!format) {
    return {
      ok: false,
      error: `Unsupported format for "${file.name}". Supported: ${SUPPORTED_ASSET_EXTENSIONS.map((e) => `.${e}`).join(", ")}.`,
    };
  }
  if (file.size <= 0) {
    return { ok: false, error: `"${file.name}" is empty (0 bytes).` };
  }
  if (file.size > MAX_ASSET_FILE_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" exceeds the ${Math.round(MAX_ASSET_FILE_BYTES / (1024 * 1024))} MB client safety limit.`,
    };
  }
  return { ok: true, format };
}

/** Checks parsed .gltf JSON for unsafe external URLs or script payloads. */
export function validateGltfJsonSafety(jsonText: string): { ok: true } | { ok: false; error: string } {
  try {
    const doc = JSON.parse(jsonText) as Record<string, unknown>;
    if (!doc || typeof doc !== "object") {
      return { ok: false, error: "Invalid GLTF: root must be a JSON object." };
    }
    const checkUris = (arr: unknown, label: string): string | null => {
      if (!Array.isArray(arr)) return null;
      for (const item of arr) {
        if (!item || typeof item !== "object") continue;
        const uri = (item as Record<string, unknown>).uri;
        if (typeof uri !== "string") continue;
        const trimmed = uri.trim().toLowerCase();
        if (trimmed.startsWith("javascript:") || trimmed.startsWith("vbscript:")) {
          return `Blocked unsafe ${label} URI scheme in GLTF file.`;
        }
        if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
          return `External network ${label} URI blocked for security. Embed assets in a .glb or drop sidecar files together.`;
        }
      }
      return null;
    };
    const bufErr = checkUris(doc.buffers, "buffer");
    if (bufErr) return { ok: false, error: bufErr };
    const imgErr = checkUris(doc.images, "image");
    if (imgErr) return { ok: false, error: imgErr };
    return { ok: true };
  } catch {
    return { ok: false, error: "Invalid GLTF JSON syntax." };
  }
}

function hasIndexedDB(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openAssetDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "assetId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB asset store."));
  });
}

export async function putAssetBlob(record: StoredAssetBlob): Promise<void> {
  memoryFallback.set(record.assetId, record);
  if (!hasIndexedDB()) return;
  const db = await openAssetDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to persist asset blob."));
    };
  });
}

export async function getAssetBlob(assetId: string): Promise<StoredAssetBlob | null> {
  const cached = memoryFallback.get(assetId);
  if (cached) return cached;
  if (!hasIndexedDB()) return null;
  const db = await openAssetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(assetId);
    req.onsuccess = () => {
      db.close();
      const found = (req.result as StoredAssetBlob | undefined) ?? null;
      if (found) memoryFallback.set(assetId, found);
      resolve(found);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error("Failed to load asset blob."));
    };
  });
}

export async function listStoredAssets(): Promise<Array<Omit<StoredAssetBlob, "data">>> {
  if (!hasIndexedDB()) {
    return Array.from(memoryFallback.values()).map(({ data: _omit, ...meta }) => {
      void _omit;
      return meta;
    });
  }
  const db = await openAssetDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      db.close();
      const rows = (req.result as StoredAssetBlob[]) ?? [];
      resolve(
        rows.map(({ data: _omit, ...meta }) => {
          void _omit;
          return meta;
        })
      );
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error("Failed to list stored assets."));
    };
  });
}

export async function deleteAssetBlob(assetId: string): Promise<void> {
  memoryFallback.delete(assetId);
  if (!hasIndexedDB()) return;
  const db = await openAssetDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(assetId);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to delete asset blob."));
    };
  });
}

export async function clearAssetStore(): Promise<void> {
  memoryFallback.clear();
  if (!hasIndexedDB()) return;
  const db = await openAssetDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error("Failed to clear asset store."));
    };
  });
}
