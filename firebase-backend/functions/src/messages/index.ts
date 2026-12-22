import { createModuleDescriptor } from '../types/module';

export const messagesModule = createModuleDescriptor('messages');
export { markMessagesRead, sendMessage, setTypingStatus } from './chatService';
