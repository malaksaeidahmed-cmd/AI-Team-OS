import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BellRing,
  BookOpen,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CloudOff,
  ExternalLink,
  Kanban,
  LayoutDashboard,
  LayoutGrid,
  LogOut,
  Megaphone,
  Menu,
  Search,
  Settings,
  Sparkles,
  Users,
  Video,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  dismissPermissionPrompt,
  getNotificationEnvironment,
  isPermissionPromptDismissed,
  requestOSNotificationPermission,
} from '../../services/notificationService';
import { DEPARTMENTS } from '../../types/team';
import { QuickBroadcastModal } from '../admin/QuickBroadcastModal';
import { BrandLogo, BrandMarkSVG } from '../shared/BrandLogo';
import { CommandPalette } from '../shared/CommandPalette';
import { LiveNotificationToast } from '../shared/LiveNotificationToast';
import { NotificationsDrawer } from '../shared/NotificationsDrawer';
import { OfflineIndicator, PWAInstallButton } from '../shared/PWAInstallButton';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.FC<{ className?: string }>;
  adminOnly?: boolean;
}

const MANAGER_NAV: NavItem[] = [
  { to: '/admin', label: 'مركز القيادة', shortLabel: 'القيادة', icon: LayoutDashboard },
  { to: '/admin/architect', label: 'مدير العمليات AI', shortLabel: 'العمليات AI', icon: Sparkles },
  { to: '/admin/board', label: 'المشاريع والمهام 2.0', shortLabel: 'المهام', icon: Kanban },
  { to: '/admin/meet', label: 'بوابة الاجتماعات', shortLabel: 'الاجتماعات', icon: Video },
  { to: '/admin/event-day', label: 'يوم الإيفنت 2.0', shortLabel: 'الإيفنت', icon: CalendarCheck2 },
  { to: '/admin/knowledge', label: 'مركز المعرفة و SOP', shortLabel: 'المعرفة', icon: BookOpen },
  { to: '/admin/team', label: 'الفريق والحسابات', shortLabel: 'الفريق', icon: Users },
  { to: '/admin/analytics', label: 'التحليلات والتقارير', shortLabel: 'التحليلات', icon: BarChart3 },
  { to: '/admin/settings', label: 'الإعدادات والتدقيق', shortLabel: 'الإعدادات', icon: Settings, adminOnly: true },
];

const EMPLOYEE_NAV: NavItem[] = [
  { to: '/workspace', label: 'مهامي اليومية', shortLabel: 'مهامي', icon: ClipboardCheck },
  { to: '/workspace/meet', label: 'بوابة الاجتماعات', shortLabel: 'الاجتماعات', icon: Video },
  { to: '/workspace/event-day', label: 'يوم الإيفنت 2.0', shortLabel: 'الإيفنت', icon: CalendarCheck2 },
  { to: '/workspace/progress', label: 'تقييمي وبطاقتي QR', shortLabel: 'تقدمي', icon: Award },
  { to: '/workspace/sops', label: 'مركز المعرفة و SOP', shortLabel: 'المعرفة', icon: BookOpen },
];

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const {
    currentUser,
    db,
    storageMode,
    syncError,
    unreadNotificationsCount,
    updateNotificationPrefs,
    unpinAnnouncement,
    logout,
  } = useTeamOS();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifEnv, setNotifEnv] = useState(() => getNotificationEnvironment());
  const [promptDismissed, setPromptDismissed] = useState(() => isPermissionPromptDismissed());
  const location = useLocation();

  const handleEnableDeviceNotifications = async () => {
    const perm = await requestOSNotificationPermission();
    setNotifEnv(getNotificationEnvironment());
    if (perm === 'granted') {
      updateNotificationPrefs({ osNotifications: true });
      dismissPermissionPrompt();
      setPromptDismissed(true);
    }
  };

  const handleDismissNotifPrompt = () => {
    dismissPermissionPrompt();
    setPromptDismissed(true);
  };

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Auto-close mobile navigation sheet on route change
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  if (!currentUser) return null;

  const isAdmin = currentUser.role === 'admin';
  const isManager = isAdmin || currentUser.role === 'team_lead';

  const navItems = isManager
    ? MANAGER_NAV.filter((item) => !item.adminOnly || isAdmin)
    : EMPLOYEE_NAV;

  const hasLiveMeeting = (db.meetings || []).some((m) => m.status === 'live');

  // Manager primary mobile tabs (4 direct tabs + 5th "المزيد" drawer trigger)
  const managerMobilePrimaryPaths = ['/admin', '/admin/board', '/admin/meet', '/admin/event-day'];
  const mobileDirectNavItems = isManager
    ? managerMobilePrimaryPaths
        .map((path) => navItems.find((item) => item.to === path))
        .filter((item): item is NavItem => Boolean(item))
    : EMPLOYEE_NAV;

  const isMoreTabActive =
    isManager &&
    !managerMobilePrimaryPaths.some((p) =>
      p === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(p)
    );

  const activeNav = location.pathname.startsWith('/meet')
    ? navItems.find((i) => i.to.endsWith('/meet')) || navItems[0]
    : navItems.find((item) =>
        item.to === '/admin' || item.to === '/workspace'
          ? location.pathname === item.to
          : location.pathname.startsWith(item.to)
      ) || navItems[0];

  const userInitials = (currentUser.fullName || currentUser.username)
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('');

  const roleBadgeLabel =
    currentUser.role === 'admin'
      ? 'المدير العام (Admin)'
      : currentUser.role === 'team_lead'
      ? 'قائد فريق (Team Lead)'
      : currentUser.department
      ? DEPARTMENTS[currentUser.department].shortAr
      : 'عضو فريق';

  return (
    <div className="flex min-h-screen bg-[#0B0B0F] text-[#F4F4F5]">
      {/* Desktop Collapsible Sidebar (RTL right edge) */}
      <aside
        className={`no-print sticky top-0 hidden h-screen shrink-0 flex-col justify-between border-l border-[#23232F] bg-[#121218] transition-all duration-200 lg:flex ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[266px]'
        }`}
      >
        <div className="flex flex-col overflow-y-auto">
          {/* Sidebar Brand Header with official IS ribbon logo */}
          <div className="flex h-16 items-center justify-between border-b border-[#23232F] px-3.5">
            {sidebarCollapsed ? (
              <a
                href="https://islamsaeid.me"
                target="_blank"
                rel="noopener noreferrer"
                title="إسلام سعيد | TEAM OS"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#23232F] bg-[#0B0B0F] p-1"
              >
                <BrandMarkSVG size={26} />
              </a>
            ) : (
              <BrandLogo variant="horizontal" />
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'توسيع القائمة الجانبية' : 'طي القائمة الجانبية'}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-[#181822] hover:text-white"
            >
              {sidebarCollapsed ? (
                <ChevronLeft className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Nav Links */}
          <nav aria-label="القائمة الرئيسية" className="mt-4 space-y-1 px-2.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isExact = item.to === '/admin' || item.to === '/workspace';
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={isExact}
                  title={sidebarCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors whitespace-nowrap ${
                      isActive
                        ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                        : 'text-zinc-400 hover:bg-[#181822] hover:text-[#F4F4F5]'
                    }`
                  }
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" />
                  {!sidebarCollapsed && (
                    <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                      <span className="truncate">{item.label}</span>
                      {item.to.endsWith('/meet') && hasLiveMeeting && (
                        <span
                          aria-label="اجتماع مباشر الآن"
                          className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#22C55E]"
                        />
                      )}
                    </span>
                  )}
                </NavLink>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Profile & Branding */}
        <div className="space-y-3 border-t border-[#23232F] p-3">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 px-1">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-xs font-bold text-[#FF4D94]">
                {userInitials}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-[#F4F4F5]">{currentUser.fullName}</p>
                <p className="truncate text-[11px] text-zinc-400">{roleBadgeLabel}</p>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={logout}
              title="تسجيل الخروج"
              className="flex min-h-[40px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-medium text-zinc-300 transition-colors hover:border-[#EF4444]/50 hover:text-[#FCA5A5]"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span>تسجيل الخروج</span>}
            </button>
          </div>

          {!sidebarCollapsed && (
            <a
              href="https://islamsaeid.me"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 py-1.5 text-[11px] text-zinc-400 transition-colors hover:border-[#FF4D94]/40 hover:text-[#FF4D94]"
            >
              <span className="truncate font-semibold">
                إسلام سعيد <span className="text-zinc-600">|</span>{' '}
                <span className="num-ltr text-[#FF4D94]">TEAM OS</span>
              </span>
              <ExternalLink className="h-3 w-3 shrink-0" />
            </a>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        {/* Clean Compact Top Bar (54px on mobile to honor <= 15% sticky chrome cap) */}
        <header className="no-print sticky top-0 z-30 flex h-[54px] items-center justify-between gap-2.5 border-b border-[#23232F] bg-[#0B0B0F]/95 px-3.5 backdrop-blur-md sm:px-6 lg:h-16 lg:px-8">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <a
              href="https://islamsaeid.me"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="إسلام سعيد | TEAM OS"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] p-1 lg:hidden"
            >
              <BrandMarkSVG size={22} />
            </a>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-[15px] font-bold text-[#F4F4F5] lg:text-lg">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="فتح لوحة الأوامر والبحث السريع (Cmd+K)"
              className="flex h-10 w-10 items-center justify-center gap-2 rounded-lg border border-[#23232F] bg-[#121218] text-xs text-zinc-400 transition-colors hover:border-[#FF4D94]/50 hover:text-[#F4F4F5] sm:w-auto sm:px-3"
            >
              <Search className="h-4 w-4 text-[#FF4D94]" />
              <span className="hidden sm:inline">بحث سريع...</span>
              <kbd className="num-ltr hidden rounded border border-[#23232F] bg-[#0B0B0F] px-1.5 py-0.5 text-[10px] text-zinc-400 md:inline">
                ⌘K
              </kbd>
            </button>

            <div className="hidden sm:block">
              <PWAInstallButton compact />
            </div>

            <button
              type="button"
              onClick={() => setNotifOpen(true)}
              aria-label={`الإشعارات (${unreadNotificationsCount} غير مقروء)`}
              className="relative flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] text-zinc-300 transition-colors hover:border-[#FF4D94]/50 hover:text-white"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="num-ltr absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-1 text-[10px] font-extrabold text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            {/* Mobile Full Menu Trigger (replaces cramped Settings + Logout icons on mobile) */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح القائمة الكاملة والحساب"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] text-zinc-200 transition-colors hover:border-[#FF4D94]/50 hover:text-white lg:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-3.5 pt-3.5 pb-24 sm:px-6 sm:pt-4 lg:px-8 lg:py-6">
          {/* Admin Warning Banner when Firebase keys are missing (localStorage fallback mode) */}
          {isAdmin && storageMode === 'local' && (
            <div
              role="status"
              aria-label="تنبيه وضع التخزين المحلي"
              className="no-print mb-3.5 flex items-start gap-2.5 rounded-xl border border-[#F59E0B]/40 bg-[#1B150B] px-3 py-2.5 sm:mb-4 sm:px-4 sm:py-3"
            >
              <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#FCD34D] sm:text-sm">
                  النظام يعمل في الوضع المحلي فقط
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/80 sm:text-xs">
                  الحسابات والمهام محفوظة مؤقتاً على هذا المتصفح فقط حتى تتم إضافة مفاتيح Firebase (
                  <span className="num-ltr font-mono text-[#FCD34D]">VITE_FIREBASE_*</span>).
                </p>
              </div>
            </div>
          )}

          {/* Admin Sync Error Banner when Firebase is configured but unreachable / denied */}
          {isAdmin && storageMode === 'firestore' && syncError && (
            <div
              role="alert"
              className="no-print mb-3.5 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/40 bg-[#1F0F13] px-3 py-2.5 sm:mb-4 sm:px-4 sm:py-3"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#F87171]" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#FCA5A5] sm:text-sm">
                  تنبيه مزامنة Firebase Firestore
                </p>
                <p className="mt-0.5 text-[11px] leading-relaxed text-red-200/80 sm:text-xs">
                  {syncError}
                </p>
              </div>
            </div>
          )}

          {/* One-Tap Dismissible OS Notification Activation Banner */}
          {!promptDismissed &&
            notifEnv.isSupported &&
            !notifEnv.needsIOSInstall &&
            notifEnv.permission === 'default' && (
              <div
                role="region"
                aria-label="تفعيل إشعارات الجهاز"
                className="no-print mb-3.5 flex flex-col gap-2.5 rounded-xl border border-[#FF4D94]/30 bg-[#15111A] px-3 py-2.5 sm:mb-4 sm:flex-row sm:items-center sm:justify-between sm:px-4"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#E11D84]/15 text-[#FF4D94]">
                    <BellRing className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#F4F4F5]">
                      فعّل إشعارات شريط التنبيهات للموبايل والكمبيوتر
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      تصلك المهام الجديدة، العوائق، وتنبيهات الإدارة فورياً حتى في الخلفية.
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEnableDeviceNotifications}
                    className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3 text-xs font-bold text-white sm:flex-initial whitespace-nowrap"
                  >
                    <BellRing className="h-3.5 w-3.5" />
                    <span>تفعيل الإشعارات</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDismissNotifPrompt}
                    aria-label="إخفاء تذكير تفعيل الإشعارات"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

          {/* Strictly Conditional Pinned Announcement / Meeting Bar */}
          {db.announcement.isActive && db.announcement.message.trim() && (
            <div
              role="region"
              aria-label="إعلان هام للفريق"
              className="no-print mb-4 flex flex-col gap-2.5 rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] px-3 py-2.5 sm:mb-5 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-4 sm:py-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D94]" />
                <p className="text-xs leading-relaxed font-medium text-[#F4F4F5] sm:text-sm">
                  {db.announcement.message}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {db.announcement.linkUrl &&
                  (db.announcement.linkUrl.startsWith('/') ? (
                    <Link
                      to={db.announcement.linkUrl}
                      className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-3.5 py-1.5 text-xs font-extrabold text-white transition-opacity hover:opacity-95 whitespace-nowrap sm:flex-initial"
                    >
                      <Video className="h-3.5 w-3.5" />
                      <span>{db.announcement.linkLabel || 'دخول الاجتماع'}</span>
                    </Link>
                  ) : (
                    <a
                      href={db.announcement.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#0B0B0F] px-3 py-1.5 text-xs font-semibold text-[#FF4D94] transition-colors hover:bg-[#E11D84]/15 whitespace-nowrap sm:flex-initial"
                    >
                      <span>{db.announcement.linkLabel || 'فتح الرابط'}</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  ))}
                {isManager && (
                  <button
                    type="button"
                    onClick={unpinAnnouncement}
                    title="إلغاء تثبيت الإعلان"
                    aria-label="إلغاء تثبيت الإعلان"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:border-[#FF4D94]/40 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}

          {children}
        </main>

        {/* Mobile Bottom Tab Bar (58px height) */}
        <nav
          aria-label="التنقل السريع للموبايل"
          className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-[#23232F] bg-[#121218]/95 backdrop-blur-md lg:hidden"
        >
          <div className="grid h-[58px] grid-cols-5 items-center pb-safe">
            {mobileDirectNavItems.map((item) => {
              const Icon = item.icon;
              const isExact = item.to === '/admin' || item.to === '/workspace';
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={isExact}
                  className={({ isActive }) =>
                    `relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors ${
                      isActive ? 'font-bold text-[#FF4D94]' : 'text-zinc-400 hover:text-zinc-200'
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive && (
                        <span className="absolute top-0 h-[2px] w-8 rounded-b-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00]" />
                      )}
                      <Icon className="h-[19px] w-[19px]" />
                      <span className="max-w-full truncate">{item.shortLabel}</span>
                    </>
                  )}
                </NavLink>
              );
            })}

            {isManager && (
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="المزيد من الصفحات"
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-medium transition-colors ${
                  isMoreTabActive || mobileMenuOpen
                    ? 'font-bold text-[#FF4D94]'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {(isMoreTabActive || mobileMenuOpen) && (
                  <span className="absolute top-0 h-[2px] w-8 rounded-b-full bg-gradient-to-l from-[#E11D84] to-[#FF6B00]" />
                )}
                <LayoutGrid className="h-[19px] w-[19px]" />
                <span className="max-w-full truncate">المزيد</span>
              </button>
            )}
          </div>
        </nav>
      </div>

      {/* Mobile Full Navigation Bottom Sheet Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="no-print fixed inset-0 z-50 flex items-end lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/75 backdrop-blur-xs"
            />
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="القائمة الكاملة"
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 320 }}
              className="relative z-10 max-h-[85vh] w-full overflow-y-auto rounded-t-2xl border-t border-[#23232F] bg-[#121218] px-4 pt-3 pb-6"
            >
              {/* Drag Handle */}
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-700" />

              {/* Header */}
              <div className="flex items-center justify-between border-b border-[#23232F] pb-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#23232F] bg-[#0B0B0F] text-xs font-bold text-[#FF4D94]">
                    {userInitials}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F4F4F5]">{currentUser.fullName}</p>
                    <p className="truncate text-[11px] text-zinc-400">
                      {roleBadgeLabel}
                      {currentUser.internCode ? ` · ${currentUser.internCode}` : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="إغلاق القائمة"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* All Navigation Routes Grid */}
              <div className="mt-4">
                <p className="mb-2 text-[11px] font-semibold text-zinc-400">
                  جميع أقسام النظام
                </p>
                <nav aria-label="جميع الأقسام للموبايل" className="grid grid-cols-2 gap-2">
                  {navItems.map((item) => {
                    const Icon = item.icon;
                    const isExact = item.to === '/admin' || item.to === '/workspace';
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={isExact}
                        onClick={() => setMobileMenuOpen(false)}
                        className={({ isActive }) =>
                          `flex min-h-[48px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs font-semibold transition-colors ${
                            isActive
                              ? 'border-transparent bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
                              : 'border-[#23232F] bg-[#0B0B0F] text-zinc-200 hover:border-[#FF4D94]/50'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </NavLink>
                    );
                  })}
                </nav>
              </div>

              {/* Utility Actions */}
              <div className="mt-4 space-y-2 border-t border-[#23232F] pt-4 pb-safe">
                <div className="grid grid-cols-2 gap-2">
                  <PWAInstallButton showGuideFallback className="min-h-[44px] w-full" />
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      logout();
                    }}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#EF4444]/40 bg-[#1B1014] px-3 text-xs font-semibold text-[#FCA5A5] transition-colors hover:bg-[#EF4444]/20"
                  >
                    <LogOut className="h-4 w-4 shrink-0" />
                    <span>تسجيل الخروج</span>
                  </button>
                </div>
                <a
                  href="https://islamsaeid.me"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex min-h-[40px] items-center justify-between rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-zinc-400"
                >
                  <span className="font-semibold">
                    إسلام سعيد <span className="text-zinc-600">|</span>{' '}
                    <span className="num-ltr text-[#FF4D94]">TEAM OS</span>
                  </span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                </a>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        onOpenBroadcast={isManager ? () => setBroadcastOpen(true) : undefined}
        onOpenNotifications={() => setNotifOpen(true)}
      />
      <NotificationsDrawer
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        onOpenBroadcast={isManager ? () => setBroadcastOpen(true) : undefined}
      />
      {isManager && (
        <QuickBroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />
      )}
      <LiveNotificationToast />
      <OfflineIndicator />
    </div>
  );
};
