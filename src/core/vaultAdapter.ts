import type {
  AttachmentRecord,
  VaultAdapter,
  VaultChangeEvent,
  VaultConfig,
  VaultFile,
  VaultMeta,
} from '../types/graphite';
import {
  createDefaultConfig,
  getStarterAttachments,
  getStarterFiles,
} from './starterVault';

const DB_NAME = 'graphite_vault_db_v1';
const DB_VERSION = 1;
const STORE_VAULTS = 'vaults';
const STORE_FILES = 'files';
const STORE_ATTACHMENTS = 'attachments';
const STORE_CONFIG = 'config';
const ACTIVE_VAULT_KEY = 'graphite_active_vault_id';

interface StoredFile extends VaultFile {
  key: string; // `${vaultId}::${path}`
  vaultId: string;
}

interface StoredAttachment extends AttachmentRecord {
  key: string;
  vaultId: string;
}

interface StoredConfig {
  vaultId: string;
  config: VaultConfig;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VAULTS)) {
        db.createObjectStore(STORE_VAULTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        const s = db.createObjectStore(STORE_FILES, { keyPath: 'key' });
        s.createIndex('by_vault', 'vaultId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_ATTACHMENTS)) {
        const s = db.createObjectStore(STORE_ATTACHMENTS, { keyPath: 'key' });
        s.createIndex('by_vault', 'vaultId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_CONFIG)) {
        db.createObjectStore(STORE_CONFIG, { keyPath: 'vaultId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function reqPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

class IndexedDbVaultAdapter implements VaultAdapter {
  readonly runtime = 'browser' as const;
  private dbPromise: Promise<IDBDatabase>;
  private activeVaultId = '';
  private listeners = new Set<(event: VaultChangeEvent) => void>();
  private urlCache = new Map<string, string>();
  private initPromise: Promise<void>;

  constructor() {
    this.dbPromise = openDatabase();
    this.initPromise = this.bootstrap();
  }

  private async bootstrap() {
    const db = await this.dbPromise;
    const vaults = await reqPromise<VaultMeta[]>(
      db.transaction(STORE_VAULTS, 'readonly').objectStore(STORE_VAULTS).getAll()
    );
    const savedActive = localStorage.getItem(ACTIVE_VAULT_KEY);

    if (vaults.length === 0) {
      const starter = await this.createVaultInternal('Personal Vault', true);
      this.activeVaultId = starter.id;
      localStorage.setItem(ACTIVE_VAULT_KEY, starter.id);
      return;
    }

    if (savedActive && vaults.some((v) => v.id === savedActive)) {
      this.activeVaultId = savedActive;
    } else {
      this.activeVaultId = vaults[0].id;
      localStorage.setItem(ACTIVE_VAULT_KEY, vaults[0].id);
    }
  }

  private emit(event: VaultChangeEvent) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private fileKey(path: string): string {
    return `${this.activeVaultId}::${path}`;
  }

  private async createVaultInternal(name: string, seedStarter: boolean): Promise<VaultMeta> {
    const db = await this.dbPromise;
    const now = Date.now();
    const meta: VaultMeta = {
      id: `vault-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || 'Untitled Vault',
      createdAt: now,
      updatedAt: now,
    };

    const tx = db.transaction(
      [STORE_VAULTS, STORE_FILES, STORE_ATTACHMENTS, STORE_CONFIG],
      'readwrite'
    );
    tx.objectStore(STORE_VAULTS).put(meta);
    tx.objectStore(STORE_CONFIG).put({ vaultId: meta.id, config: createDefaultConfig() });

    if (seedStarter) {
      for (const f of getStarterFiles()) {
        const stored: StoredFile = { ...f, key: `${meta.id}::${f.path}`, vaultId: meta.id };
        tx.objectStore(STORE_FILES).put(stored);
      }
      for (const a of getStarterAttachments()) {
        const stored: StoredAttachment = { ...a, key: `${meta.id}::${a.path}`, vaultId: meta.id };
        tx.objectStore(STORE_ATTACHMENTS).put(stored);
      }
    }

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    return meta;
  }

  async listVaults(): Promise<VaultMeta[]> {
    await this.initPromise;
    const db = await this.dbPromise;
    const list = await reqPromise<VaultMeta[]>(
      db.transaction(STORE_VAULTS, 'readonly').objectStore(STORE_VAULTS).getAll()
    );
    return list.sort((a, b) => a.createdAt - b.createdAt);
  }

  getActiveVaultId(): string {
    return this.activeVaultId;
  }

  async createVault(name: string, seedStarter = false): Promise<VaultMeta> {
    await this.initPromise;
    return this.createVaultInternal(name, seedStarter);
  }

  async renameVault(vaultId: string, name: string): Promise<void> {
    await this.initPromise;
    const db = await this.dbPromise;
    const store = db.transaction(STORE_VAULTS, 'readwrite').objectStore(STORE_VAULTS);
    const existing = await reqPromise<VaultMeta | undefined>(store.get(vaultId));
    if (!existing) return;
    await reqPromise(store.put({ ...existing, name: name.trim() || existing.name, updatedAt: Date.now() }));
  }

  async deleteVault(vaultId: string): Promise<void> {
    await this.initPromise;
    const db = await this.dbPromise;
    const vaults = await this.listVaults();
    if (vaults.length <= 1) return;

    const tx = db.transaction(
      [STORE_VAULTS, STORE_FILES, STORE_ATTACHMENTS, STORE_CONFIG],
      'readwrite'
    );
    tx.objectStore(STORE_VAULTS).delete(vaultId);
    tx.objectStore(STORE_CONFIG).delete(vaultId);

    const fileIndex = tx.objectStore(STORE_FILES).index('by_vault');
    const fileKeys = await reqPromise<IDBValidKey[]>(fileIndex.getAllKeys(vaultId));
    for (const k of fileKeys) tx.objectStore(STORE_FILES).delete(k);

    const attIndex = tx.objectStore(STORE_ATTACHMENTS).index('by_vault');
    const attKeys = await reqPromise<IDBValidKey[]>(attIndex.getAllKeys(vaultId));
    for (const k of attKeys) tx.objectStore(STORE_ATTACHMENTS).delete(k);

    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });

    if (this.activeVaultId === vaultId) {
      const next = vaults.find((v) => v.id !== vaultId)!;
      await this.setActiveVault(next.id);
    }
  }

  async setActiveVault(vaultId: string): Promise<void> {
    await this.initPromise;
    this.activeVaultId = vaultId;
    localStorage.setItem(ACTIVE_VAULT_KEY, vaultId);
    this.revokeAllUrls();
    this.emit({ type: 'config' });
  }

  private revokeAllUrls() {
    for (const url of this.urlCache.values()) {
      if (url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    }
    this.urlCache.clear();
  }

  async listFiles(): Promise<VaultFile[]> {
    await this.initPromise;
    const db = await this.dbPromise;
    const idx = db.transaction(STORE_FILES, 'readonly').objectStore(STORE_FILES).index('by_vault');
    const items = await reqPromise<StoredFile[]>(idx.getAll(this.activeVaultId));
    return items.map(({ path, content, mtime, ctime }) => ({ path, content, mtime, ctime }));
  }

  async readFile(path: string): Promise<VaultFile | null> {
    await this.initPromise;
    const db = await this.dbPromise;
    const item = await reqPromise<StoredFile | undefined>(
      db.transaction(STORE_FILES, 'readonly').objectStore(STORE_FILES).get(this.fileKey(path))
    );
    if (!item) return null;
    return { path: item.path, content: item.content, mtime: item.mtime, ctime: item.ctime };
  }

  async writeFile(path: string, content: string): Promise<VaultFile> {
    await this.initPromise;
    const db = await this.dbPromise;
    const now = Date.now();
    const existing = await this.readFile(path);
    const file: VaultFile = {
      path,
      content,
      mtime: now,
      ctime: existing?.ctime ?? now,
    };
    const stored: StoredFile = { ...file, key: this.fileKey(path), vaultId: this.activeVaultId };
    await reqPromise(
      db.transaction(STORE_FILES, 'readwrite').objectStore(STORE_FILES).put(stored)
    );
    this.emit({ type: 'upsert', path });
    return file;
  }

  async renameFile(oldPath: string, newPath: string): Promise<void> {
    await this.initPromise;
    if (oldPath === newPath) return;
    const existing = await this.readFile(oldPath);
    if (!existing) return;
    const db = await this.dbPromise;
    const tx = db.transaction(STORE_FILES, 'readwrite');
    const store = tx.objectStore(STORE_FILES);
    store.delete(this.fileKey(oldPath));
    store.put({
      path: newPath,
      content: existing.content,
      ctime: existing.ctime,
      mtime: Date.now(),
      key: this.fileKey(newPath),
      vaultId: this.activeVaultId,
    } satisfies StoredFile);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    this.emit({ type: 'rename', oldPath, newPath });
  }

  async deleteFile(path: string): Promise<void> {
    await this.initPromise;
    const db = await this.dbPromise;
    await reqPromise(
      db.transaction(STORE_FILES, 'readwrite').objectStore(STORE_FILES).delete(this.fileKey(path))
    );
    this.emit({ type: 'delete', path });
  }

  async listAttachments(): Promise<AttachmentRecord[]> {
    await this.initPromise;
    const db = await this.dbPromise;
    const idx = db
      .transaction(STORE_ATTACHMENTS, 'readonly')
      .objectStore(STORE_ATTACHMENTS)
      .index('by_vault');
    const items = await reqPromise<StoredAttachment[]>(idx.getAll(this.activeVaultId));
    return items.map(({ path, mimeType, size, blob, staticUrl, mtime }) => ({
      path,
      mimeType,
      size,
      blob,
      staticUrl,
      mtime,
    }));
  }

  async readAttachment(path: string): Promise<AttachmentRecord | null> {
    await this.initPromise;
    const db = await this.dbPromise;
    const item = await reqPromise<StoredAttachment | undefined>(
      db
        .transaction(STORE_ATTACHMENTS, 'readonly')
        .objectStore(STORE_ATTACHMENTS)
        .get(this.fileKey(path))
    );
    if (!item) return null;
    return {
      path: item.path,
      mimeType: item.mimeType,
      size: item.size,
      blob: item.blob,
      staticUrl: item.staticUrl,
      mtime: item.mtime,
    };
  }

  async writeAttachment(path: string, blob: Blob, mimeType: string): Promise<AttachmentRecord> {
    await this.initPromise;
    const db = await this.dbPromise;
    const normalizedPath = path.startsWith('attachments/') ? path : `attachments/${path}`;
    const record: AttachmentRecord = {
      path: normalizedPath,
      mimeType,
      size: blob.size,
      blob,
      mtime: Date.now(),
    };
    const stored: StoredAttachment = {
      ...record,
      key: this.fileKey(normalizedPath),
      vaultId: this.activeVaultId,
    };
    await reqPromise(
      db.transaction(STORE_ATTACHMENTS, 'readwrite').objectStore(STORE_ATTACHMENTS).put(stored)
    );
    const oldUrl = this.urlCache.get(normalizedPath);
    if (oldUrl && oldUrl.startsWith('blob:')) {
      URL.revokeObjectURL(oldUrl);
    }
    this.urlCache.set(normalizedPath, URL.createObjectURL(blob));
    this.emit({ type: 'attachment', path: normalizedPath });
    return record;
  }

  async deleteAttachment(path: string): Promise<void> {
    await this.initPromise;
    const db = await this.dbPromise;
    await reqPromise(
      db
        .transaction(STORE_ATTACHMENTS, 'readwrite')
        .objectStore(STORE_ATTACHMENTS)
        .delete(this.fileKey(path))
    );
    const url = this.urlCache.get(path);
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
    }
    this.urlCache.delete(path);
    this.emit({ type: 'attachment', path });
  }

  async getAttachmentUrl(path: string): Promise<string | null> {
    await this.initPromise;
    const normalized = path.startsWith('attachments/') ? path : `attachments/${path}`;
    const cached = this.urlCache.get(normalized) ?? this.urlCache.get(path);
    if (cached) return cached;

    const record = (await this.readAttachment(normalized)) ?? (await this.readAttachment(path));
    if (!record) {
      // Fallback: match by basename
      const base = path.split('/').pop()?.toLowerCase();
      if (base) {
        const all = await this.listAttachments();
        const found = all.find((a) => a.path.split('/').pop()?.toLowerCase() === base);
        if (found) {
          const url = found.staticUrl ?? (found.blob ? URL.createObjectURL(found.blob) : null);
          if (url) {
            this.urlCache.set(found.path, url);
            return url;
          }
        }
      }
      return null;
    }

    const url = record.staticUrl ?? (record.blob ? URL.createObjectURL(record.blob) : null);
    if (url) {
      this.urlCache.set(record.path, url);
    }
    return url;
  }

  async readConfig(): Promise<VaultConfig> {
    await this.initPromise;
    const db = await this.dbPromise;
    const item = await reqPromise<StoredConfig | undefined>(
      db.transaction(STORE_CONFIG, 'readonly').objectStore(STORE_CONFIG).get(this.activeVaultId)
    );
    if (!item?.config) return createDefaultConfig();
    const defaults = createDefaultConfig();
    return {
      ...defaults,
      ...item.config,
      appearance: { ...defaults.appearance, ...item.config.appearance },
      editor: { ...defaults.editor, ...item.config.editor },
      dailyNotes: { ...defaults.dailyNotes, ...item.config.dailyNotes },
      graph: { ...defaults.graph, ...item.config.graph },
    };
  }

  async writeConfig(config: VaultConfig): Promise<void> {
    await this.initPromise;
    const db = await this.dbPromise;
    await reqPromise(
      db
        .transaction(STORE_CONFIG, 'readwrite')
        .objectStore(STORE_CONFIG)
        .put({ vaultId: this.activeVaultId, config } satisfies StoredConfig)
    );
    this.emit({ type: 'config' });
  }

  onDidChange(listener: (event: VaultChangeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

interface TauriInternals {
  invoke: <T>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
}

function getTauriInternals(): TauriInternals | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { __TAURI_INTERNALS__?: TauriInternals };
  return w.__TAURI_INTERNALS__ ?? null;
}

class TauriVaultAdapter implements VaultAdapter {
  readonly runtime = 'tauri' as const;
  private listeners = new Set<(event: VaultChangeEvent) => void>();
  private internals: TauriInternals;

  constructor(internals: TauriInternals) {
    this.internals = internals;
  }

  private emit(event: VaultChangeEvent) {
    for (const l of this.listeners) l(event);
  }

  listVaults() {
    return this.internals.invoke<VaultMeta[]>('list_vaults');
  }
  createVault(name: string, seedStarter = false) {
    return this.internals.invoke<VaultMeta>('create_vault', { name, seedStarter });
  }
  renameVault(vaultId: string, name: string) {
    return this.internals.invoke<void>('rename_vault', { vaultId, name });
  }
  deleteVault(vaultId: string) {
    return this.internals.invoke<void>('delete_vault', { vaultId });
  }
  async setActiveVault(vaultId: string) {
    await this.internals.invoke<void>('set_active_vault', { vaultId });
    this.emit({ type: 'config' });
  }
  listFiles() {
    return this.internals.invoke<VaultFile[]>('list_files');
  }
  readFile(path: string) {
    return this.internals.invoke<VaultFile | null>('read_file', { path });
  }
  async writeFile(path: string, content: string) {
    const file = await this.internals.invoke<VaultFile>('write_file', { path, content });
    this.emit({ type: 'upsert', path });
    return file;
  }
  async renameFile(oldPath: string, newPath: string) {
    await this.internals.invoke<void>('rename_file', { oldPath, newPath });
    this.emit({ type: 'rename', oldPath, newPath });
  }
  async deleteFile(path: string) {
    await this.internals.invoke<void>('delete_file', { path });
    this.emit({ type: 'delete', path });
  }
  listAttachments() {
    return this.internals.invoke<AttachmentRecord[]>('list_attachments');
  }
  readAttachment(path: string) {
    return this.internals.invoke<AttachmentRecord | null>('read_attachment', { path });
  }
  async writeAttachment(path: string, blob: Blob, mimeType: string) {
    const buf = new Uint8Array(await blob.arrayBuffer());
    const rec = await this.internals.invoke<AttachmentRecord>('write_attachment', {
      path,
      bytes: Array.from(buf),
      mimeType,
    });
    this.emit({ type: 'attachment', path: rec.path });
    return rec;
  }
  async deleteAttachment(path: string) {
    await this.internals.invoke<void>('delete_attachment', { path });
    this.emit({ type: 'attachment', path });
  }
  getAttachmentUrl(path: string) {
    return this.internals.invoke<string | null>('get_attachment_url', { path });
  }
  readConfig() {
    return this.internals.invoke<VaultConfig>('read_config');
  }
  async writeConfig(config: VaultConfig) {
    await this.internals.invoke<void>('write_config', { config });
    this.emit({ type: 'config' });
  }
  onDidChange(listener: (event: VaultChangeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

let singletonAdapter: (VaultAdapter & { getActiveVaultId?: () => string }) | null = null;

export function getVaultAdapter(): VaultAdapter & { getActiveVaultId?: () => string } {
  if (!singletonAdapter) {
    const tauri = getTauriInternals();
    singletonAdapter = tauri ? new TauriVaultAdapter(tauri) : new IndexedDbVaultAdapter();
  }
  return singletonAdapter;
}
