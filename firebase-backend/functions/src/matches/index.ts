import { createModuleDescriptor } from '../types/module';

export const matchesModule = createModuleDescriptor('matches');
export { getLikesYou, getMyMatches } from './matchesService';
