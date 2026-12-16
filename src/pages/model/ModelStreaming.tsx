import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  CalendarDays,
  Folder as FolderIcon,
  Info,
  Lightbulb,
  Shirt,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useModelPortal } from '@/components/ModelPortalProvider';
import { SANDBOX_CREATOR_ID } from '@/lib/creatorStore';
import {
  EMPTY_INFO,
  EMPTY_SPACE,
  fmtDate,
  fmtTime12,
  fmtDurationHours,
  loadBookings,
  loadContent,
  loadIdeas,
  loadInfo,
  loadSpace,
  loadStreamingPlatforms,
  newId,
  readMediaFile,
  saveBookings,
  saveContent,
  saveIdeas,
  saveInfo,
  saveSpace,
  sortBookings,
  type ContentItem,
  type SpaceCategoryKey,
  type SpaceData,
  type SpaceItem,
  type StreamBooking,
  type StreamFolderKey,
  type StreamIdea,
  type StreamingInfo,
} from '@/lib/modelStreaming';
import BookingSheet, { fmtWindow } from '@/pages/model/streaming/BookingSheet';
import FolderView from '@/pages/model/streaming/FolderView';
import IdeasView from '@/pages/model/streaming/IdeasView';
import InfoView from '@/pages/model/streaming/InfoView';
import SpaceView from '@/pages/model/streaming/SpaceView';
import ActivityStatusPill, { usePlatformMetrics } from '@/components/ActivityStatusPill';
import { loadAllAgencyIdeas } from '@/lib/streamIdeas';

type Panel = 'booking' | 'folders' | 'ideas' | 'info' | 'space' | null;

const QUICK_LINKS: { key: Exclude<Panel, null>; icon: LucideIcon; title: string; subtitle: string }[] = [
  { key: 'booking', icon: CalendarDays, title: 'Book a Stream', subtitle: 'Schedule shifts, view detailed stream stats & manage bookings' },
  { key: 'folders', icon: FolderIcon, title: 'Content Folder', subtitle: 'Structured platform folders, coaching guides & gallery' },
  { key: 'ideas', icon: Lightbulb, title: 'Stream Ideas', subtitle: 'Agency stream themes, room goals & tip menu prompts' },
  { key: 'info', icon: Info, title: 'My Info', subtitle: 'Stage name, timezone, languages & contact preferences' },
  { key: 'space', icon: Shirt, title: 'My Space & Outfits', subtitle: 'Selectable tech, toys, room setup & wardrobe items' },
];

const CATEGORY_LABEL: Record<SpaceCategoryKey, string> = {
  tech: 'Tech & Camera',
  toys: 'Interactive Toys',
  room: 'Streaming Space',
  outfits: 'Outfits & Wardrobe',
};

const INPUT_CLASS =
  'min-h-[52px] w-full rounded-xl border border-white/10 bg-[#111111] px-4 text-base text-white placeholder:text-[#555555] outline-none transition-colors focus:border-[#FF1493]';

export default function ModelStreaming() {
  const { creatorId } = useModelPortal();
  const effectiveCreatorId = creatorId ?? SANDBOX_CREATOR_ID;
  const isSandbox = effectiveCreatorId === SANDBOX_CREATOR_ID;

  const [platforms, setPlatforms] = useState<string[]>([]);
  const [bookings, setBookings] = useState<StreamBooking[]>([]);
  const [items, setItems] = useState<ContentItem[]>([]);
  const [ideas, setIdeas] = useState<StreamIdea[]>([]);
  const [info, setInfo] = useState<StreamingInfo>(EMPTY_INFO);
  const [space, setSpace] = useState<SpaceData>(EMPTY_SPACE);
  const [storageError, setStorageError] = useState(false);

  const [panel, setPanel] = useState<Panel>(null);
  const [bookingSheet, setBookingSheet] = useState(false);
  const [editTarget, setEditTarget] = useState<StreamBooking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<StreamBooking | null>(null);

  const [folderPlatform, setFolderPlatform] = useState<string | null>(null);
  const [folderKey, setFolderKey] = useState<StreamFolderKey | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const statusMap = usePlatformMetrics(effectiveCreatorId);

  /* ---------- Load local data (re-reads when the viewed creator changes) ---------- */

  const refreshData = useCallback((id: string) => {
    setPlatforms(loadStreamingPlatforms(id));
    setBookings(sortBookings(loadBookings(id)));
    setItems(loadContent(id));
    setIdeas(loadIdeas(id));
    setInfo(loadInfo(id));
    setSpace(loadSpace(id));
  }, []);

  useEffect(() => {
    refreshData(effectiveCreatorId);
    setPanel(null);
    setFolderPlatform(null);
    setFolderKey(null);
  }, [effectiveCreatorId, refreshData]);

  /* ---------- Bookings ---------- */

  const upsertBooking = (next: StreamBooking) => {
    setBookings((prev) => {
      const updated = prev.some((b) => b.id === next.id)
        ? prev.map((b) => (b.id === next.id ? next : b))
        : [...prev, next];
      const sorted = sortBookings(updated);
      if (!saveBookings(effectiveCreatorId, sorted)) setStorageError(true);
      return sorted;
    });
  };

  const handleConfirmBooking = (draft: {
    platforms: string[];
    weekday: string;
    date: string;
    start: string;
    end: string;
    note: string;
  }) => {
    const now = new Date().toISOString();
    const next: StreamBooking = editTarget
      ? { ...editTarget, ...draft, updated_at: now }
      : { id: newId(), ...draft, created_at: now, updated_at: now };
    upsertBooking(next);
    setBookingSheet(false);
    setEditTarget(null);
  };

  const handleCancelBooking = () => {
    if (!cancelTarget) return;
    setBookings((prev) => {
      const updated = prev.filter((b) => b.id !== cancelTarget.id);
      if (!saveBookings(effectiveCreatorId, updated)) setStorageError(true);
      return updated;
    });
    setCancelTarget(null);
  };

  /* ---------- Content uploads ---------- */

  const handleUpload = async (folder: StreamFolderKey, files: FileList | null) => {
    if (!folderPlatform || !files || files.length === 0) return;
    setUploading(true);
    setUploadError(null);
    const now = new Date().toISOString();
    const read: ContentItem[] = [];
    const sessionOnly: string[] = [];
    for (const file of Array.from(files)) {
      const result = await readMediaFile(file);
      if (!result.persisted) sessionOnly.push(file.name);
      read.push({
        id: newId(),
        platform: folderPlatform,
        folder,
        kind: result.kind,
        name: result.name,
        size: result.size,
        src: result.src,
        persisted: result.persisted,
        created_at: now,
      });
    }
    setUploading(false);
    if (read.length === 0) {
      setUploadError('Could not read those files. Please try again.');
      return;
    }
    setItems((prev) => {
      const next = [...prev, ...read];
      if (!saveContent(effectiveCreatorId, next)) setStorageError(true);
      return next;
    });
    if (sessionOnly.length > 0) {
      setUploadError(
        sessionOnly.slice(0, 3).join(', ') +
          (sessionOnly.length > 3 ? ' and more' : '') +
          ' shown for this session only (too large to keep saved).'
      );
    }
  };

  const handleRemoveItem = (item: ContentItem) => {
    setItems((prev) => {
      const next = prev.filter((i) => i.id !== item.id);
      if (!saveContent(effectiveCreatorId, next)) setStorageError(true);
      return next;
    });
  };

  /* ---------- Ideas / info / space ---------- */

  const handleAddIdea = (idea: Omit<StreamIdea, 'id'>): boolean => {
    const next = [...ideas, { ...idea, id: newId() }];
    if (!saveIdeas(effectiveCreatorId, next)) return false;
    setIdeas(next);
    return true;
  };

  const handleUpdateIdea = (id: string, title: string, details: string): boolean => {
    const next = ideas.map((i) =>
      i.id === id
        ? { ...i, title: title.trim(), details: details.trim(), updatedAt: new Date().toISOString() }
        : i
    );
    if (!saveIdeas(effectiveCreatorId, next)) return false;
    setIdeas(next);
    return true;
  };

  const handleRemoveIdea = (id: string) => {
    const next = ideas.filter((i) => i.id !== id);
    if (!saveIdeas(effectiveCreatorId, next)) {
      setStorageError(true);
      return;
    }
    setIdeas(next);
  };

  const handleSaveInfo = (next: StreamingInfo): boolean => {
    if (!saveInfo(effectiveCreatorId, next)) return false;
    setInfo(next);
    return true;
  };

  const handleSaveSpace = (next: SpaceData): boolean => {
    if (!saveSpace(effectiveCreatorId, next)) return false;
    setSpace(next);
    return true;
  };

  /* ---------- Booking dashboard math ---------- */

  const upcoming = useMemo(
    () => sortBookings(bookings).filter((b) => b.date >= todayIso()),
    [bookings]
  );
  const totalHours = useMemo(() => {
    const minutes = bookings.reduce((sum, b) => {
      const [sh, sm] = b.start.split(':').map(Number);
      const [eh, em] = b.end.split(':').map(Number);
      const mins = (eh || 0) * 60 + (em || 0) - ((sh || 0) * 60 + (sm || 0));
      return sum + (mins > 0 ? mins : 0);
    }, 0);
    return Math.round((minutes / 60) * 10) / 10;
  }, [bookings]);
  const activePlatforms = useMemo(
    () => Array.from(new Set(bookings.flatMap((b) => b.platforms))),
    [bookings]
  );
  const next = upcoming[0] ?? null;

  const openBooking = () => {
    setEditTarget(null);
    setBookingSheet(true);
  };
  const openReschedule = (booking: StreamBooking) => {
    setEditTarget(booking);
    setBookingSheet(true);
  };

  /* ---------- Sub-views ---------- */

  /* ---------- Sub-views ---------- */

  const panelView: ReactNode =
    panel === 'booking' ? (
      <BookingView
        bookings={bookings}
        totalHours={totalHours}
        activePlatforms={activePlatforms}
        next={next}
        onBook={openBooking}
        onReschedule={openReschedule}
        onCancel={(b) => setCancelTarget(b)}
        onBack={() => setPanel(null)}
      />
    ) : panel === 'folders' ? (
      <FolderSubView
        items={items}
        uploading={uploading}
        uploadError={uploadError}
        folderPlatform={folderPlatform}
        folderKey={folderKey}
        onOpenPlatform={setFolderPlatform}
        onOpenFolder={setFolderKey}
        onUpload={handleUpload}
        onRemove={handleRemoveItem}
        onBack={() => {
          setPanel(null);
          setFolderPlatform(null);
          setFolderKey(null);
        }}
      />
    ) : panel === 'ideas' ? (
      <IdeasView
        ideas={[
          ...Object.values(loadAllAgencyIdeas(effectiveCreatorId)).reduce((all, list) => [...all, ...list], [] as StreamIdea[]),
          ...ideas,
        ]}
        onAdd={handleAddIdea}
        onUpdate={handleUpdateIdea}
        onRemove={handleRemoveIdea}
        onBack={() => setPanel(null)}
      />
    ) : panel === 'info' ? (
      <InfoView info={info} onSave={handleSaveInfo} onBack={() => setPanel(null)} />
    ) : panel === 'space' ? (
      <SpaceView space={space} onSave={handleSaveSpace} onBack={() => setPanel(null)} />
    ) : null;

  /* ---------- Main hub ---------- */

  const viewingLabel = isSandbox ? 'Sandbox preview' : 'Your hub';

  return (
    <>
      {panelView}
      {panel === null && (
      <div className="space-y-8">
      {storageError && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
          Your device storage is full — your last change may not have saved. Free up space or remove a
          few items and try again.
        </div>
      )}

      <section className="rounded-3xl border border-white/10 bg-[#0A0A0A] p-6 sm:p-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#FF1493] text-black">
            <Video size={23} />
          </span>
          <div className="min-w-0">
            <h1 className="text-[25px] font-bold leading-tight text-white">Live Streaming Hub</h1>
            <p className="mt-2 text-base leading-relaxed text-[#888888]">
              Book your stream shifts, manage platform folders, and prep your space &amp; outfits.
            </p>
          </div>
        </div>
        <p className="mt-5 text-sm text-[#666666]">{viewingLabel}</p>
        {platforms.length > 0 && (
          <div className="mt-5 border-t border-white/10 pt-5">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.24em] text-[#888888]">Platform Activity Status</p>
            <div className="flex flex-wrap gap-2">
              {platforms.map((name) => (
                <span key={name} className="flex items-center gap-2 rounded-full border border-white/10 bg-[#111111] py-1 pl-3 pr-1.5">
                  <span className="text-sm font-semibold text-white">{name}</span>
                  <ActivityStatusPill creatorId={effectiveCreatorId} platform={name} status={statusMap.byPlatform[name] ?? 'No activity'} interactive={false} />
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      <section>
        <p className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-[#888888]">Quick Links</p>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {QUICK_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <button
                key={link.key}
                onClick={() => setPanel(link.key)}
                className="group flex min-h-[142px] flex-col items-start justify-between rounded-2xl border border-white/10 bg-[#0A0A0A] p-4 text-left transition-all hover:-translate-y-0.5 hover:border-[#FF1493]/60 hover:bg-[#111111] sm:min-h-[154px] sm:p-5"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FF1493] text-black transition-transform group-hover:scale-105">
                  <Icon size={20} />
                </span>
                <span className="mt-5 block">
                  <span className="block text-base font-bold leading-tight text-white sm:text-[17px]">
                    {link.title}
                  </span>
                  <span className="mt-1 block line-clamp-2 text-sm leading-snug text-[#888888]">
                    {link.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>
      </div>
      )}

      {bookingSheet && (
        <BookingSheet
          platforms={platforms}
          existing={editTarget}
          onClose={() => {
            setBookingSheet(false);
            setEditTarget(null);
          }}
          onConfirm={handleConfirmBooking}
        />
      )}

      {cancelTarget && (
        <div className="fixed inset-0 z-[9998] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setCancelTarget(null)} aria-hidden="true" />
          <div className="relative w-full max-w-sm rounded-3xl border border-white/10 bg-[#0A0A0A] p-6">
            <h3 className="text-xl font-bold text-white">Cancel this stream?</h3>
            <p className="mt-2 text-base leading-relaxed text-[#888888]">
              {fmtDate(cancelTarget.date)} · {fmtWindow(cancelTarget.start, cancelTarget.end)} —
              this removes the booking from your schedule.
            </p>
            <div className="mt-6 flex gap-3">
              <button
                onClick={() => setCancelTarget(null)}
                className="min-h-[52px] flex-1 rounded-xl border border-white/10 bg-[#111111] px-4 text-base font-semibold text-white transition-colors hover:border-white/25"
              >
                Keep Booking
              </button>
              <button
                onClick={handleCancelBooking}
                className="min-h-[52px] flex-1 rounded-xl bg-red-500 px-4 text-base font-semibold text-white transition-opacity hover:opacity-90"
              >
                Cancel Stream
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

/* ---------- Sub-view shell ---------- */

function SubViewShell({
  title,
  subtitle,
  onBack,
  children,
}: {
  title: string;
  subtitle: string;
  onBack: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="w-full space-y-6">
      <button
        onClick={onBack}
        className="flex min-h-[48px] items-center gap-2 rounded-xl px-1 text-base font-semibold text-[#FF1493] transition-colors hover:text-white"
      >
        <ArrowLeft size={20} /> Back to Live Streaming Hub
      </button>
      <div>
        <h1 className="text-[25px] font-bold leading-tight text-white">{title}</h1>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-[#888888]">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}

/* ---------- Tile 1: Booking dashboard ---------- */

function BookingView({
  bookings,
  totalHours,
  activePlatforms,
  next,
  onBook,
  onReschedule,
  onCancel,
  onBack,
}: {
  bookings: StreamBooking[];
  totalHours: number;
  activePlatforms: string[];
  next: StreamBooking | null;
  onBook: () => void;
  onReschedule: (b: StreamBooking) => void;
  onCancel: (b: StreamBooking) => void;
  onBack: () => void;
}) {
  return (
    <SubViewShell
      title="Book a Stream"
      subtitle="Schedule shifts, view detailed stream stats & manage bookings"
      onBack={onBack}
    >
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Total Streams Booked" value={String(bookings.length)} />
        <StatCard label="Total Hours Scheduled" value={totalHours + 'h'} />
        <StatCard
          label="Active Platforms Booked"
          value={activePlatforms.length ? activePlatforms.join(', ') : 'None yet'}
          small
        />
        <StatCard
          label="Next Upcoming Stream"
          value={
            next
              ? fmtDate(next.date) + ' · ' + fmtWindow(next.start, next.end)
              : 'No upcoming shift'
          }
          sub={next ? next.platforms.join(' · ') : undefined}
          small
        />
      </div>

      <button
        onClick={onBook}
        className="flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl bg-[#FF1493] px-6 text-base font-semibold text-white transition-opacity hover:opacity-90"
      >
        <CalendarPlus size={19} /> Book a Stream
      </button>

      <section>
        <p className="mb-4 text-xs font-bold uppercase tracking-[0.24em] text-[#888888]">
          Your Booked Streams
        </p>
        {bookings.length === 0 ? (
          <div className="flex min-h-[240px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-[#0A0A0A] p-10 text-center">
            <CalendarDays size={22} className="text-[#666666]" />
            <p className="max-w-sm text-base leading-relaxed text-[#888888]">
              No streams booked yet — tap + Book a Stream above to schedule your first shift
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {bookings.map((booking) => (
              <article key={booking.id} className="rounded-2xl border border-white/10 bg-[#0A0A0A] p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#FF1493]/15 px-3 py-1 text-xs font-bold text-[#FF1493]">
                    {booking.weekday} · {fmtDate(booking.date)}
                  </span>
                  <span className="rounded-full bg-white/5 px-3 py-1 text-xs font-semibold text-[#cccccc]">
                    {fmtWindow(booking.start, booking.end)} · {fmtDurationHours(booking.start, booking.end)}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {booking.platforms.map((p) => (
                    <span
                      key={p}
                      className="rounded-full border border-[#FF1493]/40 bg-[#FF1493]/10 px-3 py-1 text-xs font-semibold text-[#FF1493]"
                    >
                      {p}
                    </span>
                  ))}
                </div>
                {booking.note && (
                  <p className="mt-3 text-base leading-relaxed text-[#888888]">{booking.note}</p>
                )}
                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    onClick={() => onReschedule(booking)}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#111111] px-5 text-base font-semibold text-white transition-colors hover:border-[#FF1493]/60 hover:text-[#FF1493]"
                  >
                    <CalendarPlus size={17} /> Reschedule
                  </button>
                  <button
                    onClick={() => onCancel(booking)}
                    className="flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-white/10 bg-[#111111] px-5 text-base font-semibold text-white transition-colors hover:border-red-500/40 hover:text-red-400"
                  >
                    <X size={17} /> Cancel
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </SubViewShell>
  );
}

function StatCard({
  label,
  value,
  sub,
  small = false,
}: {
  label: string;
  value: string;
  sub?: string;
  small?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#0A0A0A] p-4 sm:p-5">
      <p className="text-xs font-bold uppercase tracking-wide text-[#888888]">{label}</p>
      <p
        className={
          'mt-2 font-bold leading-tight text-white ' + (small ? 'text-base' : 'text-[26px]')
        }
      >
        {value}
      </p>
      {sub && <p className="mt-1 text-sm text-[#666666]">{sub}</p>}
    </div>
  );
}

/* ---------- Tile 2: Content Folder wrapper ---------- */

function FolderSubView({
  items,
  uploading,
  uploadError,
  folderPlatform,
  folderKey,
  onOpenPlatform,
  onOpenFolder,
  onUpload,
  onRemove,
  onBack,
}: {
  items: ContentItem[];
  uploading: boolean;
  uploadError: string | null;
  folderPlatform: string | null;
  folderKey: StreamFolderKey | null;
  onOpenPlatform: (p: string) => void;
  onOpenFolder: (f: StreamFolderKey) => void;
  onUpload: (folder: StreamFolderKey, files: FileList | null) => void;
  onRemove: (item: ContentItem) => void;
  onBack: () => void;
}) {
  return (
    <SubViewShell
      title="Content Folder"
      subtitle="Structured platform folders, coaching guides & gallery"
      onBack={onBack}
    >
      <FolderView
        platform={folderPlatform}
        folder={folderKey}
        items={items}
        uploading={uploading}
        uploadError={uploadError}
        onOpenPlatform={onOpenPlatform}
        onOpenFolder={onOpenFolder}
        onBack={onBack}
        onUpload={onUpload}
        onRemove={onRemove}
      />
    </SubViewShell>
  );
}

/* ---------- Shared platform grid used by FolderView ---------- */

export function PlatformFolderGrid({
  items,
  platforms,
  onOpenPlatform,
}: {
  items: ContentItem[];
  platforms: string[];
  onOpenPlatform: (p: string) => void;
}) {
  const { creatorId } = useModelPortal();
  const effectiveCreatorId = creatorId ?? SANDBOX_CREATOR_ID;
  const statusMap = usePlatformMetrics(effectiveCreatorId);
  return (
    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
      {platforms.map((name) => {
        const count = items.filter((i) => i.platform === name).length;
        return (
          <button
            key={name}
            onClick={() => onOpenPlatform(name)}
            className="flex min-h-[104px] flex-col justify-between rounded-2xl border border-white/10 bg-[#0A0A0A] p-4 text-left transition-colors hover:border-[#FF1493]/50"
          >
            <span className="flex items-center justify-between gap-2">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FF1493]/15 text-[#FF1493]">
                <FolderIcon size={18} />
              </span>
              <span className="flex items-center gap-2">
                <ActivityStatusPill creatorId={effectiveCreatorId} platform={name} status={statusMap.byPlatform[name] ?? 'No activity'} interactive={false} />
                <span className="rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-semibold text-[#cccccc]">
                  {count}
                </span>
              </span>
            </span>
            <span>
              <span className="block text-base font-bold text-white">{name}</span>
              <span className="mt-0.5 block text-sm text-[#888888]">
                {count} item{count === 1 ? '' : 's'} across 5 sub-folders
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------- Today helper ---------- */

function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return y + '-' + m + '-' + d;
}
