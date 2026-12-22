import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { colors } from '../theme';

interface DatePickerModalProps {
  visible: boolean;
  value: string;
  onSelect: (isoDate: string) => void;
  onClose: () => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const ISO_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(num: number): string {
  return String(num).padStart(2, '0');
}

function formatIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

function parseInitialViewDate(value: string): { year: number; month: number } {
  const now = new Date();
  const match = ISO_REGEX.exec(value.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    if (year >= 1900 && year <= now.getFullYear() && month >= 0 && month <= 11) {
      return { year, month };
    }
  }
  return { year: now.getFullYear() - 25, month: 0 };
}

export function DatePickerModal({
  visible,
  value,
  onSelect,
  onClose,
}: DatePickerModalProps) {
  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const initial = useMemo(() => parseInitialViewDate(value), [value]);
  const [viewYear, setViewYear] = useState(initial.year);
  const [viewMonth, setViewMonth] = useState(initial.month);
  const [showYearGrid, setShowYearGrid] = useState(false);

  useEffect(() => {
    if (visible) {
      const next = parseInitialViewDate(value);
      setViewYear(next.year);
      setViewMonth(next.month);
      setShowYearGrid(false);
    }
  }, [visible, value]);

  const years = useMemo(() => {
    const currentYear = today.getFullYear();
    const list: number[] = [];
    for (let y = currentYear; y >= currentYear - 100; y -= 1) {
      list.push(y);
    }
    return list;
  }, [today]);

  const weeks = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];

    for (let i = 0; i < firstWeekday; i += 1) {
      cells.push(null);
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      cells.push(day);
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }

    const rows: (number | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      rows.push(cells.slice(i, i + 7));
    }
    return rows;
  }, [viewYear, viewMonth]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((prev) => prev - 1);
      setViewMonth(11);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear < today.getFullYear()) {
        setViewYear((prev) => prev + 1);
        setViewMonth(0);
      }
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 items-center justify-center bg-black/50 px-5">
        <View className="w-full max-w-sm rounded-3xl border border-surface-border bg-surface-base p-5 shadow-lg">
          <View className="flex-row items-center justify-between border-b border-surface-border pb-3">
            <Text className="text-lg font-bold text-ink-primary">
              Select Date of Birth
            </Text>
            <Pressable
              testID="dob-picker-close-button"
              accessibilityRole="button"
              accessibilityLabel="Close calendar"
              onPress={onClose}
              className="rounded-xl p-1.5"
            >
              <Ionicons name="close" size={22} color={colors.text.primary} />
            </Pressable>
          </View>

          <View className="mt-4 flex-row items-center justify-between">
            <Pressable
              testID="dob-picker-prev-month"
              accessibilityRole="button"
              accessibilityLabel="Previous month"
              onPress={handlePrevMonth}
              className="rounded-xl border border-surface-border bg-surface-muted p-2"
            >
              <Ionicons name="chevron-back" size={18} color={colors.text.primary} />
            </Pressable>

            <Pressable
              testID="dob-picker-year-toggle"
              accessibilityRole="button"
              onPress={() => setShowYearGrid((prev) => !prev)}
              className="flex-row items-center gap-1.5 rounded-xl bg-brand-tint px-3.5 py-2"
            >
              <Text className="text-sm font-bold text-brand-primary">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <Ionicons
                name={showYearGrid ? 'chevron-up' : 'chevron-down'}
                size={16}
                color={colors.brand.primary}
              />
            </Pressable>

            <Pressable
              testID="dob-picker-next-month"
              accessibilityRole="button"
              accessibilityLabel="Next month"
              onPress={handleNextMonth}
              className="rounded-xl border border-surface-border bg-surface-muted p-2"
            >
              <Ionicons name="chevron-forward" size={18} color={colors.text.primary} />
            </Pressable>
          </View>

          {showYearGrid ? (
            <ScrollView
              className="mt-4 max-h-64"
              showsVerticalScrollIndicator
            >
              <View className="flex-row flex-wrap gap-2 py-1">
                {years.map((yr) => {
                  const selected = yr === viewYear;
                  return (
                    <Pressable
                      key={yr}
                      testID={`dob-year-${yr}`}
                      onPress={() => {
                        setViewYear(yr);
                        setShowYearGrid(false);
                      }}
                      className={[
                        'w-[23%] items-center rounded-xl border py-2',
                        selected
                          ? 'border-brand-primary bg-brand-primary'
                          : 'border-surface-border bg-surface-muted',
                      ].join(' ')}
                    >
                      <Text
                        className={[
                          'text-sm font-semibold',
                          selected ? 'text-white' : 'text-ink-primary',
                        ].join(' ')}
                      >
                        {yr}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          ) : (
            <View className="mt-4">
              <View className="mb-2 flex-row">
                {WEEKDAY_LABELS.map((label) => (
                  <View key={label} className="flex-1 items-center">
                    <Text className="text-xs font-semibold text-ink-muted">
                      {label}
                    </Text>
                  </View>
                ))}
              </View>

              <View className="gap-1.5">
                {weeks.map((week, rowIdx) => (
                  <View key={rowIdx} className="flex-row">
                    {week.map((day, colIdx) => {
                      if (day === null) {
                        return <View key={`empty-${rowIdx}-${colIdx}`} className="h-10 flex-1" />;
                      }

                      const iso = formatIsoDate(viewYear, viewMonth, day);
                      const cellDate = new Date(viewYear, viewMonth, day);
                      const isFuture = cellDate.getTime() > today.getTime();
                      const isSelected = value.trim() === iso;

                      return (
                        <Pressable
                          key={iso}
                          testID={`dob-day-${iso}`}
                          disabled={isFuture}
                          onPress={() => {
                            onSelect(iso);
                            onClose();
                          }}
                          className={[
                            'h-10 flex-1 items-center justify-center rounded-xl',
                            isSelected ? 'bg-brand-primary' : '',
                            isFuture ? 'opacity-30' : 'active:bg-brand-tint',
                          ].join(' ')}
                        >
                          <Text
                            className={[
                              'text-sm font-semibold',
                              isSelected ? 'text-white' : 'text-ink-primary',
                            ].join(' ')}
                          >
                            {day}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ))}
              </View>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}
