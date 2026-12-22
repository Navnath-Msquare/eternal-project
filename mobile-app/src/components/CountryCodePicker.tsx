import { Ionicons } from '@expo/vector-icons';
import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { COUNTRY_CODES, type CountryCodeItem } from '../constants/countries';

interface CountryCodePickerProps {
  selectedCountry: CountryCodeItem;
  onSelect: (country: CountryCodeItem) => void;
  disabled?: boolean;
}

export function CountryCodePicker({
  selectedCountry,
  onSelect,
  disabled = false,
}: CountryCodePickerProps) {
  const [modalVisible, setModalVisible] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return COUNTRY_CODES;
    }
    return COUNTRY_CODES.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.dialCode.includes(q) ||
        item.code.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const handleChoose = (item: CountryCodeItem) => {
    onSelect(item);
    setModalVisible(false);
    setSearchQuery('');
  };

  return (
    <>
      <Pressable
        testID="country-code-picker-button"
        accessibilityRole="button"
        accessibilityLabel={`Selected country ${selectedCountry.name} ${selectedCountry.dialCode}`}
        disabled={disabled}
        onPress={() => setModalVisible(true)}
        className="h-12 flex-row items-center gap-1.5 rounded-2xl border border-[#E5D8C9] bg-white px-3 active:bg-[#F3E9DE]"
      >
        <Text className="text-lg">{selectedCountry.flag}</Text>
        <Text className="text-sm font-semibold text-[#1E1113]">
          {selectedCountry.dialCode}
        </Text>
        <Ionicons name="chevron-down" size={16} color="#6B585B" />
      </Pressable>

      <Modal
        visible={modalVisible}
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View className="flex-1 bg-[#FAF4EC]">
          <SafeAreaView edges={['top']} className="bg-[#420C14]">
            <View className="flex-row items-center justify-between px-5 py-3.5">
              <Text className="text-lg font-bold text-[#FAF4EC]">Select Country</Text>
              <Pressable
                testID="country-picker-close-button"
                onPress={() => setModalVisible(false)}
                className="h-9 w-9 items-center justify-center rounded-full bg-[#29070C]/70"
                accessibilityRole="button"
                accessibilityLabel="Close country picker"
              >
                <Ionicons name="close" size={20} color="#FAF4EC" />
              </Pressable>
            </View>
          </SafeAreaView>

          <View className="px-5 py-3">
            <TextInput
              testID="country-search-input"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search country or dial code..."
              placeholderTextColor="#9C8A8C"
              className="h-11 rounded-2xl border border-[#E5D8C9] bg-white px-4 text-sm text-[#1E1113]"
            />
          </View>

          <FlatList
            data={filteredCountries}
            keyExtractor={(item) => `${item.code}-${item.dialCode}`}
            contentContainerStyle={{ paddingBottom: 28 }}
            renderItem={({ item }) => {
              const digitsLabel =
                item.minDigits === item.maxDigits
                  ? `${item.maxDigits} digits`
                  : `${item.minDigits}–${item.maxDigits} digits`;
              return (
                <Pressable
                  testID={`country-option-${item.code}`}
                  onPress={() => handleChoose(item)}
                  className="mx-5 mb-2 flex-row items-center justify-between rounded-2xl border border-[#E5D8C9] bg-white px-4 py-3.5 active:bg-[#F3E9DE]"
                >
                  <View className="flex-row items-center gap-3">
                    <Text className="text-xl">{item.flag}</Text>
                    <View>
                      <Text className="text-base font-semibold text-[#1E1113]">{item.name}</Text>
                      <Text className="text-[11px] text-[#6B585B]">Valid length: {digitsLabel}</Text>
                    </View>
                  </View>
                  <Text className="text-sm font-bold text-[#4A0E17]">{item.dialCode}</Text>
                </Pressable>
              );
            }}
          />
        </View>
      </Modal>
    </>
  );
}
