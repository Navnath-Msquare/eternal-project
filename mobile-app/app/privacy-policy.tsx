import { Ionicons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PrimaryButton } from '../src/components/PrimaryButton';
import {
  LEGAL_DOC_META,
  LEGAL_FILTER_TABS,
  LEGAL_SECTIONS,
  type LegalFilterKey,
} from '../src/constants/privacyPolicyContent';
import { useMobileAuth } from '../src/context/MobileAuthContext';
import { safeGoBack } from '../src/utils/navigation';

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const { user } = useMobileAuth();
  const fallbackRoute = user ? '/settings' : '/login';
  const [selectedFilter, setSelectedFilter] = useState<LegalFilterKey>('all');

  const visibleSections = useMemo(() => {
    if (selectedFilter === 'all') {
      return LEGAL_SECTIONS;
    }
    return LEGAL_SECTIONS.filter((section) => section.category === selectedFilter);
  }, [selectedFilter]);

  return (
    <View className="flex-1 bg-[#FAF4EC]">
      {/* Deep Burgundy Header */}
      <SafeAreaView edges={['top']} className="bg-[#420C14]">
        <View className="flex-row items-center justify-between px-5 py-3.5">
          <Pressable
            testID="privacy-back-button"
            onPress={() => safeGoBack(router, fallbackRoute)}
            className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/75"
          >
            <Ionicons name="arrow-back" size={19} color="#FAF4EC" />
          </Pressable>
          <Text className="text-lg font-bold text-[#FAF4EC]">Privacy Policy & Terms</Text>
          <View className="h-9 w-9" />
        </View>
      </SafeAreaView>

      {/* Filter Pills */}
      <View className="border-b border-[#E5D8C9] bg-white px-4 py-3">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {LEGAL_FILTER_TABS.map((tab) => {
            const active = selectedFilter === tab.key;
            return (
              <Pressable
                key={tab.key}
                testID={`legal-filter-${tab.key}`}
                onPress={() => setSelectedFilter(tab.key)}
                className={[
                  'rounded-full border px-4 py-1.5',
                  active ? 'border-[#4A0E17] bg-[#4A0E17]' : 'border-[#E5D8C9] bg-[#FAF4EC]',
                ].join(' ')}
              >
                <Text
                  className={
                    active ? 'text-xs font-bold text-[#FAF4EC]' : 'text-xs font-semibold text-[#6B585B]'
                  }
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 18, gap: 14, paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Document Control Banner */}
        <View className="rounded-3xl border border-[#D8AC5D]/50 bg-[#29070C] p-5">
          <View className="flex-row items-center gap-2">
            <Ionicons name="shield-checkmark" size={20} color="#F3D693" />
            <Text className="text-xs font-bold uppercase tracking-widest text-[#F3D693]">
              Eternal • India Legal & Compliance Pack
            </Text>
          </View>
          <Text className="mt-2 text-xl font-bold text-[#FAF4EC]">
            Privacy Policy, Terms of Use & User Safety Notice
          </Text>
          <Text className="mt-2 text-xs leading-5 text-[#EBD9BE]/85">
            Version {LEGAL_DOC_META.version} • Territory: {LEGAL_DOC_META.territory}
          </Text>
          <View className="mt-3 rounded-2xl border border-[#D8AC5D]/30 bg-[#420C14] p-3">
            <Text className="text-[11px] font-semibold text-[#F3D693]">
              Support: {LEGAL_DOC_META.supportEmail}  |  Privacy: {LEGAL_DOC_META.privacyEmail}
            </Text>
            <Text className="mt-1 text-[11px] text-[#EBD9BE]/85">
              {LEGAL_DOC_META.grievanceTitle} ({LEGAL_DOC_META.grievanceHours})
            </Text>
          </View>
        </View>

        {/* Sections */}
        {visibleSections.map((section) => (
          <View
            key={section.id}
            testID={`legal-section-${section.id}`}
            className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5 shadow-2xs"
          >
            <View className="flex-row items-center gap-2.5">
              <View className="h-7 w-7 items-center justify-center rounded-full bg-[#4A0E17]">
                <Text className="text-xs font-bold text-[#F3D693]">{section.number}</Text>
              </View>
              <Text className="flex-1 text-base font-bold text-[#1E1113]">{section.title}</Text>
            </View>

            <Text className="text-xs leading-5 text-[#6B585B]">{section.summary}</Text>

            {section.bullets && (
              <View className="gap-2 pt-1">
                {section.bullets.map((bullet, idx) => (
                  <View key={idx} className="flex-row items-start gap-2">
                    <Text className="mt-0.5 text-xs font-bold text-[#4A0E17]">•</Text>
                    <Text className="flex-1 text-xs leading-5 text-[#1E1113]">{bullet}</Text>
                  </View>
                ))}
              </View>
            )}

            {section.tableHeaders && section.tableRows && (
              <View className="mt-1 overflow-hidden rounded-2xl border border-[#E5D8C9]">
                <View className="flex-row bg-[#420C14] px-3 py-2">
                  {section.tableHeaders.map((header) => (
                    <Text key={header} className="flex-1 pr-1 text-[11px] font-bold text-[#F3D693]">
                      {header}
                    </Text>
                  ))}
                </View>
                {section.tableRows.map((row, rIdx) => (
                  <View
                    key={rIdx}
                    className={[
                      'flex-row border-t border-[#E5D8C9] px-3 py-2.5',
                      rIdx % 2 === 0 ? 'bg-white' : 'bg-[#FAF4EC]',
                    ].join(' ')}
                  >
                    <Text className="flex-1 pr-2 text-[11px] font-bold text-[#4A0E17]">{row.col1}</Text>
                    <Text className="flex-1 pr-2 text-[11px] leading-4 text-[#1E1113]">{row.col2}</Text>
                    {row.col3 ? (
                      <Text className="flex-1 text-[11px] leading-4 text-[#6B585B]">{row.col3}</Text>
                    ) : null}
                  </View>
                ))}
              </View>
            )}

            {section.callout && (
              <View className="rounded-2xl border border-[#D8AC5D]/50 bg-[#F3E9DE] p-3.5">
                <Text className="text-xs font-medium leading-5 text-[#4A0E17]">
                  {section.callout}
                </Text>
              </View>
            )}
          </View>
        ))}

        {/* Quick In-App Privacy & Safety Controls */}
        <View className="gap-3 rounded-3xl border border-[#E5D8C9] bg-white p-5">
          <Text className="text-sm font-bold text-[#1E1113]">Quick Privacy & Grievance Controls</Text>
          <View className="flex-row gap-2.5">
            <View className="flex-1">
              <PrimaryButton
                label="Block Contacts"
                variant="secondary"
                onPress={() => router.push('/blocked-users')}
              />
            </View>
            <View className="flex-1">
              <PrimaryButton
                label="Ban Appeals"
                variant="secondary"
                onPress={() => router.push('/account-appeal' as Href)}
              />
            </View>
          </View>
          <PrimaryButton
            label="I Understand & Close"
            variant="gold"
            onPress={() => safeGoBack(router, fallbackRoute)}
          />
        </View>
      </ScrollView>
    </View>
  );
}
