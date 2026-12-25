import JSZip from 'jszip';
import type { AttachmentRecord, VaultAdapter, VaultConfig, VaultFile } from '../types/graphite';
import { getTitleFromPath } from './parser';

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportSingleFile(file: VaultFile): void {
  const ext = file.path.endsWith('.canvas') ? '.canvas' : '.md';
  const name = `${getTitleFromPath(file.path)}${ext}`;
  const mime = ext === '.canvas' ? 'application/json' : 'text/markdown';
  triggerDownload(new Blob([file.content], { type: `${mime};charset=utf-8` }), name);
}

export async function exportVaultZip(
  vaultName: string,
  files: VaultFile[],
  attachments: AttachmentRecord[],
  config: VaultConfig
): Promise<void> {
  const zip = new JSZip();

  for (const file of files) {
    zip.file(file.path, file.content);
  }

  for (const att of attachments) {
    if (att.blob) {
      zip.file(att.path, att.blob);
    } else if (att.staticUrl) {
      try {
        const res = await fetch(att.staticUrl);
        if (res.ok) {
          zip.file(att.path, await res.blob());
        }
      } catch {
        // Ignore unavailable static asset during offline export
      }
    }
  }

  zip.file('.vault/app.json', JSON.stringify(config.editor, null, 2));
  zip.file('.vault/appearance.json', JSON.stringify(config.appearance, null, 2));
  zip.file('.vault/hotkeys.json', JSON.stringify(config.hotkeys, null, 2));
  zip.file('.vault/graph.json', JSON.stringify(config.graph, null, 2));
  zip.file('.vault/daily-notes.json', JSON.stringify(config.dailyNotes, null, 2));
  zip.file('.vault/bookmarks.json', JSON.stringify(config.bookmarks, null, 2));

  for (const snippet of config.snippets) {
    zip.file(`.vault/snippets/${snippet.id}.css`, snippet.css);
  }
  for (const plugin of config.plugins) {
    zip.file(
      `.vault/plugins/${plugin.id}/manifest.json`,
      JSON.stringify(
        {
          id: plugin.id,
          name: plugin.name,
          version: plugin.version,
          author: plugin.author,
          description: plugin.description,
          enabled: plugin.enabled,
        },
        null,
        2
      )
    );
    zip.file(`.vault/plugins/${plugin.id}/main.js`, plugin.code);
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const slug = vaultName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'graphite-vault';
  triggerDownload(blob, `${slug}.zip`);
}

export async function importFilesIntoVault(
  fileList: FileList | File[],
  adapter: VaultAdapter
): Promise<{ importedNotes: number; importedAttachments: number }> {
  let importedNotes = 0;
  let importedAttachments = 0;

  for (const file of Array.from(fileList)) {
    const lower = file.name.toLowerCase();

    if (lower.endsWith('.zip')) {
      const zip = await JSZip.loadAsync(file);
      const entries = Object.values(zip.files);
      for (const entry of entries) {
        if (entry.dir || entry.name.startsWith('__MACOSX/')) continue;
        const cleanPath = entry.name.replace(/^\/+/, '');
        if (cleanPath.startsWith('.vault/')) continue;

        if (cleanPath.endsWith('.md') || cleanPath.endsWith('.canvas')) {
          const text = await entry.async('string');
          await adapter.writeFile(cleanPath, text);
          importedNotes++;
        } else if (/\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(cleanPath)) {
          const blob = await entry.async('blob');
          const mime = guessMime(cleanPath);
          await adapter.writeAttachment(cleanPath, blob, mime);
          importedAttachments++;
        }
      }
      continue;
    }

    if (lower.endsWith('.md') || lower.endsWith('.canvas')) {
      const text = await file.text();
      await adapter.writeFile(file.name, text);
      importedNotes++;
    } else if (file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(lower)) {
      await adapter.writeAttachment(`attachments/${file.name}`, file, file.type || guessMime(file.name));
      importedAttachments++;
    }
  }

  return { importedNotes, importedAttachments };
}

export async function exportScaffoldZip(
  scaffoldFiles: Array<{ path: string; content: string }>
): Promise<void> {
  const zip = new JSZip();
  for (const f of scaffoldFiles) {
    zip.file(f.path, f.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  triggerDownload(blob, 'graphite-rust-tauri-scaffold.zip');
}

function guessMime(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}
