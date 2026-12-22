import { createModuleDescriptor } from '../types/module';

export const adminModule = createModuleDescriptor('admin');
export { assignAdminRole, devEnsureLocalAdmin, verifyAdminSession } from './auth';
export {
  adminListLogs,
  adminListRoles,
  adminSearchUsers,
  adminUpdateUserStatus,
  getAdminDashboardAnalytics,
} from './dashboardAndUsers';
export {
  adminGetReportedConversation,
  adminListAppeals,
  adminListMatches,
  adminListReports,
  adminModeratePhoto,
  adminModerateReport,
  adminReviewBanAppeal,
  adminUpdateAppContent,
  adminUpdateDiscoverySettings,
} from './moderationAndContent';
export {
  listAdminUserProfiles,
  listVerifications,
  reviewVerification,
} from './verification';
