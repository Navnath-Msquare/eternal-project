import { ActivityIndicator, Pressable, Text } from 'react-native';
import { colors } from '../theme';

type ButtonVariant = 'primary' | 'gold' | 'secondary' | 'ghost';

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  testID?: string;
  className?: string;
}

const VARIANT_CONTAINER_STYLES: Record<ButtonVariant, string> = {
  primary: 'bg-[#4A0E17] active:bg-[#2B070C]',
  gold: 'bg-[#D8AC5D] active:bg-[#C69749]',
  secondary: 'border border-[#E5D8C9] bg-white active:bg-[#F3E9DE]',
  ghost: 'bg-transparent active:bg-[#F5EAE0]',
};

const VARIANT_TEXT_STYLES: Record<ButtonVariant, string> = {
  primary: 'text-[#FAF4EC]',
  gold: 'text-[#24060A]',
  secondary: 'text-[#1E1113]',
  ghost: 'text-[#4A0E17]',
};

export function PrimaryButton({
  label,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  testID,
  className = '',
}: PrimaryButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={onPress}
      className={[
        'min-h-[48px] flex-row items-center justify-center rounded-full px-6 py-3.5 shadow-xs',
        VARIANT_CONTAINER_STYLES[variant],
        isDisabled ? 'opacity-50' : '',
        className,
      ].join(' ')}
    >
      {loading ? (
        <ActivityIndicator
          size="small"
          color={
            variant === 'primary'
              ? colors.text.gold
              : variant === 'gold'
                ? '#24060A'
                : colors.brand.primary
          }
        />
      ) : (
        <Text
          className={[
            'text-center text-base font-bold',
            VARIANT_TEXT_STYLES[variant],
          ].join(' ')}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}
