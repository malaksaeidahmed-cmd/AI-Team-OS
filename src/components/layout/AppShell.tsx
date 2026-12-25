import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  CloudOff,
  ExternalLink,
  Kanban,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Search,
  Settings,
  Sparkles,
  Users,
} from 'lucide-react';
import { NavLink, useLocation } from 'react-router-dom';
import { useTeamOS } from '../../context/TeamOSContext';
import { DEPARTMENTS } from '../../types/team';
import { BrandLogo, BrandMarkSVG } from '../shared/BrandLogo';
import { CommandPalette } from '../shared/CommandPalette';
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
  { to: '/admin/architect', label: 'مهندس المهام AI', shortLabel: 'مهندس AI', icon: Sparkles },
  { to: '/admin/board', label: 'لوحة المهام والجدول', shortLabel: 'المهام', icon: Kanban },
  { to: '/admin/event-day', label: 'وضع يوم الإيفنت', shortLabel: 'الإيفنت', icon: CalendarCheck2 },
  { to: '/admin/team', label: 'الفريق والحسابات', shortLabel: 'الفريق', icon: Users },
  { to: '/admin/analytics', label: 'التحليلات والتقارير', shortLabel: 'التحليلات', icon: BarChart3 },
  { to: '/admin/settings', label: 'الإعدادات والتدقيق', shortLabel: 'الإعدادات', icon: Settings, adminOnly: true },
];

const EMPLOYEE_NAV: NavItem[] = [
  { to: '/workspace', label: 'مهامي اليومية', shortLabel: 'مهامي', icon: ClipboardCheck },
  { to: '/workspace/event-day', label: 'وضع يوم الإيفنت', shortLabel: 'الإيفنت', icon: CalendarCheck2 },
  { to: '/workspace/progress', label: 'تقييمي وبطاقتي QR', shortLabel: 'تقدمي', icon: Award },
  { to: '/workspace/sops', label: 'قوالب وإجراءات SOP', shortLabel: 'قوالب SOP', icon: BookOpen },
];

interface AppShellProps {
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({ children }) => {
  const { currentUser, db, storageMode, syncError, unreadNotificationsCount, logout } = useTeamOS();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const location = useLocation();

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (!currentUser) return null;

  const isAdmin = currentUser.role === 'admin';
  const isManager = isAdmin || currentUser.role === 'team_lead';

  const navItems = isManager
    ? MANAGER_NAV.filter((item) => !item.adminOnly || isAdmin)
    : EMPLOYEE_NAV;

  // Compact mobile bottom bar (4 or 5 primary tabs)
  const mobileNavItems = isManager
    ? [navItems[0], navItems[1], navItems[2], navItems[3], navItems[5]].filter(Boolean)
    : EMPLOYEE_NAV;

  const activeNav =
    navItems.find((item) =>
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
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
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
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Compact Top Bar (52px on mobile to honor <= 15% sticky cap) */}
        <header className="no-print sticky top-0 z-30 flex h-[52px] items-center justify-between gap-3 border-b border-[#23232F] bg-[#0B0B0F]/95 px-4 backdrop-blur-md lg:h-16 lg:px-8">
          <div className="flex min-w-0 items-center gap-2.5">
            <a
              href="https://islamsaeid.me"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="إسلام سعيد | TEAM OS"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] p-1 lg:hidden"
            >
              <BrandMarkSVG size={22} />
            </a>
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm font-bold text-[#F4F4F5] lg:text-lg">
                {activeNav.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Command Palette Trigger (Desktop pill bar / Mobile search icon) */}
            <button
              type="button"
              onClick={() => setCmdOpen(true)}
              aria-label="فتح لوحة الأوامر والبحث السريع (Cmd+K)"
              className="flex h-10 items-center gap-2 rounded-lg border border-[#23232F] bg-[#121218] px-2.5 text-xs text-zinc-400 transition-colors hover:border-[#FF4D94]/50 hover:text-[#F4F4F5] sm:px-3"
            >
              <Search className="h-4 w-4 text-[#FF4D94]" />
              <span className="hidden sm:inline">بحث سريع...</span>
              <kbd className="num-ltr hidden rounded border border-[#23232F] bg-[#0B0B0F] px-1.5 py-0.5 text-[10px] text-zinc-400 md:inline">
                ⌘K
              </kbd>
            </button>

            <PWAInstallButton compact />

            {isAdmin && (
              <NavLink
                to="/admin/settings"
                aria-label="الإعدادات"
                className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] text-zinc-300 hover:border-zinc-700 hover:text-white lg:hidden"
              >
                <Settings className="h-4 w-4" />
              </NavLink>
            )}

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

            <button
              type="button"
              onClick={logout}
              aria-label="تسجيل الخروج"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#23232F] bg-[#121218] text-zinc-400 hover:border-[#EF4444]/50 hover:text-[#FCA5A5] lg:hidden"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 pt-4 pb-24 sm:px-6 lg:px-8 lg:py-6">
          {/* Admin Warning Banner when Firebase keys are missing (localStorage fallback mode) */}
          {isAdmin && storageMode === 'local' && (
            <div
              role="status"
              aria-label="تنبيه وضع التخزين المحلي"
              className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F59E0B]/40 bg-[#1B150B] px-4 py-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <CloudOff className="mt-0.5 h-4 w-4 shrink-0 text-[#F59E0B]" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[#FCD34D] sm:text-sm">
                    النظام يعمل في الوضع المحلي فقط
                  </p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-amber-200/80 sm:text-xs">
                    الحسابات والمهام محفوظة مؤقتاً على هذا المتصفح فقط ولن تظهر للأعضاء على أجهزتهم حتى تتم إضافة مفاتيح Firebase (
                    <span className="num-ltr font-mono text-[#FCD34D]">VITE_FIREBASE_*</span>) في متغيرات البيئة أو GitHub Secrets.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Admin Sync Error Banner when Firebase is configured but unreachable / denied */}
          {isAdmin && storageMode === 'firestore' && syncError && (
            <div
              role="alert"
              className="no-print mb-4 flex items-start gap-2.5 rounded-xl border border-[#EF4444]/40 bg-[#1F0F13] px-4 py-3"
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

          {/* Pinned Urgent Announcement Bar */}
          {db.announcement.isActive && db.announcement.message.trim() && (
            <div
              role="region"
              aria-label="إعلان هام للفريق"
              className="no-print mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#FF4D94]/30 bg-[#1A121C] px-4 py-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <Megaphone className="mt-0.5 h-4 w-4 shrink-0 text-[#FF4D94]" />
                <p className="text-xs leading-relaxed font-medium text-[#F4F4F5] sm:text-sm">
                  {db.announcement.message}
                </p>
              </div>
              {db.announcement.linkUrl && (
                <a
                  href={db.announcement.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#0B0B0F] px-3 py-1.5 text-xs font-semibold text-[#FF4D94] transition-colors hover:bg-[#E11D84]/15 whitespace-nowrap shrink-0"
                >
                  <span>{db.announcement.linkLabel || 'فتح الرابط'}</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {children}
        </main>

        {/* Mobile Bottom Tab Bar (56px height) */}
        <nav
          aria-label="التنقل السريع للموبايل"
          className="no-print fixed right-0 bottom-0 left-0 z-40 border-t border-[#23232F] bg-[#121218]/95 backdrop-blur-md lg:hidden"
        >
          <div
            className={`grid h-14 items-center pb-safe ${
              mobileNavItems.length === 4 ? 'grid-cols-4' : 'grid-cols-5'
            }`}
          >
            {mobileNavItems.map((item) => {
              const Icon = item.icon;
              const isExact = item.to === '/admin' || item.to === '/workspace';
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={isExact}
                  className={({ isActive }) =>
                    `flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                      isActive ? 'text-[#FF4D94]' : 'text-zinc-400 hover:text-zinc-200'
                    }`
                  }
                >
                  <Icon className="h-5 w-5" />
                  <span className="truncate">{item.shortLabel}</span>
                </NavLink>
              );
            })}
          </div>
        </nav>
      </div>

      <CommandPalette open={cmdOpen} onClose={() => setCmdOpen(false)} />
      <NotificationsDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
      <OfflineIndicator />
    </div>
  );
};
