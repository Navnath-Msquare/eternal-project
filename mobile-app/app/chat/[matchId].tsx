import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ReportModal } from '../../src/components/ReportModal';
import { ScreenContainer } from '../../src/components/ScreenContainer';
import { useMobileAuth } from '../../src/context/MobileAuthContext';
import {
  markChatMessagesRead,
  sendChatMessage,
  subscribeToMatchMessages,
  updateTypingIndicator,
  type ChatMessageItem,
} from '../../src/services/chatService';
import { blockUserAccount } from '../../src/services/safetyService';
import { colors } from '../../src/theme';
import { safeGoBack } from '../../src/utils/navigation';

export default function ChatScreen() {
  const router = useRouter();
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const { user, isConfigured } = useMobileAuth();

  const resolvedMatchId = typeof matchId === 'string' ? matchId : '';
  const otherUserId =
    resolvedMatchId
      .split('_')
      .find((part) => part && part !== user?.uid) ?? '';

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(Boolean(isConfigured && resolvedMatchId));
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    if (!resolvedMatchId || !isConfigured) {
      setLoading(false);
      return;
    }

    const unsubscribe = subscribeToMatchMessages(
      resolvedMatchId,
      (items) => {
        setMessages(items);
        setLoading(false);
        void markChatMessagesRead(resolvedMatchId);
      },
      (err) => {
        setError(err.message || 'Unable to sync messages.');
        setLoading(false);
      }
    );

    return unsubscribe;
  }, [isConfigured, resolvedMatchId]);

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !resolvedMatchId || sending) {
      return;
    }

    setSending(true);
    setError(null);
    try {
      await sendChatMessage(resolvedMatchId, trimmed);
      setInputText('');
      void updateTypingIndicator(resolvedMatchId, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleBlock = () => {
    if (!otherUserId) return;
    Alert.alert(
      'Block this user?',
      'They will not be able to message you or appear in your matches.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block',
          style: 'destructive',
          onPress: async () => {
            try {
              await blockUserAccount(otherUserId, 'Blocked from chat');
              router.replace('/matches');
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Unable to block user.');
            }
          },
        },
      ]
    );
  };

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Crisp White Chat Header (Screen 17) */}
        <View className="flex-row items-center justify-between border-b border-[#E5D8C9] bg-white px-4 py-3">
          <View className="flex-row items-center gap-2.5">
            <Pressable
              onPress={() => safeGoBack(router, '/matches')}
              className="h-9 w-9 items-center justify-center rounded-full bg-[#FAF4EC]"
            >
              <Ionicons name="arrow-back" size={19} color="#1E1113" />
            </Pressable>
            <View className="h-10 w-10 items-center justify-center rounded-full bg-[#F3E9DE]">
              <Ionicons name="person" size={18} color="#4A0E17" />
            </View>
            <View>
              <Text className="text-base font-bold text-[#1E1113]">Conversation</Text>
              <View className="flex-row items-center gap-1">
                <View className="h-2 w-2 rounded-full bg-emerald-500" />
                <Text className="text-[11px] font-medium text-[#6B585B]">Online</Text>
              </View>
            </View>
          </View>

          <View className="flex-row items-center gap-1.5">
            <Pressable
              testID="chat-report-button"
              onPress={() => setReportOpen(true)}
              className="h-9 w-9 items-center justify-center rounded-full bg-[#FAF4EC]"
              accessibilityLabel="Report user"
            >
              <Ionicons name="flag-outline" size={17} color="#8B1A26" />
            </Pressable>
            <Pressable
              testID="chat-block-button"
              onPress={handleBlock}
              className="h-9 w-9 items-center justify-center rounded-full bg-[#FAF4EC]"
              accessibilityLabel="Block user"
            >
              <Ionicons name="ban-outline" size={17} color="#6B585B" />
            </Pressable>
          </View>
        </View>

        {error && (
          <View testID="chat-error" className="mx-4 mt-2 rounded-2xl border border-rose-300 bg-rose-50 p-3">
            <Text className="text-xs font-medium text-rose-800">{error}</Text>
          </View>
        )}

        <ScrollView className="flex-1 px-4 py-4" contentContainerStyle={{ gap: 10, paddingBottom: 16 }}>
          {loading ? (
            <ActivityIndicator size="large" color="#4A0E17" />
          ) : messages.length === 0 ? (
            <View className="items-center py-12">
              <Text className="text-sm font-medium text-[#6B585B]">
                No messages yet. Say hi to break the ice!
              </Text>
            </View>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderId === user?.uid;
              return (
                <View key={msg.messageId} className={isMine ? 'items-end' : 'items-start'}>
                  <View
                    className={[
                      'max-w-[80%] rounded-2xl px-4 py-2.5',
                      isMine
                        ? 'rounded-br-sm bg-[#4A0E17]'
                        : 'rounded-bl-sm border border-[#E5D8C9] bg-white',
                    ].join(' ')}
                  >
                    <Text className={isMine ? 'text-sm leading-5 text-[#FAF4EC]' : 'text-sm leading-5 text-[#1E1113]'}>
                      {msg.body}
                    </Text>
                  </View>
                  {msg.createdAtIso && (
                    <Text className="mt-1 px-1 text-[10px] text-[#9C8A8C]">
                      {new Date(msg.createdAtIso).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </Text>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>

        <View className="flex-row items-center gap-2 border-t border-[#E5D8C9] bg-white px-4 py-3">
          <TextInput
            testID="chat-message-input"
            value={inputText}
            onChangeText={(text) => {
              setInputText(text);
              if (resolvedMatchId) {
                void updateTypingIndicator(resolvedMatchId, text.trim().length > 0);
              }
            }}
            placeholder="Type a message..."
            placeholderTextColor="#9C8A8C"
            className="h-12 flex-1 rounded-full border border-[#E5D8C9] bg-[#FAF4EC] px-4 text-sm text-[#1E1113]"
          />
          <Pressable
            testID="chat-send-button"
            disabled={sending || !inputText.trim()}
            onPress={handleSend}
            className="h-12 w-12 items-center justify-center rounded-full bg-[#4A0E17] disabled:opacity-50"
            accessibilityLabel="Send message"
          >
            <Ionicons name="send" size={18} color="#FAF4EC" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {otherUserId ? (
        <ReportModal
          visible={reportOpen}
          reportedUserId={otherUserId}
          reportedName="Member"
          matchId={resolvedMatchId}
          onClose={() => setReportOpen(false)}
        />
      ) : null}
    </ScreenContainer>
  );
}
