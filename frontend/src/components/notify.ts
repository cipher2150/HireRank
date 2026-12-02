export const errorBus = new EventTarget();

/** Show an error snackbar from anywhere, including outside React (e.g. the QueryClient). */
export function notifyError(message: string) {
  errorBus.dispatchEvent(new CustomEvent('error', { detail: message }));
}
