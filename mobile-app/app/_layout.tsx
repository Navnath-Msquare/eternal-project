import '../global.css';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { MobileAuthProvider } from '../src/context/MobileAuthContext';
import { colors } from '../src/theme';

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MobileAuthProvider>
        <StatusBar style="dark" />
        <Stack
          screenOptions={{
            headerShown: false,
            gestureEnabled: false,
            contentStyle: { backgroundColor: colors.surface.background },
            animation: 'slide_from_right',
          }}
        >
          <Stack.Screen name="index" options={{ animation: 'fade' }} />
          <Stack.Screen name="onboarding" options={{ animation: 'fade' }} />
          <Stack.Screen name="login" options={{ title: 'Login' }} />
          <Stack.Screen name="otp" options={{ title: 'Verify OTP' }} />
          <Stack.Screen name="register" options={{ title: 'Create Account' }} />
          <Stack.Screen name="preferences" options={{ title: 'Your Preferences' }} />
          <Stack.Screen name="upload-photos" options={{ title: 'Add 6 Photos' }} />
          <Stack.Screen name="home" options={{ title: 'Discover' }} />
          <Stack.Screen name="matches" options={{ title: 'Matches' }} />
          <Stack.Screen name="likes-you" options={{ title: 'Likes You' }} />
          <Stack.Screen name="chat/[matchId]" options={{ title: 'Chat' }} />
          <Stack.Screen name="profile" options={{ title: 'Profile' }} />
          <Stack.Screen name="edit-profile" options={{ title: 'Edit Profile' }} />
          <Stack.Screen name="verification" options={{ title: 'Selfie Verification' }} />
          <Stack.Screen name="blocked-users" options={{ title: 'Blocked Users' }} />
          <Stack.Screen name="account-appeal" options={{ title: 'Account Status & Appeals' }} />
          <Stack.Screen name="delete-account" options={{ title: 'Delete Account' }} />
          <Stack.Screen name="premium" options={{ title: 'Eternal Premium' }} />
          <Stack.Screen name="settings" options={{ title: 'Settings' }} />
          <Stack.Screen name="privacy-policy" options={{ title: 'Privacy Policy & Terms' }} />
        </Stack>
      </MobileAuthProvider>
    </SafeAreaProvider>
  );
}
