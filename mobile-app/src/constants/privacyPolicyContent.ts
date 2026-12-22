export type LegalFilterKey = 'all' | 'privacy' | 'terms' | 'safety' | 'grievance';

export interface PolicyTableRow {
  col1: string;
  col2: string;
  col3?: string;
}

export interface LegalSectionItem {
  id: string;
  category: Exclude<LegalFilterKey, 'all'>;
  number: string;
  title: string;
  summary: string;
  bullets?: readonly string[];
  tableHeaders?: readonly string[];
  tableRows?: readonly PolicyTableRow[];
  callout?: string;
}

export const LEGAL_DOC_META = {
  appName: 'Eternal',
  version: '3.0 • 16 December 2026',
  territory: 'India-first (IT Act 2000 & IT Rules 2021/2026, DPDP Act 2023 & Rules 2025, POCSO Act 2012, CERT-In 70B)',
  supportEmail: 'support@eternal.app',
  privacyEmail: 'privacy@eternal.app',
  grievanceTitle: 'Grievance Officer — Eternal Safety & Compliance Team',
  grievanceHours: 'Mon–Sat, 10:00 AM – 6:00 PM IST (7-day general SLA; 36-hour priority removal SLA)',
} as const;

export const LEGAL_FILTER_TABS: readonly { key: LegalFilterKey; label: string }[] = [
  { key: 'all', label: 'All Policies' },
  { key: 'privacy', label: 'Privacy Policy' },
  { key: 'terms', label: 'Terms of Use' },
  { key: 'safety', label: 'Safety & 18+' },
  { key: 'grievance', label: 'Rights & Deletion' },
] as const;

export const LEGAL_SECTIONS: readonly LegalSectionItem[] = [
  {
    id: 'privacy-data',
    category: 'privacy',
    number: '1',
    title: 'Privacy Policy — Data Categories & Purposes',
    summary:
      'Eternal collects only personal data needed to provide adult dating, discovery, safety verification, chat, and billing services in compliance with applicable Indian data protection law.',
    tableHeaders: ['Category', 'Examples Collected', 'Purpose'],
    tableRows: [
      {
        col1: 'Account & Contact',
        col2: 'Name, mobile number, email (if provided), date of birth, login identifiers',
        col3: 'Registration, OTP authentication, 18+ age gate, account recovery & support',
      },
      {
        col1: 'Profile & Preferences',
        col2: 'Display name, gender, bio, interests, hobbies, lifestyle, age/distance filters',
        col3: 'Profile display, nearby discovery and personalized matching',
      },
      {
        col1: 'User Content',
        col2: 'Profile photos, prompts, match chat messages & timestamps',
        col3: 'Profile presentation, one-to-one messaging, abuse moderation & support',
      },
      {
        col1: 'Location',
        col2: 'GPS/approximate city & distance coordinates (only with permission)',
        col3: 'Nearby Near Me matching within 15 km & fraud prevention',
      },
      {
        col1: 'Verification',
        col2: 'Selfie verification media, review status & audit reference',
        col3: 'Authenticity & safety checks (never shown on your public profile)',
      },
      {
        col1: 'Payments',
        col2: 'Subscription tier, store transaction reference & billing status',
        col3: 'Eternal Lite / Plus / Gold entitlement, refunds & tax compliance',
      },
      {
        col1: 'Device & Security Logs',
        col2: 'IP, device/app version, crash reports, security & audit logs',
        col3: 'Security monitoring, anti-spam protection & CERT-In log compliance',
      },
      {
        col1: 'Usage & Safety',
        col2: 'Likes, swipes, matches, blocks, pre-blocked contacts, reports & settings',
        col3: 'Core app features, contact privacy hiding & Trust & Safety enforcement',
      },
      {
        col1: 'Support & Appeals',
        col2: 'Grievances, moderation appeals & legal disclosure requests',
        col3: 'User redressal, ban appeals & lawful compliance',
      },
    ],
  },
  {
    id: 'consent-sharing',
    category: 'privacy',
    number: '2',
    title: 'Notice, Granular Consent & Data Sharing',
    summary:
      'Essential account/safety processing is separated from optional features like GPS location or contact pre-blocking.',
    bullets: [
      'No pre-ticked boxes, bundled optional consent, or dark patterns are used.',
      'Your private chats, precise location, and phone number are never sold or shared with external advertising networks.',
      'Trusted infrastructure processors (cloud hosting, OTP SMS, payment verification, moderation tooling) operate under confidentiality and data-processing controls.',
      'Cross-border cloud processing or remote support access, if applicable, follows statutory safeguard requirements.',
    ],
  },
  {
    id: 'location-photo-chat',
    category: 'privacy',
    number: '3',
    title: 'Location, Photo, Screenshot & Chat Privacy',
    summary:
      'Transparent notices explaining how your location, uploaded photos, and private chats are handled.',
    bullets: [
      'Location Notice: GPS location is requested only when you tap Allow Location / Near Me. Exact home/work coordinates are never displayed to other members — only city and approximate distance.',
      'Photo & Screenshot Notice: Profile photos are screened for safety and stored in access-controlled storage. While Eternal activates in-app screenshot shields on supported devices, external cameras or third-party screen recorders cannot be 100% blocked on all hardware.',
      'Chat Privacy Notice: Match messages are transmitted over TLS and stored securely so both participants can view their conversation and report abuse. Chats are moderated upon user report and are not marketed as end-to-end encrypted.',
    ],
  },
  {
    id: 'cookies-sdks',
    category: 'privacy',
    number: '4',
    title: 'SDK, Telemetry & Device Permissions Notice',
    summary:
      'We use essential session tokens and device permissions (Camera, Photos, Location, Push Notifications) strictly at point of use.',
    bullets: [
      'You can grant or revoke Camera, Photo Library, Location, or Notification permissions anytime in your phone Settings.',
      'Mandatory security logs and crash diagnostics operate solely to keep your account and the platform reliable.',
    ],
  },
  {
    id: 'terms-acceptance',
    category: 'terms',
    number: '5',
    title: 'Terms of Use — Eligibility & Prohibited Conduct',
    summary:
      'By creating an account or signing in to Eternal, you agree to abide by these Terms of Service and Community Guidelines under Indian law.',
    bullets: [
      '18+ Eligibility Only: You must be at least 18 years old and legally competent to contract. Accounts suspected of underage use are immediately restricted.',
      'Single Authentic Account: Use your own mobile number and current, accurate photographs. Impersonation, fake or misleading synthetic/AI media is strictly prohibited.',
      'Zero Harassment or Fraud: No stalking, threats, blackmail, extortion, hate speech, doxxing, romance scams, requests for money, OTPs, passwords, bank details, or crypto.',
      'Zero Exploitation or Non-Consensual Content: Child sexual exploitation (POCSO), grooming, non-consensual intimate imagery, deepfakes, escort solicitation, and spam are strictly banned.',
      'Ban Evasion & Abuse: Creating duplicate accounts to evade a block/ban or scraping member data results in permanent termination.',
    ],
  },
  {
    id: 'matching-features',
    category: 'terms',
    number: '6',
    title: 'Matching, Likes, Verification & Feature Rules',
    summary:
      'Clear product rules so you know exactly how Eternal works without hidden algorithms or false promises.',
    tableHeaders: ['Feature', 'Product & Legal Rule'],
    tableRows: [
      {
        col1: 'Daily Likes (Free)',
        col2: '20 likes per day; resets daily. Unused likes do not roll over.',
      },
      {
        col1: 'Mutual Match & Chat',
        col2: 'A match occurs only when both users like each other. Either matched member may send the first message. Matches do not automatically expire.',
      },
      {
        col1: 'Discovery Ranking',
        col2: 'Profiles are filtered by your age, gender, interests, and 15 km Near Me / distance settings. Eternal does not guarantee compatibility or responses.',
      },
      {
        col1: 'Verification Badge',
        col2: 'A blue badge indicates a selfie check was reviewed. It is NOT a criminal background check, character guarantee, or personal endorsement.',
      },
      {
        col1: 'Block & Pre-Block Contacts',
        col2: 'You can block any member or add phone numbers (family, colleagues, exes) to hide profiles from each other.',
      },
    ],
  },
  {
    id: 'subscriptions-refunds',
    category: 'terms',
    number: '7',
    title: 'Subscriptions, RBI E-Mandate & Refunds Policy',
    summary:
      'All Eternal Lite, Plus, and Gold plans disclose price, billing cycle, benefits, renewal terms, and cancellation paths upfront before checkout.',
    bullets: [
      'No pre-ticked paid add-ons or forced continuity.',
      'Auto-renewal and cancellation follow Apple App Store / Google Play / authorised RBI 2026 e-mandate provider rules.',
      'Refund Requests: You may submit duplicate-charge, unauthorised-charge, or technical non-delivery requests via Support or Account Appeals. Approved refunds return via the original payment method where supported, without limiting your statutory consumer rights.',
    ],
  },
  {
    id: 'safety-guidelines',
    category: 'safety',
    number: '8',
    title: 'Community Guidelines, Offline Safety & 18+ Protection',
    summary:
      'Your safety offline matters most. Eternal provides safety tools, but online verification never guarantees real-world behaviour.',
    bullets: [
      'Meet first in well-lit public places, arrange independent transport, and inform a trusted friend or family member.',
      'Never send money, gifts, OTPs, passwords, Aadhaar/ID copies, or financial details to any match.',
      'Consent is mandatory at every step — stop contacting anyone who declines or blocks you.',
      'India Emergency Helpline: Dial 112 in immediate danger. Eternal is a dating platform, not an emergency-response service.',
      'POCSO Compliance: Suspected minor involvement or child sexual abuse imagery triggers immediate lock, evidence preservation, and mandatory statutory reporting.',
    ],
    callout:
      'Reminder: Always use the in-app Report / Block button immediately if someone asks for money, threatens you, or violates your boundaries.',
  },
  {
    id: 'reporting-grievance',
    category: 'grievance',
    number: '9',
    title: 'Reporting, Moderation, Appeals & Grievance Officer',
    summary:
      'Under the Information Technology (Intermediary Guidelines and Digital Media Ethics Code) Rules, 2021 (as amended 2026), Eternal maintains structured human moderation and a formal Grievance Redressal mechanism.',
    tableHeaders: ['Stage', 'Process & SLA'],
    tableRows: [
      {
        col1: 'Report & Triage',
        col2: 'Users can report profiles or messages directly; child-safety, extortion, threats, and intimate-image abuse are triaged as Critical priority.',
      },
      {
        col1: 'Containment & Review',
        col2: 'Trained human moderators review context and evidence, apply proportional warnings, content removal, suspension, or permanent bans.',
      },
      {
        col1: 'Grievance SLA',
        col2: 'General grievances are resolved within 7 days; qualifying removal/disablement complaints under IT Rules follow the accelerated 36-hour statutory workflow.',
      },
      {
        col1: 'Appeals Route',
        col2: 'Suspended/banned accounts receive clear reason codes and can submit a second-level Appeal inside Settings → Account Status & Ban Appeals (or statutory GAC where applicable).',
      },
    ],
  },
  {
    id: 'rights-deletion-retention',
    category: 'grievance',
    number: '10',
    title: 'Your Privacy Rights, Retention & Account Deletion',
    summary:
      'You have the right to access, correct, update, withdraw optional consent, and permanently delete your Eternal account inside the app.',
    tableHeaders: ['Data Type', 'Retention & Deletion Rule'],
    tableRows: [
      {
        col1: 'Active Profile & Preferences',
        col2: 'Retained while your account remains active and editable anytime in Profile → Edit Profile.',
      },
      {
        col1: 'Deleted Account & Photos',
        col2: 'Immediately removed from active Discovery; profile, photos, and preferences are permanently erased/de-identified upon Settings → Delete Account confirmation.',
      },
      {
        col1: 'Safety & Moderation Records',
        col2: 'Limited records retained strictly as necessary to prevent repeat ban evasion, fraud, and abuse.',
      },
      {
        col1: 'Payment & Security Logs',
        col2: 'Tax/payment audit records and CERT-In 70B system logs (rolling 180 days) are securely retained only for statutory compliance.',
      },
    ],
    callout:
      'Privacy & IP Contact: Write to privacy@eternal.app or support@eternal.app for data access, correction, copyright takedown notices, or grievance support.',
  },
] as const;
