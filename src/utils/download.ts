/** Trigger a client-side file download. */
export function downloadBlob(filename: string, content: string | Blob, type = 'text/plain;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Trigger a client-side download of a text file. */
export function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
  downloadBlob(filename, content, `${mime};charset=utf-8`);
}
