import { createModuleDescriptor } from '../types/module';

export const notificationsModule = createModuleDescriptor('notifications');
export {
  listNotificationCampaigns,
  registerDeviceToken,
  removeDeviceToken,
  sendAdminNotification,
} from './notificationService';
