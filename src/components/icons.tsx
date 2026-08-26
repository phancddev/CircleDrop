/**
 * Inline SVG icon set used across the panel. Stroke-based, 1.75px,
 * sized via the surrounding `width`/`height` so callers control size.
 */

import type { SVGProps } from "react";

interface IconProps extends Omit<SVGProps<SVGSVGElement>, "viewBox"> {
  size?: number;
}

function Icon({
  size = 16,
  children,
  ...rest
}: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {children}
    </svg>
  );
}

export const IconDrop = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <circle cx="9" cy="12" r="4.5" />
    <circle cx="15.5" cy="12" r="4.5" strokeOpacity="0.6" />
  </Icon>
);

export const IconSettings = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </Icon>
);

export const IconClose = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Icon>
);

export const IconHistory = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </Icon>
);

export const IconScan = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M3 7V5a2 2 0 0 1 2-2h2" />
    <path d="M17 3h2a2 2 0 0 1 2 2v2" />
    <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
    <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
    <path d="M7 12h10" />
  </Icon>
);

export const IconExport = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M12 3v12" />
    <path d="m7 8 5-5 5 5" />
    <path d="M5 21h14" />
  </Icon>
);

export const IconTrash = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M3 6h18" />
    <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    <path d="m19 6-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
  </Icon>
);

export const IconExternal = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M14 4h6v6" />
    <path d="M10 14 20 4" />
    <path d="M20 14v5a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h5" />
  </Icon>
);

export const IconCheck = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="m5 12 5 5L20 7" />
  </Icon>
);

export const IconAlert = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M12 9v4" />
    <path d="M12 17h.01" />
    <path d="m10.3 3.7-8 14a2 2 0 0 0 1.7 3h16a2 2 0 0 0 1.7-3l-8-14a2 2 0 0 0-3.4 0z" />
  </Icon>
);

export const IconUser = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </Icon>
);

export const IconUsers = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M23 21v-2a4 4 0 0 0-3-3.9" />
    <path d="M16 3.1a4 4 0 0 1 0 7.8" />
  </Icon>
);

export const IconShield = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M12 2 4 5v7a10 10 0 0 0 8 9 10 10 0 0 0 8-9V5z" />
    <path d="m9 12 2 2 4-4" />
  </Icon>
);

export const IconChevron = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="m9 18 6-6-6-6" />
  </Icon>
);

export const IconSearch = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </Icon>
);

export const IconUpload = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m17 8-5-5-5 5" />
    <path d="M12 3v12" />
  </Icon>
);

export const IconDownload = (p: IconProps) => (
  <Icon size={p.size ?? 18} {...p}>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <path d="m7 10 5 5 5-5" />
    <path d="M12 15V3" />
  </Icon>
);
