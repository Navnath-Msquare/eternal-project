import { createModuleDescriptor } from '../types/module';

export const reportsModule = createModuleDescriptor('reports');
export {
  blockContactNumbers,
  blockUser,
  getBlockedContacts,
  getBlockedUsers,
  getMyModerationStatus,
  submitBanAppeal,
  submitReport,
  unblockContactNumber,
  unblockUser,
} from './safetyService';
