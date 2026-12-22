export type AdminRole = 'super_admin' | 'moderator' | 'support' | 'analyst';

export interface AdminUserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  isActive: boolean;
}

export interface LoginFormValues {
  email: string;
  password: string;
  rememberMe: boolean;
}

export interface LoginValidationErrors {
  email?: string;
  password?: string;
}
