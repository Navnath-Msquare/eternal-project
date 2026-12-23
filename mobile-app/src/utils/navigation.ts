import type { Href, useRouter } from 'expo-router';

type ExpoRouter = ReturnType<typeof useRouter>;

/**
 * Safely navigates back if a previous screen exists in the navigation stack,
 * falling back to `router.replace(fallback)` to prevent unhandled `GO_BACK` errors.
 */
export function safeGoBack(router: ExpoRouter, fallback: Href = '/home'): void {
  if (typeof router.canGoBack === 'function' && router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
