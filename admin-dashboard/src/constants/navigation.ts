import {
  Activity,
  BadgeCheck,
  Bell,
  CreditCard,
  FileText,
  Flag,
  HeartHandshake,
  LayoutDashboard,
  Settings,
  ShieldCheck,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface AdminNavItem {
  id: string;
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  scheduledWeek: string;
}

export const ADMIN_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    path: '/dashboard',
    icon: LayoutDashboard,
    description: 'Platform overview and operational health',
    emptyTitle: 'Operational Metrics Ready',
    emptyDescription:
      'Live platform KPIs, active user counts, and moderation queues will populate once user onboarding and matching modules are connected.',
    scheduledWeek: 'Week 1 Foundation',
  },
  {
    id: 'users',
    label: 'Users',
    path: '/users',
    icon: Users,
    description: 'Manage registered member accounts and status',
    emptyTitle: 'No User Management Data Yet',
    emptyDescription:
      'Member directory, profile inspection, and account moderation controls will be connected in upcoming sprints.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'verifications',
    label: 'Verifications',
    path: '/verifications',
    icon: BadgeCheck,
    description: 'Review identity and photo verification requests',
    emptyTitle: 'Verification Queue Empty',
    emptyDescription:
      'Private selfie and identity verification submissions will appear here once verification workflows are enabled.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'reports',
    label: 'Reports',
    path: '/reports',
    icon: Flag,
    description: 'Investigate user safety and abuse reports',
    emptyTitle: 'No Safety Reports',
    emptyDescription:
      'User-submitted safety reports and moderation resolution workflows will be managed from this workspace.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'matches',
    label: 'Matches',
    path: '/matches',
    icon: HeartHandshake,
    description: 'Monitor match activity and conversation health',
    emptyTitle: 'Match Insights Pending',
    emptyDescription:
      'Aggregated match analytics and safety monitoring tools will appear once discovery and swiping are implemented.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    path: '/subscriptions',
    icon: CreditCard,
    description: 'Track premium plans, billing, and entitlements',
    emptyTitle: 'Subscription Ledger Empty',
    emptyDescription:
      'Subscription tiers, transaction audits, and entitlement status controls will be integrated here.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    path: '/notifications',
    icon: Bell,
    description: 'Manage platform announcements and push campaigns',
    emptyTitle: 'No Campaigns Scheduled',
    emptyDescription:
      'System notification templates and broadcast delivery history will be managed in this module.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'content-management',
    label: 'Content Management',
    path: '/content-management',
    icon: FileText,
    description: 'Configure prompts, safety guidelines, and onboarding copy',
    emptyTitle: 'Content Library Uninitialized',
    emptyDescription:
      'Editable icebreaker prompts, community guidelines, and dynamic app copy will live here.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'admin-roles',
    label: 'Admin Roles',
    path: '/admin-roles',
    icon: ShieldCheck,
    description: 'Manage administrator accounts and RBAC permissions',
    emptyTitle: 'Role Directory Managed Server-Side',
    emptyDescription:
      'Administrator role assignments and permission matrices are protected by server-side claims and will be editable by super admins.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'activity-logs',
    label: 'Activity Logs',
    path: '/activity-logs',
    icon: Activity,
    description: 'Inspect immutable administrative audit trails',
    emptyTitle: 'No Audit Events Recorded',
    emptyDescription:
      'Every moderation decision, role change, and settings update logged to adminLogs will be searchable here.',
    scheduledWeek: 'Upcoming Sprint',
  },
  {
    id: 'settings',
    label: 'Settings',
    path: '/settings',
    icon: Settings,
    description: 'Configure global app settings and feature flags',
    emptyTitle: 'Platform Settings Ready',
    emptyDescription:
      'Global maintenance mode, minimum app versions, and feature flag controls from appSettings will be managed here.',
    scheduledWeek: 'Upcoming Sprint',
  },
] as const;
