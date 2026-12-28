import type { Attachment } from '../types';

const MAX_IMAGE_BYTES = 400 * 1024; // keep localStorage-friendly
const MAX_TEXT_CHARS = 120_000;

export function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(0)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function readAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'));
    reader.readAsText(file);
  });
}

export async function fileToAttachment(file: File, role?: 'design'): Promise<Attachment> {
  const id = `file-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const isImage = file.type.startsWith('image/');
  const isTextLike =
    file.type.startsWith('text/') ||
    /\.(md|txt|csv|json|ya?ml|toml|html?|tsx?|jsx?|py|rb|go|rs|java|css|scss)$/i.test(file.name);
  const tagged = role === 'design' ? { role: 'design' as const } : {};

  if (isImage && file.size <= MAX_IMAGE_BYTES) {
    return { id, name: file.name, type: file.type || 'image/*', size: file.size, dataUrl: await readAsDataUrl(file), ...tagged };
  }
  if (isImage) {
    // Too big to keep in localStorage — the scripted AI still gets the name/type as context.
    return { id, name: file.name, type: file.type || 'image/*', size: file.size, ...tagged };
  }
  if (isTextLike) {
    const text = await readAsText(file);
    return {
      id,
      name: file.name,
      type: file.type || 'text/plain',
      size: file.size,
      text: text.slice(0, MAX_TEXT_CHARS),
      ...tagged,
    };
  }
  return { id, name: file.name, type: file.type || 'application/octet-stream', size: file.size, ...tagged };
}

export function normalizeAttachments(value: unknown): Attachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((raw): Attachment | null => {
      const entry = raw as Partial<Attachment>;
      if (typeof entry.id !== 'string' || typeof entry.name !== 'string') return null;
      return {
        id: entry.id,
        name: entry.name.slice(0, 120),
        type: typeof entry.type === 'string' ? entry.type.slice(0, 80) : 'application/octet-stream',
        size: typeof entry.size === 'number' ? entry.size : 0,
        dataUrl: typeof entry.dataUrl === 'string' && entry.dataUrl.startsWith('data:image/') ? entry.dataUrl : undefined,
        text: typeof entry.text === 'string' ? entry.text.slice(0, MAX_TEXT_CHARS) : undefined,
        role: entry.role === 'design' ? 'design' : undefined,
      };
    })
    .filter((entry): entry is Attachment => entry !== null)
    .slice(0, 12);
}

/** A compact context line for the scripted assistant. */
export function attachmentSummary(attachments: Attachment[]): string {
  if (!attachments.length) return 'No files attached yet.';
  return attachments
    .map((entry) => {
      const kind = entry.type.startsWith('image/') ? 'image' : entry.text !== undefined ? 'document' : 'file';
      return `${entry.name} (${kind}, ${formatBytes(entry.size)})`;
    })
    .join('; ');
}
