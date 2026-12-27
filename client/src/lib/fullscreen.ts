const AUTO_FS_KEY = 'uefp_auto_fullscreen';

export function isFullscreenActive(): boolean {
  const doc: any = document;
  return Boolean(
    doc.fullscreenElement ||
      doc.webkitFullscreenElement ||
      doc.mozFullScreenElement ||
      doc.msFullscreenElement
  );
}

export function isStandalonePwa(): boolean {
  return (
    window.matchMedia?.('(display-mode: fullscreen)').matches ||
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((window.navigator as any).standalone)
  );
}

export function isAutoFullscreenEnabled(): boolean {
  const val = localStorage.getItem(AUTO_FS_KEY);
  return val === null ? true : val === '1';
}

export function setAutoFullscreenEnabled(enabled: boolean) {
  localStorage.setItem(AUTO_FS_KEY, enabled ? '1' : '0');
}

export async function enterFullscreen(): Promise<boolean> {
  if (isFullscreenActive()) return true;
  const el: any = document.documentElement;
  try {
    if (el.requestFullscreen) {
      await el.requestFullscreen();
      return true;
    }
    if (el.webkitRequestFullscreen) {
      await el.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Algunos navegadores (como iOS Safari) usan display-mode standalone/fullscreen vía PWA
  }
  return false;
}

export async function exitFullscreen(): Promise<void> {
  if (!isFullscreenActive()) return;
  const doc: any = document;
  try {
    if (doc.exitFullscreen) await doc.exitFullscreen();
    else if (doc.webkitExitFullscreen) await doc.webkitExitFullscreen();
  } catch {}
}

export async function toggleFullscreen(): Promise<boolean> {
  if (isFullscreenActive()) {
    await exitFullscreen();
    return false;
  }
  return enterFullscreen();
}
