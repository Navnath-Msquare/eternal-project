import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PrimaryButton } from '../src/components/PrimaryButton';
import { ScreenContainer } from '../src/components/ScreenContainer';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import {
  blockContactNumbers,
  fetchBlockedContacts,
  fetchBlockedUsers,
  unblockContactNumber,
  unblockUserAccount,
  type BlockedUserItem,
} from '../src/services/safetyService';
import { colors } from '../src/theme';
import { safeGoBack } from '../src/utils/navigation';

export default function BlockedUsersScreen() {
  const router = useRouter();
  const { isConfigured } = useMobileAuth();
  const [items, setItems] = useState<BlockedUserItem[]>([]);
  const [blockedPhones, setBlockedPhones] = useState<string[]>([]);
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [loading, setLoading] = useState(Boolean(isConfigured));
  const [error, setError] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [usersList, phonesList] = await Promise.all([
        fetchBlockedUsers(),
        fetchBlockedContacts().catch(() => [] as string[]),
      ]);
      setItems(usersList);
      setBlockedPhones(phonesList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load blocked users.');
    } finally {
      setLoading(false);
    }
  }, [isConfigured]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleUnblock = (item: BlockedUserItem) => {
    Alert.alert(`Unblock ${item.displayName}?`, 'They may appear in discovery again.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Unblock',
        onPress: async () => {
          try {
            await unblockUserAccount(item.blockedUserId);
            setItems((prev) => prev.filter((b) => b.blockedUserId !== item.blockedUserId));
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Unable to unblock user.');
          }
        },
      },
    ]);
  };

  const handleAddBlockedPhone = async () => {
    const rawNumbers = phoneInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawNumbers.length === 0) {
      setError('Enter one or more phone numbers in international format (e.g. +919876543210).');
      return;
    }
    setSavingPhone(true);
    setError(null);
    try {
      const updated = await blockContactNumbers(rawNumbers);
      setBlockedPhones(updated);
      setPhoneInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to block contact numbers.');
    } finally {
      setSavingPhone(false);
    }
  };

  const handleRemoveBlockedPhone = async (phone: string) => {
    setError(null);
    try {
      const updated = await unblockContactNumber(phone);
      setBlockedPhones(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove blocked contact.');
    }
  };

  return (
    <ScreenContainer fullBleed className="bg-[#FAF4EC]">
      <View className="flex-row items-center justify-between bg-[#420C14] px-5 pt-3 pb-4">
        <Pressable
          onPress={() => safeGoBack(router, '/settings')}
          className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
        >
          <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
        </Pressable>
        <Text className="text-lg font-bold text-[#FAF4EC]">Privacy & Block List</Text>
        <View className="h-9 w-9" />
      </View>

      {error && (
        <View className="mx-5 mt-3 rounded-2xl border border-rose-300 bg-rose-50 p-3">
          <Text className="text-xs text-rose-800">{error}</Text>
        </View>
      )}

      <ScrollView contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 28 }}>
        {/* Contact Pre-Block List (Family, Colleagues, Exes) */}
        <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
          <View className="flex-row items-center gap-2">
            <Ionicons name="eye-off-outline" size={18} color="#4A0E17" />
            <Text className="text-sm font-bold text-[#1E1113]">
              Hide Profile from Known Contacts
            </Text>
          </View>
          <Text className="text-xs leading-5 text-[#6B585B]">
            Add phone numbers of family, colleagues, or exes so you never appear in each other's Discover feed.
          </Text>
          <TextInput
            testID="block-contact-phone-input"
            value={phoneInput}
            onChangeText={setPhoneInput}
            placeholder="+919876543210, +919811122233"
            placeholderTextColor="#9C8A8C"
            keyboardType="phone-pad"
            className="h-11 rounded-2xl border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 text-sm text-[#1E1113]"
          />
          <PrimaryButton
            testID="block-contact-submit-button"
            label="Add to Privacy Block List"
            variant="gold"
            loading={savingPhone}
            onPress={handleAddBlockedPhone}
          />
          {blockedPhones.map((phone) => (
            <View
              key={phone}
              className="flex-row items-center justify-between rounded-xl border border-[#E5D8C9] bg-[#FAF4EC] px-3 py-2"
            >
              <Text className="text-xs font-semibold text-[#1E1113]">{phone}</Text>
              <Pressable onPress={() => handleRemoveBlockedPhone(phone)}>
                <Text className="text-xs font-bold text-[#8B1A26]">Remove</Text>
              </Pressable>
            </View>
          ))}
        </View>

        <Text className="mt-2 text-sm font-bold text-[#1E1113]">Blocked Members</Text>
        {loading ? (
          <ActivityIndicator size="large" color="#4A0E17" />
        ) : items.length === 0 ? (
          <View className="items-center gap-2 rounded-3xl border border-[#E5D8C9] bg-white p-8">
            <Ionicons name="shield-outline" size={40} color="#9C8A8C" />
            <Text className="text-base font-bold text-[#1E1113]">No Blocked Users</Text>
            <Text className="text-center text-sm text-[#6B585B]">
              Users you block from profiles or chats will appear here.
            </Text>
          </View>
        ) : (
          items.map((item) => (
            <View
              key={item.blockId}
              className="flex-row items-center justify-between rounded-2xl border border-[#E5D8C9] bg-white p-4"
            >
              <Text className="text-base font-semibold text-[#1E1113]">{item.displayName}</Text>
              <Pressable
                testID={`unblock-button-${item.blockedUserId}`}
                onPress={() => handleUnblock(item)}
                className="rounded-full border border-[#E5D8C9] bg-[#FAF4EC] px-3.5 py-1.5"
              >
                <Text className="text-xs font-semibold text-[#4A0E17]">Unblock</Text>
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </ScreenContainer>
  );
}
