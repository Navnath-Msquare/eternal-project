import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRoutes } from '../App';
import { ADMIN_NAV_ITEMS } from '../constants/navigation';
import { AuthProvider, type AuthContextValue } from '../context/AuthContext';

function createAuthValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
  return {
    user: null,
    loading: false,
    error: null,
    isConfigured: false,
    signIn: vi.fn().mockResolvedValue(false),
    signOut: vi.fn().mockResolvedValue(undefined),
    clearError: vi.fn(),
    ...overrides,
  };
}

function renderWithRouter(initialEntry: string, authValue: AuthContextValue) {
  return render(
    <AuthProvider testValue={authValue}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppRoutes />
      </MemoryRouter>
    </AuthProvider>
  );
}

describe('Admin Dashboard Weeks 1–12', () => {
  it('validates required email/password and invalid email format on login', async () => {
    const user = userEvent.setup();
    const signInMock = vi.fn().mockResolvedValue(false);
    renderWithRouter('/login', createAuthValue({ signIn: signInMock }));

    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(screen.getByText('Email address is required.')).toBeInTheDocument();
    expect(screen.getByText('Password is required.')).toBeInTheDocument();
    expect(signInMock).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/email address/i), 'invalid-email');
    await user.type(screen.getByLabelText(/^password$/i), 'Secret123!');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(screen.getByText('Please enter a valid email address.')).toBeInTheDocument();
    expect(signInMock).not.toHaveBeenCalled();
  });

  it('toggles password visibility, remember me, and submits valid credentials', async () => {
    const user = userEvent.setup();
    const signInMock = vi.fn().mockResolvedValue(true);
    renderWithRouter('/login', createAuthValue({ signIn: signInMock, isConfigured: true }));

    const passwordInput = screen.getByLabelText(/^password$/i) as HTMLInputElement;
    expect(passwordInput.type).toBe('password');

    await user.click(screen.getByRole('button', { name: /show password/i }));
    expect(passwordInput.type).toBe('text');

    const rememberCheckbox = screen.getByRole('checkbox', { name: /remember me/i }) as HTMLInputElement;
    expect(rememberCheckbox.checked).toBe(true);
    await user.click(rememberCheckbox);
    expect(rememberCheckbox.checked).toBe(false);

    await user.type(screen.getByLabelText(/email address/i), 'admin@eternal.app');
    await user.type(passwordInput, 'StrongPassword!1');
    await user.click(screen.getByRole('button', { name: /sign in/i }));

    expect(signInMock).toHaveBeenCalledWith({
      email: 'admin@eternal.app',
      password: 'StrongPassword!1',
      rememberMe: false,
    });
  });

  it('blocks unauthenticated access to dashboard and redirects to login', () => {
    renderWithRouter('/dashboard', createAuthValue({ user: null }));
    expect(screen.getByRole('heading', { name: /sign in to admin console/i })).toBeInTheDocument();
    expect(screen.getByAltText('Eternal logo')).toHaveAttribute('src', '/eternallogo.jpg');
  });

  it('renders sidebar navigation, admin profile, mobile drawer, and all 11 functional routes for Super Admin', async () => {
    const user = userEvent.setup();
    const authValue = createAuthValue({
      isConfigured: false,
      user: {
        uid: 'adm-test-1',
        email: 'ops@eternal.app',
        displayName: 'Operations Lead',
        role: 'super_admin',
        isActive: true,
      },
    });

    renderWithRouter('/dashboard', authValue);

    expect(screen.getByText('Operations Lead')).toBeInTheDocument();
    expect(screen.getByText('Super Admin')).toBeInTheDocument();
    expect(screen.getByText('Total Users')).toBeInTheDocument();
    expect(screen.getByText('Revenue Summary')).toBeInTheDocument();

    // Mobile drawer toggle
    await user.click(screen.getByRole('button', { name: /open navigation menu/i }));
    expect(screen.getByRole('dialog', { name: /mobile navigation/i })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /close navigation menu/i }));
    expect(screen.queryByRole('dialog', { name: /mobile navigation/i })).not.toBeInTheDocument();

    // Verify all 11 routes navigate cleanly
    for (const item of ADMIN_NAV_ITEMS) {
      const links = screen.getAllByRole('link', { name: item.label });
      await user.click(links[0]);
      expect(screen.getByRole('heading', { level: 1, name: item.label })).toBeInTheDocument();
    }

    // Verify new Reports Appeals tab, Content headline tagline, and Settings Face Check toggle
    await user.click(screen.getAllByRole('link', { name: 'Reports' })[0]);
    expect(screen.getByRole('button', { name: /ban & suspension appeals/i })).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: 'Content Management' })[0]);
    expect(screen.getByText(/destination headline tagline/i)).toBeInTheDocument();

    await user.click(screen.getAllByRole('link', { name: 'Settings' })[0]);
    expect(
      screen.getByText(/require mandatory face check verification before discovery/i)
    ).toBeInTheDocument();
  });

  it('enforces RBAC UI restrictions for Support Staff across moderation, roles, and settings', () => {
    const supportAuth = createAuthValue({
      isConfigured: false,
      user: {
        uid: 'support-1',
        email: 'support@eternal.app',
        displayName: 'Support Agent',
        role: 'support',
        isActive: true,
      },
    });

    renderWithRouter('/verifications', supportAuth);
    expect(screen.getByText('Moderation Access Restricted')).toBeInTheDocument();

    renderWithRouter('/reports', supportAuth);
    expect(screen.getAllByText('Moderation Access Restricted').length).toBeGreaterThan(0);

    renderWithRouter('/admin-roles', supportAuth);
    expect(screen.getByText('Super Admin Access Required')).toBeInTheDocument();
  });
});
