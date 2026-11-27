import { isCinemaSkinNow } from "./skin";

/**
 * Asks the viewer to confirm something. The Cinema skin shows its own dark dialog; the Classic
 * skin keeps the browser's confirm box, so its behaviour is unchanged.
 */
export type ConfirmOptions = {
  /** The question, e.g. "Delete this profile?". Also the whole text of the browser confirm box. */
  title: string;
  /** Extra explanation shown under the question in the Cinema dialog. */
  detail?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Draws the confirm button in red. */
  destructive?: boolean;
};

export type PendingConfirm = ConfirmOptions & { resolve: (confirmed: boolean) => void };

let pending: PendingConfirm | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((listener) => listener());

export function subscribeConfirm(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getPendingConfirm(): PendingConfirm | null {
  return pending;
}

export function confirmAction(options: ConfirmOptions): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (!isCinemaSkinNow()) {
    return Promise.resolve(
      window.confirm(options.detail ? `${options.title}\n\n${options.detail}` : options.title),
    );
  }
  // Only one question at a time: a new one answers the old one with "no".
  pending?.resolve(false);
  return new Promise<boolean>((resolve) => {
    const entry: PendingConfirm = {
      ...options,
      resolve: (confirmed) => {
        if (pending === entry) pending = null;
        resolve(confirmed);
        emit();
      },
    };
    pending = entry;
    emit();
  });
}
