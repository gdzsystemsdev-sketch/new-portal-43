import { readKV as readJSON, writeKV as writeJSON } from '@/lib/snapshotStore';

const PREFIX = 'minicookies_settings_';

function key(creatorId: string, section: string): string {
  return `${PREFIX}${creatorId}_${section}`;
}

export interface ProfileSettings {
  stageName: string;
  preferredHandle: string;
  country: string;
  timezone: string;
  languages: string;
  contactApp: '' | 'WhatsApp' | 'Telegram' | 'Email';
  contactHandle: string;
}

export const EMPTY_PROFILE: ProfileSettings = {
  stageName: '',
  preferredHandle: '',
  country: '',
  timezone: '',
  languages: '',
  contactApp: '',
  contactHandle: '',
};

export const CONTACT_APPS = ['WhatsApp', 'Telegram', 'Email'] as const;

export function loadProfile(creatorId: string): ProfileSettings {
  return { ...EMPTY_PROFILE, ...readJSON<Partial<ProfileSettings>>(key(creatorId, 'profile'), {}) };
}

export function saveProfile(creatorId: string, profile: ProfileSettings): boolean {
  return writeJSON(key(creatorId, 'profile'), profile);
}

export const PAYOUT_METHODS = [
  'Bank Transfer / SEPA',
  'Crypto USDT (ERC-20 / TRC-20)',
  'Revolut / Wise',
  'Other',
] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export interface PayoutSettings {
  method: PayoutMethod | '';
  accountHolder: string;
  destination: string;
  currency: string;
  configured: boolean;
}

export const EMPTY_PAYOUT: PayoutSettings = {
  method: '',
  accountHolder: '',
  destination: '',
  currency: '',
  configured: false,
};

export function loadPayout(creatorId: string): PayoutSettings {
  const saved = readJSON<Partial<PayoutSettings>>(key(creatorId, 'payout'), {});
  const method = PAYOUT_METHODS.find((item) => item === saved.method) ?? '';
  return { ...EMPTY_PAYOUT, ...saved, method };
}

export function savePayout(creatorId: string, payout: PayoutSettings): boolean {
  const detail = payout.destination.trim();
  const payoutSaved = writeJSON(key(creatorId, 'payout'), payout);
  const summarySaved = writeJSON(key(creatorId, 'payout_method'), {
    method: payout.method,
    detail,
  });
  return payoutSaved && summarySaved;
}

export type Device = '' | 'Phone' | 'Laptop + Webcam';
export type Lighting = '' | 'Ring Light' | 'Softbox' | 'Natural';
export type ToyStatus = 'Ready' | 'Needs Setup';

export interface ToySetting {
  id: string;
  name: string;
  status: ToyStatus;
}

export interface EquipmentSettings {
  device: Device;
  cameraMic: string;
  internet: string;
  toys: ToySetting[];
  roomVibe: string;
  lighting: Lighting;
  roomNotes: string;
}

export const EMPTY_EQUIPMENT: EquipmentSettings = {
  device: '',
  cameraMic: '',
  internet: '',
  toys: [],
  roomVibe: '',
  lighting: '',
  roomNotes: '',
};

export const TOY_PRESETS = ['Lovense Lush', 'Domi', 'Nora'];

export function loadEquipment(creatorId: string): EquipmentSettings {
  const saved = readJSON<Partial<EquipmentSettings>>(key(creatorId, 'equipment'), {});
  const device: Device = saved.device === 'Phone' || saved.device === 'Laptop + Webcam' ? saved.device : '';
  const lighting: Lighting = saved.lighting === 'Ring Light' || saved.lighting === 'Softbox' || saved.lighting === 'Natural' ? saved.lighting : '';
  const toys = Array.isArray(saved.toys)
    ? saved.toys.filter((toy): toy is ToySetting => Boolean(toy && typeof toy.name === 'string')).map((toy, index) => ({
        id: typeof toy.id === 'string' ? toy.id : `toy-${index}`,
        name: toy.name,
        status: (toy.status === 'Ready' ? 'Ready' : 'Needs Setup') as ToyStatus,
      }))
    : [];
  return {
    ...EMPTY_EQUIPMENT,
    ...saved,
    device,
    lighting,
    toys,
    cameraMic: typeof saved.cameraMic === 'string' ? saved.cameraMic : '',
    internet: typeof saved.internet === 'string' ? saved.internet : '',
    roomVibe: typeof saved.roomVibe === 'string' ? saved.roomVibe : '',
    roomNotes: typeof saved.roomNotes === 'string' ? saved.roomNotes : '',
  };
}

export function saveEquipment(creatorId: string, equipment: EquipmentSettings): boolean {
  return writeJSON(key(creatorId, 'equipment'), equipment);
}

export interface PrivacySettings {
  blockedRegions: string[];
  privacyNotes: string;
  boundaries: string[];
}

export const EMPTY_PRIVACY: PrivacySettings = {
  blockedRegions: [],
  privacyNotes: '',
  boundaries: [],
};

export const BOUNDARY_PRESETS = [
  'No roleplay content',
  'No showing my face',
  'No in-person meet-ups',
  'No content with other people',
  'No specific acts on camera',
];

export function loadPrivacy(creatorId: string): PrivacySettings {
  const saved = readJSON<Partial<PrivacySettings>>(key(creatorId, 'privacy'), {});
  return {
    blockedRegions: Array.isArray(saved.blockedRegions) ? saved.blockedRegions.filter((item): item is string => typeof item === 'string') : [],
    privacyNotes: typeof saved.privacyNotes === 'string' ? saved.privacyNotes : '',
    boundaries: Array.isArray(saved.boundaries) ? saved.boundaries.filter((item): item is string => typeof item === 'string') : [],
  };
}

export function savePrivacy(creatorId: string, privacy: PrivacySettings): boolean {
  return writeJSON(key(creatorId, 'privacy'), privacy);
}

export interface NotificationSettings {
  shiftReminders: boolean;
  orderAlerts: boolean;
  payoutAlerts: boolean;
  competitionAlerts: boolean;
}

export const EMPTY_NOTIFICATIONS: NotificationSettings = {
  shiftReminders: false,
  orderAlerts: false,
  payoutAlerts: false,
  competitionAlerts: false,
};

export function loadNotifications(creatorId: string): NotificationSettings {
  const saved = readJSON<Partial<NotificationSettings>>(key(creatorId, 'notifications'), {});
  return {
    shiftReminders: saved.shiftReminders === true,
    orderAlerts: saved.orderAlerts === true,
    payoutAlerts: saved.payoutAlerts === true,
    competitionAlerts: saved.competitionAlerts === true,
  };
}

export function saveNotifications(creatorId: string, settings: NotificationSettings): boolean {
  return writeJSON(key(creatorId, 'notifications'), settings);
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
}
