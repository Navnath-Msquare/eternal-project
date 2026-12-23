export function CoupleHeartArt({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 320"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="heartGlow" cx="50%" cy="46%" r="50%">
          <stop offset="0%" stopColor="#F8C678" stopOpacity="0.45" />
          <stop offset="55%" stopColor="#C81E4A" stopOpacity="0.22" />
          <stop offset="100%" stopColor="#420713" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="goldStroke" x1="60" y1="30" x2="360" y2="280" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFE7B3" />
          <stop offset="50%" stopColor="#E6B463" />
          <stop offset="100%" stopColor="#F6D594" />
        </linearGradient>
        <linearGradient id="coupleFill" x1="210" y1="90" x2="210" y2="320" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2A040C" />
          <stop offset="100%" stopColor="#140105" />
        </linearGradient>
      </defs>

      {/* Ambient warm glow */}
      <circle cx="210" cy="152" r="145" fill="url(#heartGlow)" />

      {/* Floating bokeh hearts */}
      <path
        d="M52 72c-5-8-18-6-18 5 0 9 18 20 18 20s18-11 18-20c0-11-13-13-18-5z"
        fill="#E9406B"
        fillOpacity="0.35"
      />
      <path
        d="M366 56c-4-6-14-4-14 4 0 7 14 15 14 15s14-8 14-15c0-8-10-10-14-4z"
        fill="#F4C77D"
        fillOpacity="0.32"
      />
      <circle cx="88" cy="212" r="5" fill="#F4C77D" fillOpacity="0.25" />
      <circle cx="348" cy="182" r="7" fill="#E9406B" fillOpacity="0.22" />

      {/* Outer glowing golden heart frame */}
      <path
        d="M210 282C210 282 76 198 76 112C76 66 112 34 154 34C181 34 201 49 210 68C219 49 239 34 266 34C308 34 344 66 344 112C344 198 210 282 210 282Z"
        stroke="url(#goldStroke)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M210 282C210 282 76 198 76 112C76 66 112 34 154 34C181 34 201 49 210 68C219 49 239 34 266 34C308 34 344 66 344 112C344 198 210 282 210 282Z"
        stroke="#FFDF9E"
        strokeOpacity="0.3"
        strokeWidth="13"
      />

      {/* Romantic couple silhouette facing each other */}
      <path
        d="M118 320C121 258 135 224 152 206C148 192 146 173 151 156C155 141 166 132 178 133C191 134 200 144 201 157C202 167 199 175 204 180C208 184 204 191 198 195C194 198 194 206 199 214C208 228 212 248 212 320H118Z"
        fill="url(#coupleFill)"
      />
      <path
        d="M206 320C207 254 214 226 226 208C222 199 219 187 221 174C223 154 214 142 218 127C222 112 237 104 252 108C268 112 277 127 274 146C272 160 264 167 265 178C266 189 282 204 294 226C305 247 310 278 312 320H206Z"
        fill="url(#coupleFill)"
      />
      {/* Warm rim highlights on profiles */}
      <path
        d="M196 142C201 151 200 165 204 176"
        stroke="#F6C87E"
        strokeOpacity="0.65"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M222 126C217 139 218 156 220 171"
        stroke="#F6C87E"
        strokeOpacity="0.65"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SilkRibbonsOverlay({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 320"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ribbonGold" x1="0" y1="220" x2="1200" y2="120" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#D79E4B" stopOpacity="0.2" />
          <stop offset="45%" stopColor="#FFE1A3" stopOpacity="0.7" />
          <stop offset="100%" stopColor="#C98A32" stopOpacity="0.25" />
        </linearGradient>
      </defs>
      <path
        d="M0 245C210 175 430 290 690 210C900 145 1045 190 1200 125V320H0V245Z"
        fill="#30040D"
        fillOpacity="0.48"
      />
      <path
        d="M0 248C225 182 440 295 695 215C905 148 1055 195 1200 130"
        stroke="url(#ribbonGold)"
        strokeWidth="4"
      />
      <path
        d="M0 272C260 220 490 310 770 245C960 202 1085 225 1200 178"
        stroke="url(#ribbonGold)"
        strokeOpacity="0.45"
        strokeWidth="2"
      />
    </svg>
  );
}

export function CardWaveAccent({ tone = 'rose' }: { tone?: 'rose' | 'gold' }) {
  const fill = tone === 'gold' ? '#FBE9CC' : '#FCE4EC';
  const stroke = tone === 'gold' ? '#E9C484' : '#F6B6C9';
  return (
    <svg
      viewBox="0 0 320 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      preserveAspectRatio="none"
      className="pointer-events-none absolute right-0 bottom-0 left-0 h-8 w-full"
      aria-hidden="true"
    >
      <path
        d="M0 22C58 6 112 34 176 20C234 7 278 24 320 14V40H0V22Z"
        fill={fill}
        fillOpacity="0.8"
      />
      <path
        d="M0 22C58 6 112 34 176 20C234 7 278 24 320 14"
        stroke={stroke}
        strokeOpacity="0.55"
        strokeWidth="1.5"
      />
    </svg>
  );
}
