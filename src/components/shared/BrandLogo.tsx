import React, { useId } from 'react';
import { ExternalLink } from 'lucide-react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Faithful transparent-background vector recreation of Islam Saeed's
 * folded ribbon "IS" monogram (purple #6E00E8 -> magenta #FF0080 -> orange #FF9800).
 */
export const BrandMarkSVG: React.FC<BrandMarkProps> = ({ size = 34, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const iGrad = `is-i-${uid}`;
  const iShade = `is-ishade-${uid}`;
  const sTop = `is-stop-${uid}`;
  const sMid = `is-smid-${uid}`;
  const sBot = `is-sbot-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={iGrad} x1="18" y1="22" x2="40" y2="104" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6D00E8" />
          <stop offset="52%" stopColor="#E6007E" />
          <stop offset="100%" stopColor="#FF9E00" />
        </linearGradient>
        <linearGradient id={iShade} x1="20" y1="98" x2="46" y2="70" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#B83200" />
          <stop offset="100%" stopColor="#4A005E" />
        </linearGradient>
        <linearGradient id={sTop} x1="48" y1="20" x2="106" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#5D00D6" />
          <stop offset="55%" stopColor="#FF007A" />
          <stop offset="100%" stopColor="#FFB000" />
        </linearGradient>
        <linearGradient id={sMid} x1="46" y1="36" x2="108" y2="90" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF0084" />
          <stop offset="65%" stopColor="#FF4D4D" />
          <stop offset="100%" stopColor="#FFA200" />
        </linearGradient>
        <linearGradient id={sBot} x1="36" y1="102" x2="102" y2="82" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FF007F" />
          <stop offset="55%" stopColor="#6B008A" />
          <stop offset="100%" stopColor="#FF5500" />
        </linearGradient>
      </defs>

      {/* Left Ribbon Pillar: "I" */}
      <path
        d="M20 31.5L44 16V79C44 87.5 39.2 93.5 29.5 99.5L20 105V31.5Z"
        fill={`url(#${iGrad})`}
      />
      {/* Subtle 3D fold shadow at bottom of "I" */}
      <path
        d="M44 74V79C44 87.5 39.2 93.5 29.5 99.5L20 105L34.5 89.5C39.8 84 42.6 80 44 74Z"
        fill={`url(#${iShade})`}
        opacity="0.72"
      />

      {/* Top Fold of "S" */}
      <path
        d="M72 17H91.5L108 39H72.5C65.5 39 62 42 62 46.5C62 50 64.5 52.5 70 55L54 57C47.5 51.5 45.5 44 47.5 35.5C50 24.5 59.5 17 72 17Z"
        fill={`url(#${sTop})`}
      />

      {/* Inner Deep Crease of Top S Fold */}
      <path
        d="M52 27C47 34 47.5 45 55.5 52.5L70 55C63.5 52 60.5 48.5 61 44C61.5 38.5 66 36.5 73 36.5L65 21C59 21.5 54.5 23.5 52 27Z"
        fill="#2E006B"
        opacity="0.45"
      />

      {/* Bottom Ribbon Base of "S" */}
      <path
        d="M48 82H84.5C90.5 82 94.5 79.5 95 75.5L103 83.5C101 95 92.5 103 79.5 103H34L48 82Z"
        fill={`url(#${sBot})`}
      />

      {/* Sweeping Diagonal Center Ribbon of "S" */}
      <path
        d="M49.5 31C46.5 40.5 47.5 52.5 59 59.5L88.5 73.5C94.5 76.5 98 81 97.5 87.5C97 92.5 94 97 89.5 99.5C99.5 96.5 106.5 88.5 106.5 78.5C106.5 68 100.5 61.5 89.5 56.5L63.5 45.5C57.5 43 53 38.5 49.5 31Z"
        fill={`url(#${sMid})`}
      />
    </svg>
  );
};

interface BrandLogoProps {
  variant?: 'horizontal' | 'compact' | 'stacked';
  linkToSite?: boolean;
  showExternalIcon?: boolean;
  className?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  variant = 'horizontal',
  linkToSite = true,
  showExternalIcon = false,
  className = '',
}) => {
  const inner =
    variant === 'compact' ? (
      <span className={`inline-flex items-center gap-2 ${className}`}>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] p-1">
          <BrandMarkSVG size={24} />
        </span>
      </span>
    ) : variant === 'stacked' ? (
      <span className={`inline-flex flex-col items-center gap-1 ${className}`}>
        <BrandMarkSVG size={48} />
        <span className="bg-gradient-to-l from-[#FF9E00] via-[#FF0080] to-[#7B00E8] bg-clip-text font-display text-base font-extrabold text-transparent">
          إسلام سعيد
        </span>
        <span className="num-ltr text-[10px] font-bold tracking-[0.22em] text-zinc-400">
          ISLAM SAEED · TEAM OS
        </span>
      </span>
    ) : (
      <span className={`group inline-flex min-w-0 max-w-full items-center gap-2 sm:gap-2.5 ${className}`}>
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#23232F] bg-[#0B0B0F] p-1 transition-colors group-hover:border-[#FF4D94]/60 sm:h-9 sm:w-9">
          <BrandMarkSVG size={26} />
        </span>
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="flex items-center gap-1.5 text-xs font-extrabold tracking-tight sm:text-sm">
            <span className="truncate text-[#F4F4F5] transition-colors group-hover:text-[#FF4D94]">
              إسلام سعيد
            </span>
            <span className="text-zinc-600">|</span>
            <span className="num-ltr shrink-0 text-brand-gradient font-display">TEAM OS</span>
          </span>
          <span className="num-ltr truncate text-[9px] font-medium tracking-[0.12em] text-zinc-500 sm:text-[10px] sm:tracking-[0.14em]">
            ISLAM SAEED · islamsaeid.me
          </span>
        </span>
        {showExternalIcon && (
          <ExternalLink className="h-3.5 w-3.5 shrink-0 text-zinc-500 transition-colors group-hover:text-[#FF4D94]" />
        )}
      </span>
    );

  if (!linkToSite) return inner;

  return (
    <a
      href="https://islamsaeid.me"
      target="_blank"
      rel="noopener noreferrer"
      title="إسلام سعيد | TEAM OS — islamsaeid.me"
      className="inline-flex min-w-0 max-w-full items-center"
    >
      {inner}
    </a>
  );
};
