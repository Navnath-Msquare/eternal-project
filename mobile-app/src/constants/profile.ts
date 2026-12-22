export const INTEREST_OPTIONS = [
  'Travel',
  'Coffee',
  'Music',
  'Fitness',
  'Photography',
  'Cooking',
  'Movies',
  'Books',
  'Art',
  'Hiking',
  'Gaming',
  'Dancing',
  'Yoga',
  'Tech',
  'Pets',
  'Foodie',
] as const;

export const HOBBY_SUGGESTIONS = [
  'Cycling',
  'Board Games',
  'Running',
  'Baking',
  'Podcasts',
  'Gardening',
  'Meditation',
  'Concerts',
] as const;

export const LIFESTYLE_OPTIONS = {
  smoking: [
    { value: 'never', label: 'Never' },
    { value: 'occasionally', label: 'Occasionally' },
    { value: 'regularly', label: 'Regularly' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ],
  drinking: [
    { value: 'never', label: 'Never' },
    { value: 'socially', label: 'Socially' },
    { value: 'regularly', label: 'Regularly' },
    { value: 'prefer_not_to_say', label: 'Prefer not to say' },
  ],
  exercise: [
    { value: 'daily', label: 'Daily' },
    { value: 'often', label: 'Often' },
    { value: 'sometimes', label: 'Sometimes' },
    { value: 'rarely', label: 'Rarely' },
  ],
  relationshipGoal: [
    { value: 'long_term', label: 'Long-term partner' },
    { value: 'short_term', label: 'Short-term fun' },
    { value: 'casual', label: 'Casual dating' },
    { value: 'friends_first', label: 'Friends first' },
    { value: 'figuring_out', label: 'Figuring it out' },
  ],
} as const;

export const MAX_PROFILE_PHOTOS = 6;
export const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
