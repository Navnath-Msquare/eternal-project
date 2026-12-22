import AsyncStorage from '@react-native-async-storage/async-storage';

export const ONBOARDING_COMPLETED_KEY = '@eternal/onboarding_completed';

/**
 * Reads whether the user has previously completed or skipped onboarding.
 */
export async function getOnboardingCompleted(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(ONBOARDING_COMPLETED_KEY);
    return value === 'true';
  } catch (error) {
    console.warn('[OnboardingStorage] Failed to read onboarding state:', error);
    return false;
  }
}

/**
 * Persists onboarding completion locally across app launches.
 */
export async function setOnboardingCompleted(completed = true): Promise<void> {
  try {
    if (completed) {
      await AsyncStorage.setItem(ONBOARDING_COMPLETED_KEY, 'true');
    } else {
      await AsyncStorage.removeItem(ONBOARDING_COMPLETED_KEY);
    }
  } catch (error) {
    console.warn('[OnboardingStorage] Failed to persist onboarding state:', error);
  }
}
