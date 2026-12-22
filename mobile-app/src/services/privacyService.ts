import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

interface ExpoScreenCaptureModule {
  preventScreenCaptureAsync?: (key?: string) => Promise<void>;
  allowScreenCaptureAsync?: (key?: string) => Promise<void>;
}

/**
 * Enables native screenshot & screen-recording prevention on sensitive dating screens
 * (Discover & Likes You) when running on Android/iOS, degrading safely on Web/Jest.
 */
export function useScreenshotProtection(enabled = true, scopeKey = 'eternal-privacy'): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled || Platform.OS === 'web') {
      setActive(false);
      return;
    }

    let isMounted = true;
    let screenCapture: ExpoScreenCaptureModule | null = null;
    try {
      // Optional native module loaded lazily so Jest/web builds never fail.
      screenCapture = require('expo-screen-capture') as ExpoScreenCaptureModule;
    } catch {
      screenCapture = null;
    }

    if (screenCapture?.preventScreenCaptureAsync) {
      void screenCapture
        .preventScreenCaptureAsync(scopeKey)
        .then(() => {
          if (isMounted) setActive(true);
        })
        .catch(() => {
          if (isMounted) setActive(true);
        });
    } else {
      setActive(true);
    }

    return () => {
      isMounted = false;
      if (screenCapture?.allowScreenCaptureAsync) {
        void screenCapture.allowScreenCaptureAsync(scopeKey).catch(() => undefined);
      }
    };
  }, [enabled, scopeKey]);

  return active;
}
