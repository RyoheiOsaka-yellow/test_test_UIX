/** Saving files: through the host's downloads capability when embedded, else the browser. */

interface Downloads { save: (f: { filename: string; data: Blob | string }) => Promise<unknown> }
interface Host { use?: (name: string) => Promise<unknown>; hot?: Hot }
interface Hot { snapshot?: (fn: () => unknown) => void; ready?: (fn: (data: unknown) => void) => void; data?: unknown }

export const host = (): Host | undefined => (window as unknown as { claude?: Host }).claude;
export const embedded = (): boolean => typeof host()?.use === 'function';

export type Saver = (filename: string, data: Blob) => Promise<void>;

export async function findSaver(): Promise<Saver | null> {
  if (embedded()) {
    const d = (await host()!.use!('downloads').catch(() => null)) as Downloads | null;
    return d ? async (filename, data) => void (await d.save({ filename, data })) : null;
  }
  return async (filename, data) => {
    const url = URL.createObjectURL(data);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };
}

/** The report as one self-contained page, set on paper colours. */
export function reportHtml(el: HTMLElement, title: string): Blob {
  const css = [...document.styleSheets]
    .flatMap((s) => {
      try {
        return [...s.cssRules].map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join('\n');
  const body = el.cloneNode(true) as HTMLElement;
  body.querySelectorAll('button').forEach((b) => b.remove());
  const esc = title.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Blob(
    [`<!DOCTYPE html><html lang="ja" class="paper"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc}</title><style>${css}</style></head><body class="saved">${body.outerHTML}</body></html>`],
    { type: 'text/html' },
  );
}

export function csvBlob(rows: (string | number)[][]): Blob {
  const cell = (v: string | number) => (typeof v === 'number' ? String(v) : /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' });
}
