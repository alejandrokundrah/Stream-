type CloseHandler = () => void;

let closeTop: CloseHandler | null = null;

export function registerOverlayClose(handler: CloseHandler | null): void {
  closeTop = handler;
}

export function closeTopOverlay(): boolean {
  if (!closeTop) return false;
  closeTop();
  return true;
}
