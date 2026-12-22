import { createModuleDescriptor } from '../types/module';

export const usersModule = createModuleDescriptor('users');
export { adminDeleteUser, requestAccountDeletion } from './accountDeletion';
export {
  saveProfilePhotos,
  updateUserPreferences,
  updateUserProfile,
} from './profile';
export { getRegistrationStatus, registerUser, verifyDevPhoneOtp } from './registration';
export { analyzeSelfieFrame } from './faceVerification';
export { submitVerification } from './verification';
