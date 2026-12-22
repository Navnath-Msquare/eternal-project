import { createModuleDescriptor } from '../types/module';

export const swipesModule = createModuleDescriptor('swipes');
export { getDiscoveryFeed } from './discovery';
export { submitSwipe } from './swipeAction';
