import type { ReactNode } from 'react';

/** The player's own icons, inline like the panel's (src/icons.tsx), so no product has to supply them. */
function Icon({ size = 20, fill = 'none', children }: { size?: number; fill?: string; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {children}
    </svg>
  );
}

type P = { size?: number };

export const PlayIcon = ({ size }: P) => <Icon size={size} fill="currentColor"><path d="M7 4.5v15l12-7.5z" /></Icon>;
export const PauseIcon = ({ size }: P) => <Icon size={size} fill="currentColor"><path d="M7 5h2.5v14H7zM14.5 5H17v14h-2.5z" /></Icon>;
export const ReplayIcon = ({ size }: P) => <Icon size={size}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" /></Icon>;

const TEN = <text x="12" y="15.5" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" stroke="none">10</text>;
export const BackTenIcon = ({ size }: P) => <Icon size={size}><path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><path d="M3 3v5h5" />{TEN}</Icon>;
export const ForwardTenIcon = ({ size }: P) => <Icon size={size}><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" />{TEN}</Icon>;

export const VolumeIcon = ({ size }: P) => <Icon size={size}><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M18.5 5.5a9 9 0 0 1 0 13" /></Icon>;
export const MutedIcon = ({ size }: P) => <Icon size={size}><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor" /><path d="m16 9 6 6" /><path d="m22 9-6 6" /></Icon>;

const CC = <><path d="M10.5 10a2.2 2.2 0 1 0 0 4" /><path d="M17 10a2.2 2.2 0 1 0 0 4" /></>;
/** On is a filled badge, off is an outline struck through: told apart at a glance, not by a hairline. */
export const CaptionsIcon = ({ size }: P) => <Icon size={size}><rect x="2.5" y="5" width="19" height="14" rx="3" fill="currentColor" /><g stroke="#0f172a">{CC}</g></Icon>;
export const CaptionsOffIcon = ({ size }: P) => <Icon size={size}><rect x="2.5" y="5" width="19" height="14" rx="3" />{CC}<path d="m3 21 18-18" /></Icon>;

export const SettingsIcon = ({ size }: P) => <Icon size={size}><path d="M4 7h9" /><path d="M19 7h1" /><circle cx="16" cy="7" r="2.5" /><path d="M4 17h1" /><path d="M11 17h9" /><circle cx="8" cy="17" r="2.5" /></Icon>;
export const ExpandIcon = ({ size }: P) => <Icon size={size}><path d="M8 3H5a2 2 0 0 0-2 2v3" /><path d="M16 3h3a2 2 0 0 1 2 2v3" /><path d="M8 21H5a2 2 0 0 1-2-2v-3" /><path d="M16 21h3a2 2 0 0 0 2-2v-3" /></Icon>;
export const ShrinkIcon = ({ size }: P) => <Icon size={size}><path d="M8 3v3a2 2 0 0 1-2 2H3" /><path d="M16 3v3a2 2 0 0 0 2 2h3" /><path d="M8 21v-3a2 2 0 0 0-2-2H3" /><path d="M16 21v-3a2 2 0 0 1 2-2h3" /></Icon>;
