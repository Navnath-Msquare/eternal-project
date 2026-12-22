export interface CountryCodeItem {
  code: string;
  name: string;
  dialCode: string;
  flag: string;
  minDigits: number;
  maxDigits: number;
  example: string;
}

export const DEFAULT_COUNTRY: CountryCodeItem = {
  code: 'IN',
  name: 'India',
  dialCode: '+91',
  flag: '🇮🇳',
  minDigits: 10,
  maxDigits: 10,
  example: '9876543210',
};

export const COUNTRY_CODES: readonly CountryCodeItem[] = [
  DEFAULT_COUNTRY,
  { code: 'US', name: 'United States', dialCode: '+1', flag: '🇺🇸', minDigits: 10, maxDigits: 10, example: '4155550199' },
  { code: 'GB', name: 'United Kingdom', dialCode: '+44', flag: '🇬🇧', minDigits: 10, maxDigits: 10, example: '7911123456' },
  { code: 'AE', name: 'United Arab Emirates', dialCode: '+971', flag: '🇦🇪', minDigits: 9, maxDigits: 9, example: '501234567' },
  { code: 'CA', name: 'Canada', dialCode: '+1', flag: '🇨🇦', minDigits: 10, maxDigits: 10, example: '4165550199' },
  { code: 'AU', name: 'Australia', dialCode: '+61', flag: '🇦🇺', minDigits: 9, maxDigits: 9, example: '412345678' },
  { code: 'SG', name: 'Singapore', dialCode: '+65', flag: '🇸🇬', minDigits: 8, maxDigits: 8, example: '81234567' },
  { code: 'DE', name: 'Germany', dialCode: '+49', flag: '🇩🇪', minDigits: 10, maxDigits: 11, example: '15123456789' },
  { code: 'FR', name: 'France', dialCode: '+33', flag: '🇫🇷', minDigits: 9, maxDigits: 9, example: '612345678' },
  { code: 'JP', name: 'Japan', dialCode: '+81', flag: '🇯🇵', minDigits: 10, maxDigits: 10, example: '9012345678' },
  { code: 'SA', name: 'Saudi Arabia', dialCode: '+966', flag: '🇸🇦', minDigits: 9, maxDigits: 9, example: '501234567' },
  { code: 'MY', name: 'Malaysia', dialCode: '+60', flag: '🇲🇾', minDigits: 9, maxDigits: 10, example: '123456789' },
  { code: 'NP', name: 'Nepal', dialCode: '+977', flag: '🇳🇵', minDigits: 10, maxDigits: 10, example: '9841234567' },
  { code: 'BD', name: 'Bangladesh', dialCode: '+880', flag: '🇧🇩', minDigits: 10, maxDigits: 10, example: '1712345678' },
] as const;

export function findCountryRule(dialCode: string, countryCode?: string): CountryCodeItem | undefined {
  if (countryCode) {
    const byCode = COUNTRY_CODES.find((c) => c.code === countryCode);
    if (byCode) return byCode;
  }
  const normalizedDial = dialCode.startsWith('+') ? dialCode : `+${dialCode}`;
  return COUNTRY_CODES.find((c) => c.dialCode === normalizedDial);
}
