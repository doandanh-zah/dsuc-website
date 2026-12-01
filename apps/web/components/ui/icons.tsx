import type { ReactNode } from "react";

// Icons from the Figma icon set, drawn on its 18px grid (stroke 1.2, so 0.8 at 12px and ~1.07 at 16px).

export type IconProps = { size?: number; className?: string };

function Icon({ size = 18, className, children }: IconProps & { children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className ?? ""}`}
    >
      {children}
    </svg>
  );
}

export function ExternalLinkIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11.25 2.25H15.75V6.75" />
      <path d="M7.5 10.5L15.75 2.25" />
      <path d="M13.5 9.75V14.25C13.5 14.6478 13.342 15.0294 13.0607 15.3107C12.7794 15.592 12.3978 15.75 12 15.75H3.75C3.35218 15.75 2.97064 15.592 2.68934 15.3107C2.40804 15.0294 2.25 14.6478 2.25 14.25V6C2.25 5.60218 2.40804 5.22064 2.68934 4.93934C2.97064 4.65804 3.35218 4.5 3.75 4.5H8.25" />
    </Icon>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3 4.5H15" />
      <path d="M3 9H15" />
      <path d="M3 13.5H15" />
    </Icon>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M13.5 4.5L4.5 13.5" />
      <path d="M4.5 4.5L13.5 13.5" />
    </Icon>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M4.5 6.75L9 11.25L13.5 6.75" />
    </Icon>
  );
}

export function GlobeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.5 9C16.5 13.1421 13.1421 16.5 9 16.5C4.85786 16.5 1.5 13.1421 1.5 9C1.5 4.85786 4.85786 1.5 9 1.5C13.1421 1.5 16.5 4.85786 16.5 9Z" />
      <path d="M9 1.5C7.07418 3.52212 6 6.20756 6 9C6 11.7924 7.07418 14.4779 9 16.5C10.9258 14.4779 12 11.7924 12 9C12 6.20756 10.9258 3.52212 9 1.5Z" />
      <path d="M1.5 9H16.5" />
    </Icon>
  );
}

export function XLogoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        d="M13.3125 2.25H15.615L10.59 7.995L16.5 15.75H11.8725L8.25 11.01L4.1025 15.75H1.8L7.1775 9.6L1.5 2.25H6.2475L9.5175 6.5775L13.3125 2.25ZM12.5025 14.4H13.7775L5.55 3.5475H4.185L12.5025 14.4Z"
        fill="currentColor"
        stroke="none"
      />
    </Icon>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M15 9.75C15 13.5 12.375 15.375 9.255 16.4625C9.09162 16.5179 8.91415 16.5152 8.7525 16.455C5.625 15.375 3 13.5 3 9.75V4.5C3 4.30109 3.07902 4.11032 3.21967 3.96967C3.36032 3.82902 3.55109 3.75 3.75 3.75C5.25 3.75 7.125 2.85 8.43 1.71C8.58889 1.57425 8.79102 1.49966 9 1.49966C9.20898 1.49966 9.41111 1.57425 9.57 1.71C10.8825 2.8575 12.75 3.75 14.25 3.75C14.4489 3.75 14.6397 3.82902 14.7803 3.96967C14.921 4.11032 15 4.30109 15 4.5V9.75Z" />
    </Icon>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M12 15.75V14.25C12 13.4544 11.6839 12.6913 11.1213 12.1287C10.5587 11.5661 9.79565 11.25 9 11.25H4.5C3.70435 11.25 2.94129 11.5661 2.37868 12.1287C1.81607 12.6913 1.5 13.4544 1.5 14.25V15.75" />
      <path d="M9.75 5.25C9.75 6.90685 8.40685 8.25 6.75 8.25C5.09315 8.25 3.75 6.90685 3.75 5.25C3.75 3.59315 5.09315 2.25 6.75 2.25C8.40685 2.25 9.75 3.59315 9.75 5.25Z" />
      <path d="M16.5 15.75V14.25C16.4995 13.5853 16.2783 12.9396 15.871 12.4142C15.4638 11.8889 14.8936 11.5137 14.25 11.3475" />
      <path d="M12 2.3475C12.6453 2.51273 13.2173 2.88803 13.6257 3.41423C14.0342 3.94044 14.2559 4.58762 14.2559 5.25375C14.2559 5.91988 14.0342 6.56706 13.6257 7.09327C13.2173 7.61947 12.6453 7.99477 12 8.16" />
    </Icon>
  );
}

export function FileTextIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M11.25 1.5H4.5C4.10218 1.5 3.72064 1.65804 3.43934 1.93934C3.15804 2.22064 3 2.60218 3 3V15C3 15.3978 3.15804 15.7794 3.43934 16.0607C3.72064 16.342 4.10218 16.5 4.5 16.5H13.5C13.8978 16.5 14.2794 16.342 14.5607 16.0607C14.842 15.7794 15 15.3978 15 15V5.25L11.25 1.5Z" />
      <path d="M10.5 1.5V4.5C10.5 4.89782 10.658 5.27936 10.9393 5.56066C11.2206 5.84196 11.6022 6 12 6H15" />
      <path d="M12 9.75H6" />
      <path d="M12 12.75H6" />
    </Icon>
  );
}

export function BookOpenIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M1.5 2.25H6C6.79565 2.25 7.55871 2.56607 8.12132 3.12868C8.68393 3.69129 9 4.45435 9 5.25V15.75C9 15.1533 8.76295 14.581 8.34099 14.159C7.91903 13.7371 7.34674 13.5 6.75 13.5H1.5V2.25Z" />
      <path d="M16.5 2.25H12C11.2044 2.25 10.4413 2.56607 9.87868 3.12868C9.31607 3.69129 9 4.45435 9 5.25V15.75C9 15.1533 9.23705 14.581 9.65901 14.159C10.081 13.7371 10.6533 13.5 11.25 13.5H16.5V2.25Z" />
    </Icon>
  );
}

export function SparkleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 2.25L10.425 6.6L15 8.025L10.425 9.45L9 13.8L7.575 9.45L3 8.025L7.575 6.6L9 2.25Z" />
    </Icon>
  );
}

export function ArrowLeftIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M9 14.25L3.75 9L9 3.75" />
      <path d="M14.25 9H3.75" />
    </Icon>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6.75 13.5L11.25 9L6.75 4.5" />
    </Icon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M3.75 9H14.25" />
      <path d="M9 3.75V14.25" />
    </Icon>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M15 4.5L6.75 12.75L3 9" />
    </Icon>
  );
}

export function AlertCircleIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M16.5 9C16.5 13.1421 13.1421 16.5 9 16.5C4.85786 16.5 1.5 13.1421 1.5 9C1.5 4.85786 4.85786 1.5 9 1.5C13.1421 1.5 16.5 4.85786 16.5 9Z" />
      <path d="M9 6V9" />
      <path d="M9 12H9.0075" />
    </Icon>
  );
}

export function PencilIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M15.8775 5.1075C16.2743 4.71067 16.4973 4.17245 16.4973 3.61125C16.4973 3.05005 16.2743 2.51183 15.8775 2.115C15.4807 1.71817 14.9425 1.49523 14.3812 1.49523C13.82 1.49523 13.2818 1.71817 12.885 2.115L2.88 12.1275C2.70586 12.3011 2.57709 12.5149 2.505 12.75L1.515 16.0125C1.49618 16.077 1.49505 16.1454 1.51173 16.2106C1.52842 16.2757 1.5623 16.3351 1.60984 16.3827C1.65737 16.4302 1.71681 16.4641 1.78193 16.4808C1.84705 16.4975 1.91546 16.4963 1.98 16.4775L5.2425 15.4875C5.4776 15.4154 5.69137 15.2866 5.865 15.1125L15.8775 5.1075Z" />
    </Icon>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M2.25 4.5H15.75" />
      <path d="M14.25 4.5V15C14.25 15.75 13.5 16.5 12.75 16.5H5.25C4.5 16.5 3.75 15.75 3.75 15V4.5" />
      <path d="M6 4.5V3C6 2.25 6.75 1.5 7.5 1.5H10.5C11.25 1.5 12 2.25 12 3V4.5" />
    </Icon>
  );
}

/** Six-dot drag handle (Figma draws it on a 20px grid; scaled to this set's 18px). */
export function GripIcon(props: IconProps) {
  return (
    <Icon {...props}>
      {[4.5, 9, 13.5].flatMap((y) => [6.75, 11.25].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r={1.05} fill="currentColor" stroke="none" />))}
    </Icon>
  );
}

/** For icons copied from the 24px grid of the Figma set: scaled to 18 so the stroke lands at 1.2. */
function Icon24({ children, ...props }: IconProps & { children: ReactNode }) {
  return (
    <Icon {...props}>
      <g transform="scale(0.75)" strokeWidth={1.6}>
        {children}
      </g>
    </Icon>
  );
}

export function ArrowRightIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </Icon24>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M6 4.5v15a.5.5 0 0 0 .76.43l12.5-7.5a.5.5 0 0 0 0-.86L6.76 4.07A.5.5 0 0 0 6 4.5Z" />
    </Icon24>
  );
}

export function ClockIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </Icon24>
  );
}

export function AwardIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="12" cy="8" r="6" />
      <path d="m15.48 12.89 1.52 8.61-5-3-5 3 1.52-8.61" />
    </Icon24>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <rect x="3" y="4.5" width="18" height="16.5" rx="2" />
      <path d="M16 3v3" />
      <path d="M8 3v3" />
      <path d="M3 10h18" />
    </Icon24>
  );
}

export function GithubIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.4 5.4 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65S8.93 17.38 9 18v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </Icon24>
  );
}

export function SendIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M21.5 2.5 11 13" />
      <path d="m21.5 2.5-6.5 19-4-8.5-8.5-4 19-6.5Z" />
    </Icon24>
  );
}

export function LogOutIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5" />
      <path d="M21 12H9" />
    </Icon24>
  );
}

export function UserIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21a8 8 0 0 1 16 0" />
    </Icon24>
  );
}

export function LockIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </Icon24>
  );
}

export function CopyIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      <path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3" />
    </Icon24>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m17 8-5-5-5 5" />
      <path d="M12 3v12" />
    </Icon24>
  );
}

export function CodeIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="m16 18 6-6-6-6" />
      <path d="m8 6-6 6 6 6" />
    </Icon24>
  );
}

export function StarIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="m12 2.5 2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5Z" />
    </Icon24>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.5-3.5" />
    </Icon24>
  );
}

export function WalletIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" />
      <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" />
    </Icon24>
  );
}

export function CheckCircleIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="m9 12 2 2 4-4" />
    </Icon24>
  );
}

export function InfoIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 16v-4" />
      <path d="M12 8h.01" />
    </Icon24>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
      <path d="M8 16H3v5" />
    </Icon24>
  );
}

export function SlidesIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <rect x="3" y="4" width="18" height="12" rx="2" />
      <path d="M12 16v4" />
      <path d="M8 20h8" />
    </Icon24>
  );
}

export function DownloadIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <path d="m7 10 5 5 5-5" />
      <path d="M12 15V3" />
    </Icon24>
  );
}

export function MaximizeIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M8 3H5a2 2 0 0 0-2 2v3" />
      <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
      <path d="M3 16v3a2 2 0 0 0 2 2h3" />
      <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
    </Icon24>
  );
}


export function FlagIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M4 22V4" />
      <path d="M4 4h12l-2 4 2 4H4" />
    </Icon24>
  );
}

export function ListIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M8 6h13" />
      <path d="M8 12h13" />
      <path d="M8 18h13" />
      <path d="M3 6h.01" />
      <path d="M3 12h.01" />
      <path d="M3 18h.01" />
    </Icon24>
  );
}

export function UnlockIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 7.75-1.4" />
    </Icon24>
  );
}

/** Figma "icon/more": three dots in a row (row actions). */
export function MoreIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <circle cx="4" cy="9" r="0.9" fill="currentColor" />
      <circle cx="9" cy="9" r="0.9" fill="currentColor" />
      <circle cx="14" cy="9" r="0.9" fill="currentColor" />
    </Icon>
  );
}

/** Lightning bolt: agent / MCP client (Admin · Kết nối agent, Audit "Agent · …" chip). */
export function ZapIcon(props: IconProps) {
  return (
    <Icon24 {...props}>
      <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />
    </Icon24>
  );
}

/** Small cross for the "Không được" list of the agent consent page. */
export function XSmallIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path d="M6 6l6 6M12 6l-6 6" />
    </Icon>
  );
}

export function VideoIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2" y="4" width="10.5" height="10" rx="1.5" />
      <path d="M12.5 7.5L16.25 5.25V12.75L12.5 10.5V7.5Z" />
    </Icon>
  );
}

export function MailIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <rect x="2.25" y="3.75" width="13.5" height="10.5" rx="1.5" />
      <path d="M2.75 5.25L9 9.75L15.25 5.25" />
    </Icon>
  );
}
