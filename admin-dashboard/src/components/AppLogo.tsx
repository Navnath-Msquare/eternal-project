interface AppLogoProps {
  compact?: boolean;
  subtitle?: string;
  tone?: 'light' | 'dark';
}

export function AppLogo({
  compact = false,
  subtitle = 'Admin Console',
  tone = 'dark',
}: AppLogoProps) {
  const isLightText = tone === 'light';

  return (
    <div className="flex items-center gap-3">
      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl border border-amber-400/30 bg-[#2d0d11] shadow-sm">
        <img
          src="/eternallogo.jpg"
          alt="Eternal logo"
          className="h-full w-full object-cover"
        />
      </div>
      {!compact && (
        <div className="min-w-0">
          <p
            className={[
              'truncate text-base font-bold tracking-tight',
              isLightText ? 'text-amber-100' : 'text-slate-900',
            ].join(' ')}
          >
            Eternal
          </p>
          <p
            className={[
              'truncate text-xs font-medium',
              isLightText ? 'text-rose-200/80' : 'text-slate-500',
            ].join(' ')}
          >
            {subtitle}
          </p>
        </div>
      )}
    </div>
  );
}
