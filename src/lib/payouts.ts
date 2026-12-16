import { supabase, type Creator } from '@/lib/supabase';
import {
  FIXED_PLATFORMS,
  type CategoryKey,
  type PlatformConfig,
} from '@/lib/statistics';

export const PAYOUT_STATUSES = [
  'Funds Processing',
  'Ready for Request',
  'Payout Requested',
  'Payment Issued',
] as const;

export type PayoutStatus = (typeof PAYOUT_STATUSES)[number];

export const PAYOUT_METHODS = ['Bank Wire / ACH', 'USDT', 'BTC', 'Paxum', 'Revolut'] as const;
export type PayoutMethod = (typeof PAYOUT_METHODS)[number];

export interface Payout {
  id: string;
  creator_id: string;
  platform: string;
  amount_usd: number;
  status: PayoutStatus;
  withdrawn: boolean;
  proof_type: string;
  proof_ref: string;
  proof_note: string;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaymentConfig {
  creator_id: string;
  method: PayoutMethod;
  account_details: string;
  verified: boolean;
  routing_streaming: string;
  routing_off_platform: string;
  routing_subscription: string;
  updated_at: string;
}

export interface LedgerRow {
  platform: string;
  category: CategoryKey;
  gross: number;
  net: number;
  status: PayoutStatus;
  withdrawn: boolean;
  payoutId: string | null;
  proofType: string;
  proofRef: string;
  proofNote: string;
  paidAt: string | null;
}

export async function loadPayouts(): Promise<Payout[]> {
  const { data, error } = await supabase.from('payouts').select('*');
  if (error || !data) return [];
  return data as Payout[];
}

export async function loadPaymentConfigs(): Promise<PaymentConfig[]> {
  const { data, error } = await supabase.from('payment_configs').select('*');
  if (error || !data) return [];
  return data as PaymentConfig[];
}

export async function upsertPayout(
  input: Pick<Payout, 'creator_id' | 'platform'> &
    Partial<Pick<Payout, 'amount_usd' | 'status' | 'withdrawn' | 'proof_type' | 'proof_ref' | 'proof_note' | 'paid_at'>>
): Promise<Payout | null> {
  const { data, error } = await supabase
    .from('payouts')
    .upsert(input, { onConflict: 'creator_id,platform' })
    .select()
    .single();
  if (error || !data) return null;
  return data as Payout;
}

export async function upsertPaymentConfig(
  input: Pick<PaymentConfig, 'creator_id'> & Partial<Omit<PaymentConfig, 'creator_id' | 'updated_at'>>
): Promise<PaymentConfig | null> {
  const { data, error } = await supabase
    .from('payment_configs')
    .upsert({ ...input, updated_at: new Date().toISOString() }, { onConflict: 'creator_id' })
    .select()
    .single();
  if (error || !data) return null;
  return data as PaymentConfig;
}

export function platformCatalog(config: PlatformConfig): { platform: string; category: CategoryKey }[] {
  return (Object.keys(FIXED_PLATFORMS) as CategoryKey[]).flatMap((category) => [
    ...FIXED_PLATFORMS[category].map((platform) => ({ platform, category })),
    ...config[category].map((slot) => ({ platform: slot.label, category })),
  ]);
}

export function categoryOf(
  platform: string,
  config: PlatformConfig
): CategoryKey {
  const found = platformCatalog(config).find((p) => p.platform === platform);
  return found ? found.category : 'streaming';
}

export interface EntryLike {
  creator_id: string | null;
  model_name: string;
  platform: string;
  gross_usd: number | string;
  agency_pct: number | string;
}

export interface PayoutScope {
  creators: Creator[];
  entries: EntryLike[];
  payouts: Payout[];
  modelKey: string;
  platforms: string[];
  config: PlatformConfig;
}

export function buildLedger(scope: PayoutScope): LedgerRow[] {
  const { creators, entries, modelKey, platforms, config } = scope;
  const catalog = new Map(platformCatalog(config).map((p) => [p.platform, p.category]));
  const byPlatform = new Map<string, { gross: number; net: number }>();

  for (const entry of entries) {
    const name = entry.creator_id
      ? creators.find((c) => c.id === entry.creator_id)?.display_name ?? ''
      : entry.model_name || '';
    if (modelKey !== 'all') {
      const creator = creators.find((c) => c.id === modelKey);
      if (!creator || name !== creator.display_name) continue;
    }
    if (platforms.length > 0 && !platforms.includes(entry.platform)) continue;
    const gross = Number(entry.gross_usd);
    const net = gross * (1 - Number(entry.agency_pct) / 100);
    const current = byPlatform.get(entry.platform) ?? { gross: 0, net: 0 };
    current.gross += gross;
    current.net += net;
    byPlatform.set(entry.platform, current);
  }

  const rows: LedgerRow[] = [];
  for (const [platform, totals] of byPlatform) {
    const creatorIds = creators
      .filter((c) =>
        entries.some((entry) => {
          const name = entry.creator_id
            ? creators.find((x) => x.id === entry.creator_id)?.display_name ?? ''
            : entry.model_name || '';
          return (
            name === c.display_name &&
            entry.platform === platform &&
            (modelKey === 'all' || modelKey === c.id)
          );
        })
      )
      .map((c) => c.id);
    const relevant = scope.payouts.filter(
      (p) => p.platform === platform && creatorIds.includes(p.creator_id)
    );
    const payout = relevant.find((p) => p.proof_ref) ?? relevant[0] ?? null;
    rows.push({
      platform,
      category: catalog.get(platform) ?? 'streaming',
      gross: totals.gross,
      net: totals.net,
      status: payout?.status ?? 'Funds Processing',
      withdrawn: payout?.withdrawn ?? false,
      payoutId: payout?.id ?? null,
      proofType: payout?.proof_type ?? '',
      proofRef: payout?.proof_ref ?? '',
      proofNote: payout?.proof_note ?? '',
      paidAt: payout?.paid_at ?? null,
    });
  }
  return rows.sort((a, b) => b.net - a.net);
}

export const STATUS_DOT_CLASS: Record<PayoutStatus, string> = {
  'Funds Processing': 'bg-amber-400',
  'Ready for Request': 'bg-sky-400',
  'Payout Requested': 'bg-[#FF1493]',
  'Payment Issued': 'bg-emerald-400',
};

export const STATUS_PILL_CLASS: Record<PayoutStatus, string> = {
  'Funds Processing': 'border-amber-400/30 bg-amber-400/10 text-amber-300',
  'Ready for Request': 'border-sky-400/30 bg-sky-400/10 text-sky-300',
  'Payout Requested': 'border-[#FF1493]/30 bg-[#FF1493]/10 text-[#FF1493]',
  'Payment Issued': 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300',
};

export function nextStatus(status: PayoutStatus): PayoutStatus | null {
  const index = PAYOUT_STATUSES.indexOf(status);
  return index < PAYOUT_STATUSES.length - 1 ? PAYOUT_STATUSES[index + 1] : null;
}
