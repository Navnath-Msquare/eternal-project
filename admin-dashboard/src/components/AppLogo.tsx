interface AppLogoProps {
  compact?: boolean;
  subtitle?: string;
  tone?: 'light' | 'dark';
  size?: 'sm' | 'md' | 'lg';
  decorative?: boolean;
}

export function AppLogo({
  compact = false,
  subtitle = 'Admin Console',
  tone = 'dark',
  size = 'sm',
  decorative = false,
}: AppLogoProps) {
  const isLightText = tone === 'light';
  const boxSize =
    size === 'lg'
      ? 'h-16 w-16 rounded-2xl'
      : size === 'md'
        ? 'h-12 w-12 rounded-xl'
        : 'h-10 w-10 rounded-xl';

  return (
    <div className="flex items-center gap-3">
      <div
        className={`${boxSize} shrink-0 overflow-hidden border border-[#E2BA78]/60 bg-[#3B0611] shadow-sm`}
      >
        <img
          src="/eternallogo.jpg"
          alt={decorative ? '' : 'Eternal logo'}
          aria-hidden={decorative ? true : undefined}
          className="h-full w-full object-cover"
        />
      </div>
      {!compact && (
        <div className="min-w-0">
          <p
            className={[
              'truncate font-serif text-lg font-bold tracking-tight',
              isLightText ? 'text-[#FFF4E0]' : 'text-[#4B0815]',
            ].join(' ')}
          >
            Eternal
          </p>
          <p
            className={[
              'truncate text-xs font-medium',
              isLightText ? 'text-[#E9C484]' : 'text-[#8C5B4D]',
            ].join(' ')}
          >
            {subtitle}
          </p>
        </div>
      )}
    </div>
  );
}
