import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { getMobileFirebaseServices } from '../config/firebase';

export interface PublicAppContent {
  interestCategories: string[];
  profilePrompts: string[];
  termsAndConditions: string;
  privacyPolicy: string;
  supportInfo: string;
  maintenanceMode: boolean;
}

const DEFAULT_PUBLIC_CONTENT: PublicAppContent = {
  interestCategories: ['Travel', 'Coffee', 'Music', 'Fitness', 'Cooking', 'Movies'],
  profilePrompts: [
    'Two truths and a lie',
    'My ideal Sunday morning',
    'A topic I could talk about for hours',
  ],
  termsAndConditions: 'You must be 18+ and treat all members with respect.',
  privacyPolicy: 'Your exact location and verification selfies remain private.',
  supportInfo: 'Contact support@eternal.app for account or safety assistance.',
  maintenanceMode: false,
};

export async function fetchPublicAppContent(): Promise<PublicAppContent> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return DEFAULT_PUBLIC_CONTENT;
  }

  try {
    const snap = await getDoc(doc(services.db, 'appSettings', 'public'));
    if (!snap.exists()) {
      return DEFAULT_PUBLIC_CONTENT;
    }
    const d = snap.data();
    return {
      interestCategories: Array.isArray(d.interestCategories)
        ? (d.interestCategories as string[])
        : DEFAULT_PUBLIC_CONTENT.interestCategories,
      profilePrompts: Array.isArray(d.profilePrompts)
        ? (d.profilePrompts as string[])
        : DEFAULT_PUBLIC_CONTENT.profilePrompts,
      termsAndConditions:
        typeof d.termsAndConditions === 'string'
          ? d.termsAndConditions
          : DEFAULT_PUBLIC_CONTENT.termsAndConditions,
      privacyPolicy:
        typeof d.privacyPolicy === 'string'
          ? d.privacyPolicy
          : DEFAULT_PUBLIC_CONTENT.privacyPolicy,
      supportInfo:
        typeof d.supportInfo === 'string' ? d.supportInfo : DEFAULT_PUBLIC_CONTENT.supportInfo,
      maintenanceMode: d.maintenanceMode === true,
    };
  } catch {
    return DEFAULT_PUBLIC_CONTENT;
  }
}

export async function updateNotificationPreference(
  uid: string,
  pushNotificationsEnabled: boolean
): Promise<void> {
  const services = getMobileFirebaseServices();
  if (!services) {
    return;
  }
  await updateDoc(doc(services.db, 'userPreferences', uid), {
    pushNotificationsEnabled,
  });
}
