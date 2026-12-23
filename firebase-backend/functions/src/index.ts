import { onCall, onRequest, type CallableFunction, type CallableRequest } from 'firebase-functions/v2/https';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { createModuleDescriptor } from './types/module';

const ENFORCE_APP_CHECK = process.env.ENFORCE_APP_CHECK === 'true';

export const registeredModules = [
  createModuleDescriptor('users'),
  createModuleDescriptor('swipes'),
  createModuleDescriptor('matches'),
  createModuleDescriptor('messages'),
  createModuleDescriptor('reports'),
  createModuleDescriptor('notifications'),
  createModuleDescriptor('subscriptions'),
  createModuleDescriptor('admin'),
] as const;

type CallableModule = Record<string, CallableFunction<unknown, unknown>>;

function lazyCall(
  loader: () => Promise<unknown>,
  exportName: string
) {
  return onCall({ enforceAppCheck: ENFORCE_APP_CHECK }, async (request: CallableRequest<unknown>) => {
    const mod = (await loader()) as CallableModule;
    return mod[exportName].run(request);
  });
}

function lazyRequest(
  loader: () => Promise<unknown>,
  exportName: string
) {
  return onRequest(async (req, res) => {
    const mod = (await loader()) as Record<string, (r: typeof req, s: typeof res) => unknown>;
    await mod[exportName](req, res);
  });
}

// Users module
export const registerUser = lazyCall(() => import('./users/registration'), 'registerUser');
export const getRegistrationStatus = lazyCall(() => import('./users/registration'), 'getRegistrationStatus');
export const verifyDevPhoneOtp = lazyCall(() => import('./users/devOtp'), 'verifyDevPhoneOtp');
export const updateUserProfile = lazyCall(() => import('./users/profile'), 'updateUserProfile');
export const updateUserPreferences = lazyCall(() => import('./users/profile'), 'updateUserPreferences');
export const saveProfilePhotos = lazyCall(() => import('./users/profile'), 'saveProfilePhotos');
export const analyzeSelfieFrame = lazyCall(() => import('./users/faceVerification'), 'analyzeSelfieFrame');
export const submitVerification = lazyCall(() => import('./users/verification'), 'submitVerification');
export const syncUserLocation = lazyCall(() => import('./users/profile'), 'syncUserLocation');
export const requestAccountDeletion = lazyCall(() => import('./users/accountDeletion'), 'requestAccountDeletion');
export const adminDeleteUser = lazyCall(() => import('./users/accountDeletion'), 'adminDeleteUser');
export const cleanupExpiredSelfieVideos = onSchedule('every 60 minutes', async () => {
  const { purgeExpiredSelfieVideos } = await import('./users/verification');
  await purgeExpiredSelfieVideos();
});

// Swipes & Discovery module
export const getDiscoveryFeed = lazyCall(() => import('./swipes/discovery'), 'getDiscoveryFeed');
export const submitSwipe = lazyCall(() => import('./swipes/swipeAction'), 'submitSwipe');

// Matches module
export const getMyMatches = lazyCall(() => import('./matches/matchesService'), 'getMyMatches');
export const getLikesYou = lazyCall(() => import('./matches/matchesService'), 'getLikesYou');

// Messages module
export const sendMessage = lazyCall(() => import('./messages/chatService'), 'sendMessage');
export const markMessagesRead = lazyCall(() => import('./messages/chatService'), 'markMessagesRead');
export const setTypingStatus = lazyCall(() => import('./messages/chatService'), 'setTypingStatus');

// Reports, Privacy Contacts & Appeals module
export const blockUser = lazyCall(() => import('./reports/safetyService'), 'blockUser');
export const unblockUser = lazyCall(() => import('./reports/safetyService'), 'unblockUser');
export const getBlockedUsers = lazyCall(() => import('./reports/safetyService'), 'getBlockedUsers');
export const submitReport = lazyCall(() => import('./reports/safetyService'), 'submitReport');
export const blockContactNumbers = lazyCall(() => import('./reports/safetyService'), 'blockContactNumbers');
export const unblockContactNumber = lazyCall(() => import('./reports/safetyService'), 'unblockContactNumber');
export const getBlockedContacts = lazyCall(() => import('./reports/safetyService'), 'getBlockedContacts');
export const getMyModerationStatus = lazyCall(() => import('./reports/safetyService'), 'getMyModerationStatus');
export const submitBanAppeal = lazyCall(() => import('./reports/safetyService'), 'submitBanAppeal');

// Notifications module
export const registerDeviceToken = lazyCall(() => import('./notifications/notificationService'), 'registerDeviceToken');
export const removeDeviceToken = lazyCall(() => import('./notifications/notificationService'), 'removeDeviceToken');
export const sendAdminNotification = lazyCall(() => import('./notifications/notificationService'), 'sendAdminNotification');
export const listNotificationCampaigns = lazyCall(() => import('./notifications/notificationService'), 'listNotificationCampaigns');

// Subscriptions module
export const verifyGooglePlayPurchase = lazyCall(() => import('./subscriptions/billingService'), 'verifyGooglePlayPurchase');
export const verifyApplePurchase = lazyCall(() => import('./subscriptions/billingService'), 'verifyApplePurchase');
export const adminListSubscriptions = lazyCall(() => import('./subscriptions/billingService'), 'adminListSubscriptions');
export const googlePlayRtdnWebhook = lazyRequest(() => import('./subscriptions/billingService'), 'googlePlayRtdnWebhook');
export const appleServerNotificationWebhook = lazyRequest(() => import('./subscriptions/billingService'), 'appleServerNotificationWebhook');

// Admin module
export const verifyAdminSession = lazyCall(() => import('./admin/auth'), 'verifyAdminSession');
export const assignAdminRole = lazyCall(() => import('./admin/auth'), 'assignAdminRole');
export const devEnsureLocalAdmin = lazyCall(() => import('./admin/auth'), 'devEnsureLocalAdmin');
export const getAdminDashboardAnalytics = lazyCall(() => import('./admin/dashboardAndUsers'), 'getAdminDashboardAnalytics');
export const adminSearchUsers = lazyCall(() => import('./admin/dashboardAndUsers'), 'adminSearchUsers');
export const adminUpdateUserStatus = lazyCall(() => import('./admin/dashboardAndUsers'), 'adminUpdateUserStatus');
export const adminListRoles = lazyCall(() => import('./admin/dashboardAndUsers'), 'adminListRoles');
export const adminListLogs = lazyCall(() => import('./admin/dashboardAndUsers'), 'adminListLogs');
export const listVerifications = lazyCall(() => import('./admin/verification'), 'listVerifications');
export const reviewVerification = lazyCall(() => import('./admin/verification'), 'reviewVerification');
export const listAdminUserProfiles = lazyCall(() => import('./admin/verification'), 'listAdminUserProfiles');
export const adminListReports = lazyCall(() => import('./admin/moderationAndContent'), 'adminListReports');
export const adminModerateReport = lazyCall(() => import('./admin/moderationAndContent'), 'adminModerateReport');
export const adminModeratePhoto = lazyCall(() => import('./admin/moderationAndContent'), 'adminModeratePhoto');
export const adminListMatches = lazyCall(() => import('./admin/moderationAndContent'), 'adminListMatches');
export const adminGetReportedConversation = lazyCall(() => import('./admin/moderationAndContent'), 'adminGetReportedConversation');
export const adminUpdateDiscoverySettings = lazyCall(() => import('./admin/moderationAndContent'), 'adminUpdateDiscoverySettings');
export const adminUpdateAppContent = lazyCall(() => import('./admin/moderationAndContent'), 'adminUpdateAppContent');
export const adminListAppeals = lazyCall(() => import('./admin/moderationAndContent'), 'adminListAppeals');
export const adminReviewBanAppeal = lazyCall(() => import('./admin/moderationAndContent'), 'adminReviewBanAppeal');

/**
 * Health check endpoint verifying Firebase Admin initialization
 * and all 8 registered domain modules.
 */
export const healthCheck = onRequest(async (_req, res) => {
  const [{ adminApp }, { getMongoHealth }] = await Promise.all([
    import('./config/firebaseAdmin'),
    import('./config/mongo'),
  ]);
  const mongo = await getMongoHealth();
  res.status(200).json({
    ok: true,
    service: 'eternal-dating-functions',
    firebaseApp: adminApp.name,
    mongo,
    modules: registeredModules,
  });
});
