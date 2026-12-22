import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  REPORT_CATEGORY_OPTIONS,
  submitUserReport,
  type ReportCategoryValue,
} from '../services/safetyService';
import { colors } from '../theme';
import { PrimaryButton } from './PrimaryButton';

interface ReportModalProps {
  visible: boolean;
  reportedUserId: string;
  reportedName: string;
  matchId?: string;
  onClose: () => void;
  onReported?: () => void;
}

export function ReportModal({
  visible,
  reportedUserId,
  reportedName,
  matchId,
  onClose,
  onReported,
}: ReportModalProps) {
  const [category, setCategory] = useState<ReportCategoryValue>('fake_profile');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await submitUserReport({
        reportedUserId,
        category,
        details: details.trim() || undefined,
        matchId,
      });
      setSubmitted(true);
      onReported?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetAndClose = () => {
    setSubmitted(false);
    setDetails('');
    setError(null);
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={handleResetAndClose}>
      <View className="flex-1 bg-[#FAF4EC]">
        <SafeAreaView edges={['top']} className="bg-[#420C14]">
          <View className="flex-row items-center justify-between px-5 py-3.5">
            <Pressable
              onPress={handleResetAndClose}
              className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
            >
              <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
            </Pressable>
            <Text className="text-lg font-bold text-[#FAF4EC]">Report / Block</Text>
            <View className="h-9 w-9" />
          </View>
        </SafeAreaView>

        <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }}>
          {submitted ? (
            <View testID="report-confirmation" className="items-center gap-4 rounded-3xl border border-emerald-200 bg-white p-6">
              <View className="h-14 w-14 items-center justify-center rounded-full bg-emerald-50">
                <Ionicons name="shield-checkmark" size={32} color="#059669" />
              </View>
              <Text className="text-center text-lg font-bold text-[#1E1113]">
                Report Submitted
              </Text>
              <Text className="text-center text-sm text-[#6B585B]">
                Thank you for helping keep Eternal safe. Our moderation team will review this report for {reportedName}.
              </Text>
              <View className="w-full">
                <PrimaryButton label="Done" variant="gold" onPress={handleResetAndClose} />
              </View>
            </View>
          ) : (
            <>
              {error && (
                <View className="rounded-2xl border border-rose-300 bg-rose-50 p-3.5">
                  <Text className="text-xs font-medium text-rose-800">{error}</Text>
                </View>
              )}

              <Text className="text-sm font-bold text-[#1E1113]">
                Report {reportedName}
              </Text>
              <View className="gap-2.5">
                {REPORT_CATEGORY_OPTIONS.map((opt) => {
                  const selected = category === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      testID={`report-category-${opt.value}`}
                      onPress={() => setCategory(opt.value)}
                      className={[
                        'flex-row items-center gap-3 rounded-2xl border px-4 py-3.5',
                        selected ? 'border-[#4A0E17] bg-[#F3E9DE]' : 'border-[#E5D8C9] bg-white',
                      ].join(' ')}
                    >
                      <View
                        className={[
                          'h-8 w-8 items-center justify-center rounded-full',
                          selected ? 'bg-[#4A0E17]' : 'bg-[#FAF4EC]',
                        ].join(' ')}
                      >
                        <Ionicons
                          name={selected ? 'checkmark' : 'flag-outline'}
                          size={16}
                          color={selected ? '#FAF4EC' : '#8B1A26'}
                        />
                      </View>
                      <Text className={selected ? 'flex-1 text-sm font-bold text-[#4A0E17]' : 'flex-1 text-sm font-medium text-[#1E1113]'}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text className="text-sm font-bold text-[#1E1113]">Additional Details (Optional)</Text>
              <TextInput
                testID="report-details-input"
                value={details}
                onChangeText={setDetails}
                multiline
                numberOfLines={4}
                placeholder="Share any context that can help moderators review this report..."
                placeholderTextColor="#9C8A8C"
                className="min-h-[96px] rounded-2xl border border-[#E5D8C9] bg-white p-3.5 text-sm text-[#1E1113]"
                textAlignVertical="top"
              />

              <View className="mt-2 gap-3">
                <PrimaryButton
                  testID="report-submit-button"
                  label="Submit Report"
                  loading={submitting}
                  onPress={handleSubmit}
                />
                <PrimaryButton
                  label="Cancel"
                  variant="secondary"
                  onPress={handleResetAndClose}
                />
              </View>
            </>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}
