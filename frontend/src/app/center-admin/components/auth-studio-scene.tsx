"use client";

interface AuthStudioSceneProps {
  variant: "register" | "login";
}

export function AuthStudioScene({ variant }: AuthStudioSceneProps) {
  const isLogin = variant === "login";

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      {/* Studio Wall & Floor Backdrop matching reference palette */}
      <div
        className="absolute inset-0"
        style={{
          background: isLogin
            ? "radial-gradient(circle at 35% 32%, #dcfa9e 0%, #c4ed85 52%, #9ad15e 100%)"
            : "radial-gradient(circle at 65% 32%, #dcfa9e 0%, #c4ed85 52%, #9ad15e 100%)",
        }}
      />
      {/* Perspective Studio Floor */}
      <div
        className="absolute inset-x-0 bottom-0 h-[25%]"
        style={{
          background: "linear-gradient(180deg, #2b5a3c 0%, #20452e 100%)",
          boxShadow: "inset 0 8px 24px rgba(0, 0, 0, 0.22)",
        }}
      />

      {/* Rich 3D Clay-Style Vector Scene */}
      <svg
        viewBox="0 0 540 580"
        className={`relative z-10 w-full h-full ${isLogin ? "scale-x-[-1]" : ""}`}
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <defs>
          {/* Soft Ambient Shadows */}
          <filter id="softShadow" x="-30%" y="-30%" width="160%" height="160%">
            <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#132e1c" floodOpacity="0.28" />
          </filter>
          <filter id="clockShadow" x="-40%" y="-40%" width="180%" height="180%">
            <feDropShadow dx="3" dy="6" stdDeviation="5" floodColor="#17381e" floodOpacity="0.24" />
          </filter>

          {/* 3D Materials */}
          <linearGradient id="cabinetGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="60%" stopColor="#e5ebe8" />
            <stop offset="100%" stopColor="#c7d2cc" />
          </linearGradient>

          <linearGradient id="deskTopGrad" x1="0" y1="0" x2="1" y2="0.6">
            <stop offset="0%" stopColor="#2f6647" />
            <stop offset="50%" stopColor="#26543a" />
            <stop offset="100%" stopColor="#1b3f2b" />
          </linearGradient>

          <linearGradient id="deskEdgeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor="#f5f7f5" />
            <stop offset="100%" stopColor="#c9d3cc" />
          </linearGradient>

          <linearGradient id="sweaterGrad" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#aff04d" />
            <stop offset="55%" stopColor="#84d42b" />
            <stop offset="100%" stopColor="#5da818" />
          </linearGradient>

          <linearGradient id="skinGrad" x1="0.2" y1="0" x2="0.8" y2="1">
            <stop offset="0%" stopColor="#ffd7bd" />
            <stop offset="70%" stopColor="#f3b693" />
            <stop offset="100%" stopColor="#dc936e" />
          </linearGradient>

          <linearGradient id="hairGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6b4431" />
            <stop offset="100%" stopColor="#3e2418" />
          </linearGradient>

          <linearGradient id="laptopGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#e8ecee" />
            <stop offset="45%" stopColor="#a7b0b7" />
            <stop offset="100%" stopColor="#68727b" />
          </linearGradient>

          <linearGradient id="leafFront" x1="0" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#6c8b78" />
            <stop offset="100%" stopColor="#395745" />
          </linearGradient>

          <linearGradient id="leafBack" x1="0" y1="0" x2="0.5" y2="1">
            <stop offset="0%" stopColor="#8ba996" />
            <stop offset="100%" stopColor="#4c6b58" />
          </linearGradient>

          <linearGradient id="jeansGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#4c6fd1" />
            <stop offset="100%" stopColor="#26408f" />
          </linearGradient>

          <linearGradient id="shoeGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7259ea" />
            <stop offset="100%" stopColor="#4730b5" />
          </linearGradient>
        </defs>

        {/* Wall Clock */}
        <g transform="translate(360, 128)" filter="url(#clockShadow)">
          <circle cx="0" cy="0" r="24" fill="#232926" />
          <circle cx="0" cy="0" r="20" fill="url(#cabinetGrad)" />
          <circle cx="0" cy="0" r="2.5" fill="#18181b" />
          <line x1="0" y1="0" x2="-6" y2="-11" stroke="#18181b" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="0" y1="0" x2="7" y2="-13" stroke="#18181b" strokeWidth="1.8" strokeLinecap="round" />
        </g>

        {/* Left Side White Cabinet + Mini Cactus */}
        <g transform="translate(-14, 240)" filter="url(#softShadow)">
          <rect x="0" y="18" width="84" height="196" rx="14" fill="url(#cabinetGrad)" />
          <rect x="70" y="18" width="14" height="196" rx="6" fill="#cdd6d1" opacity="0.55" />
          <line x1="16" y1="78" x2="64" y2="78" stroke="#c8d1cc" strokeWidth="2" />
          <line x1="16" y1="138" x2="64" y2="138" stroke="#c8d1cc" strokeWidth="2" />
          {/* Tiny Cactus */}
          <path d="M26 18 L52 18 L48 2 L30 2 Z" fill="#f7faf8" />
          <rect x="33" y="-18" width="12" height="22" rx="6" fill="#77ae6c" />
          <path d="M33 -8 Q24 -8 24 -16 Q24 -21 29 -21 Q33 -21 33 -15" fill="#689e5d" />
          <path d="M45 -10 Q54 -10 54 -18 Q54 -22 49 -22 Q45 -22 45 -16" fill="#5b8e51" />
        </g>

        {/* Floor Shadows under Desk & Plant */}
        <ellipse cx="260" cy="498" rx="185" ry="26" fill="#122b1b" opacity="0.45" />
        <ellipse cx="448" cy="492" rx="52" ry="16" fill="#122b1b" opacity="0.4" />

        {/* Rolling Office Chair (Behind Character) */}
        <g transform="translate(260, 232)" filter="url(#softShadow)">
          <rect x="0" y="0" width="96" height="126" rx="34" fill="#9299a4" />
          <rect x="8" y="8" width="76" height="110" rx="28" fill="#a8afb9" opacity="0.55" />
          {/* Chair Pedestal & Wheels */}
          <rect x="44" y="150" width="12" height="58" rx="4" fill="#3a404a" />
          <path d="M12 214 L50 202 L88 214" stroke="#3a404a" strokeWidth="7" strokeLinecap="round" fill="none" />
          <circle cx="10" cy="222" r="8" fill="#20242a" />
          <circle cx="50" cy="218" r="8" fill="#20242a" />
          <circle cx="90" cy="222" r="8" fill="#20242a" />
        </g>

        {/* Character: Friendly Center Admin Seated at Desk */}
        <g transform="translate(175, 165)">
          {/* Legs & Sneakers (under desk front) */}
          <g transform="translate(46, 178)">
            <rect x="4" y="16" width="28" height="72" rx="12" fill="url(#jeansGrad)" />
            <rect x="44" y="14" width="28" height="74" rx="12" fill="url(#jeansGrad)" />
            {/* Left Shoe */}
            <g transform="translate(0, 76)">
              <rect x="0" y="0" width="36" height="22" rx="11" fill="url(#shoeGrad)" />
              <rect x="0" y="16" width="36" height="7" rx="3.5" fill="#f4f4f5" />
              <line x1="12" y1="6" x2="24" y2="6" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              <line x1="12" y1="11" x2="24" y2="11" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
            </g>
            {/* Right Shoe */}
            <g transform="translate(42, 74)">
              <rect x="0" y="0" width="36" height="22" rx="11" fill="url(#shoeGrad)" />
              <rect x="0" y="16" width="36" height="7" rx="3.5" fill="#f4f4f5" />
              <line x1="12" y1="6" x2="24" y2="6" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
              <line x1="12" y1="11" x2="24" y2="11" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
            </g>
          </g>

          {/* Torso & Lime Sweater */}
          <path
            d="M66 108 C42 110 34 142 36 178 L128 178 C132 142 126 110 100 108 Z"
            fill="url(#sweaterGrad)"
            filter="url(#softShadow)"
          />
          {/* Collar */}
          <ellipse cx="83" cy="110" rx="19" ry="9" fill="#6351c9" />
          {/* Neck */}
          <rect x="74" y="90" width="18" height="22" rx="8" fill="url(#skinGrad)" />

          {/* Back Arm */}
          <path d="M52 122 Q24 144 48 164" stroke="#6cc222" strokeWidth="22" strokeLinecap="round" fill="none" />
          <circle cx="52" cy="166" r="10" fill="url(#skinGrad)" />

          {/* Head */}
          <g transform="translate(52, 22)" filter="url(#softShadow)">
            {/* Hair Back/Top */}
            <path
              d="M4 32 C2 10 18 -4 36 0 C54 -2 62 12 58 32 Z"
              fill="url(#hairGrad)"
            />
            {/* Ears */}
            <circle cx="5" cy="40" r="7" fill="url(#skinGrad)" />
            <circle cx="58" cy="40" r="7" fill="url(#skinGrad)" />
            {/* Face */}
            <rect x="7" y="14" width="49" height="60" rx="22" fill="url(#skinGrad)" />
            {/* Hair Pompadour Wave */}
            <path
              d="M6 26 C6 6 24 -4 44 2 C56 6 60 18 52 24 C42 18 22 18 6 26 Z"
              fill="url(#hairGrad)"
            />
            {/* Eyebrows */}
            <path d="M16 32 Q21 29 26 32" stroke="#472a1c" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            <path d="M36 32 Q41 29 46 32" stroke="#472a1c" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            {/* Glasses */}
            <circle cx="21" cy="39" r="7.5" fill="#ffffff" fillOpacity="0.22" stroke="#2d2d35" strokeWidth="2" />
            <circle cx="41" cy="39" r="7.5" fill="#ffffff" fillOpacity="0.22" stroke="#2d2d35" strokeWidth="2" />
            <line x1="28.5" y1="39" x2="33.5" y2="39" stroke="#2d2d35" strokeWidth="2" />
            {/* Eyes */}
            <circle cx="21" cy="39" r="2.2" fill="#1e1b18" />
            <circle cx="41" cy="39" r="2.2" fill="#1e1b18" />
            {/* Beard & Smile */}
            <path
              d="M9 46 C9 66 20 77 31 77 C43 77 54 66 54 46 C50 52 43 52 38 49 C34 47 28 47 24 49 C19 52 13 52 9 46 Z"
              fill="url(#hairGrad)"
            />
            <path d="M23 58 Q31 64 39 58" stroke="#ffffff" strokeWidth="3.2" strokeLinecap="round" fill="none" />
          </g>
        </g>

        {/* Desk Table & Props */}
        <g transform="translate(38, 312)" filter="url(#softShadow)">
          {/* White Tapered Table Legs */}
          <line x1="36" y1="42" x2="18" y2="188" stroke="url(#deskEdgeGrad)" strokeWidth="10" strokeLinecap="round" />
          <line x1="88" y1="36" x2="78" y2="152" stroke="#cad3ce" strokeWidth="8" strokeLinecap="round" />
          <line x1="258" y1="50" x2="250" y2="200" stroke="url(#deskEdgeGrad)" strokeWidth="10" strokeLinecap="round" />
          <line x1="322" y1="32" x2="334" y2="164" stroke="#cad3ce" strokeWidth="9" strokeLinecap="round" />

          {/* Desk Top Surface */}
          <polygon points="8,14 252,0 356,22 252,58" fill="url(#deskTopGrad)" />
          {/* Desk Bevel Edge */}
          <polygon points="8,14 252,58 252,68 8,24" fill="url(#deskEdgeGrad)" />
          <polygon points="252,58 356,22 356,31 252,68" fill="#cbd5cf" />

          {/* Paper Sheet on Left */}
          <polygon points="36,12 96,8 106,20 46,24" fill="#ffffff" />

          {/* Silver 3D Laptop */}
          <g transform="translate(88, -56)">
            {/* Laptop Lid */}
            <polygon points="8,0 118,8 134,76 24,66" fill="url(#laptopGrad)" />
            <circle cx="71" cy="38" r="5" fill="#ffffff" opacity="0.6" />
            {/* Laptop Keyboard Base */}
            <polygon points="24,66 134,76 178,60 72,52" fill="#8b949c" />
          </g>

          {/* Purple Mug & Small Controller/Mouse */}
          <g transform="translate(274, -4)">
            <rect x="0" y="0" width="26" height="30" rx="5" fill="#5e43db" />
            <ellipse cx="13" cy="0" rx="13" ry="4" fill="#7d64f0" />
            <path d="M26 7 Q34 7 34 15 Q34 22 26 22" stroke="#5e43db" strokeWidth="3.5" fill="none" />
          </g>
          <rect x="218" y="18" width="38" height="16" rx="7" fill="#1e2229" />
          <circle cx="229" cy="26" r="3" fill="#ff5500" />
          <circle cx="245" cy="26" r="3" fill="#a2e54b" />
        </g>

        {/* Character Front Arm Typing */}
        <g transform="translate(175, 165)">
          <path
            d="M116 124 Q122 162 84 176"
            stroke="#94e33b"
            strokeWidth="22"
            strokeLinecap="round"
            fill="none"
            filter="url(#softShadow)"
          />
          <circle cx="80" cy="177" r="10" fill="url(#skinGrad)" />
        </g>

        {/* Tall Potted Snake Plant on Right */}
        <g transform="translate(410, 232)" filter="url(#softShadow)">
          {/* Leaves */}
          <path d="M36 168 Q12 80 34 6 Q54 78 48 168 Z" fill="url(#leafBack)" />
          <path d="M44 168 Q62 72 78 20 Q88 94 60 168 Z" fill="url(#leafFront)" />
          <path d="M26 168 Q-4 102 10 46 Q32 98 38 168 Z" fill="url(#leafFront)" />
          {/* Geometric White Planter */}
          <polygon points="8,164 70,164 62,256 16,256" fill="url(#cabinetGrad)" />
          <polygon points="39,164 70,164 62,256 39,256" fill="#cdd6d1" opacity="0.55" />
          <ellipse cx="39" cy="164" rx="31" ry="6" fill="#3a332e" />
        </g>
      </svg>
    </div>
  );
}
