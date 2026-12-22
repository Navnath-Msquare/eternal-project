import { createModuleDescriptor } from '../types/module';

export const subscriptionsModule = createModuleDescriptor('subscriptions');
export {
  adminListSubscriptions,
  appleServerNotificationWebhook,
  googlePlayRtdnWebhook,
  verifyApplePurchase,
  verifyGooglePlayPurchase,
} from './billingService';
