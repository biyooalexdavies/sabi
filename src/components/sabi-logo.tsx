import type { CSSProperties } from "react";

export interface SabiLogoProps {
  size?: "sm" | "md" | "lg";
}

const SIZE_CONFIG: Record<
  NonNullable<SabiLogoProps["size"]>,
  { iconPx: number; fontSize: string; gap: string; dotPx: string }
> = {
  sm: {
    iconPx: 24,
    fontSize: "var(--typography-title-large-font-size)",
    gap: "var(--space-2)",
    dotPx: "4px",
  },
  md: {
    iconPx: 30,
    fontSize: "var(--typography-headline-small-font-size)",
    gap: "var(--space-2)",
    dotPx: "5px",
  },
  lg: {
    iconPx: 36,
    fontSize: "var(--typography-headline-large-font-size)",
    gap: "var(--space-3)",
    dotPx: "6px",
  },
};

const LOCKUP_STYLE: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  color: "var(--color-text)",
  textDecoration: "none",
  userSelect: "none",
};

function SabiEmblemSvg({ iconPx }: { iconPx: number }) {
  return (
    <svg
      width={iconPx}
      height={iconPx}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      style={{ flexShrink: 0, display: "block" }}
    >
      <rect x="1" y="1" width="34" height="34" fill="var(--color-black)" />
      <rect x="3.5" y="3.5" width="29" height="29" stroke="var(--color-white)" strokeWidth="1.25" />
      <path
        d="M25.5 9.5H13.5C10.7386 9.5 8.5 11.7386 8.5 14.5C8.5 17.2614 10.7386 19.5 13.5 19.5H22.5C23.8807 19.5 25 20.6193 25 22C25 23.3807 23.8807 24.5 22.5 24.5H10.5"
        stroke="var(--color-white)"
        strokeWidth="2.75"
        strokeLinecap="square"
        strokeLinejoin="miter"
      />
      <rect x="23.5" y="8.25" width="3" height="3" fill="var(--color-white)" />
      <rect x="9.5" y="23.25" width="3" height="3" fill="var(--color-white)" />
      <path
        d="M18 14L19.1 16.9L22 18L19.1 19.1L18 22L16.9 19.1L14 18L16.9 16.9L18 14Z"
        fill="var(--color-white)"
      />
    </svg>
  );
}

export default function SabiLogo({ size = "md" }: SabiLogoProps) {
  const cfg = SIZE_CONFIG[size];
  return (
    <span style={{ ...LOCKUP_STYLE, gap: cfg.gap }} data-testid="sabi-brand-logo">
      <SabiEmblemSvg iconPx={cfg.iconPx} />
      <span style={{ display: "inline-flex", alignItems: "baseline" }}>
        <span
          style={{
            fontSize: cfg.fontSize,
            fontWeight: "var(--typography-display-small-font-weight)",
            letterSpacing: "var(--typography-headline-small-letter-spacing)",
            lineHeight: 1,
          }}
        >
          Sabi
        </span>
        <span
          aria-hidden="true"
          style={{
            display: "inline-block",
            width: cfg.dotPx,
            height: cfg.dotPx,
            backgroundColor: "var(--color-black)",
            marginLeft: "2px",
            flexShrink: 0,
          }}
        />
      </span>
    </span>
  );
}
