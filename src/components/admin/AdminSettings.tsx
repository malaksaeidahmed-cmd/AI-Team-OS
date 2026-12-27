import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileClock,
  KeyRound,
  LogOut,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import {
  clearGeminiApiKey,
  getGeminiApiKeySource,
  getStoredGeminiApiKey,
  saveGeminiApiKey,
} from '../../services/aiService';
import { storageService } from '../../services/storageService';
import {
  DEPARTMENT_LIST,
  DEPARTMENTS,
  type AuditActionType,
  type DepartmentId,
} from '../../types/team';
import { PWAInstallButton } from '../shared/PWAInstallButton';

const AUDIT_ACTION_LABELS: Record<AuditActionType, { labelAr: string; colorClass: string }> = {
  login: { labelAr: 'تسجيل دخول', colorClass: 'text-zinc-300' },
  account_created: { labelAr: 'إنشاء حساب', colorClass: 'text-[#3B82F6]' },
  account_deleted: { labelAr: 'حذف عضو', colorClass: 'text-[#EF4444]' },
  onboarding_completed: { labelAr: 'تفعيل حساب', colorClass: 'text-[#22C55E]' },
  task_created: { labelAr: 'إنشاء مهمة', colorClass: 'text-[#FF4D94]' },
  task_dispatched: { labelAr: 'توزيع AI', colorClass: 'text-[#FF4D94]' },
  task_submitted: { labelAr: 'تسليم مهمة', colorClass: 'text-[#3B82F6]' },
  task_approved: { labelAr: 'اعتماد مهمة', colorClass: 'text-[#22C55E]' },
  task_revision: { labelAr: 'طلب تعديل', colorClass: 'text-[#F59E0B]' },
  deadline_changed: { labelAr: 'تعديل موعد', colorClass: 'text-[#F59E0B]' },
  task_blocked: { labelAr: 'تبليغ عائق', colorClass: 'text-[#EF4444]' },
  escalated: { labelAr: 'تصعيد للمدير', colorClass: 'text-[#EF4444]' },
  broadcast_sent: { labelAr: 'تنبيه فوري للفريق', colorClass: 'text-[#FF4D94]' },
  settings_updated: { labelAr: 'تحديث نظام', colorClass: 'text-zinc-300' },
  task_reassigned: { labelAr: 'إعادة إسناد مهمة', colorClass: 'text-[#3B82F6]' },
  project_updated: { labelAr: 'تحديث مشروع', colorClass: 'text-[#FF4D94]' },
  project_deleted: { labelAr: 'حذف مشروع', colorClass: 'text-[#EF4444]' },
  event_created: { labelAr: 'إنشاء إيفنت', colorClass: 'text-[#FF4D94]' },
  event_deleted: { labelAr: 'حذف إيفنت', colorClass: 'text-[#EF4444]' },
  ticket_issued: { labelAr: 'إصدار تذكرة', colorClass: 'text-[#3B82F6]' },
  ticket_checked_in: { labelAr: 'تأكيد حضور تذكرة', colorClass: 'text-[#22C55E]' },
  incident_logged: { labelAr: 'بلاغ طارئ ميداني', colorClass: 'text-[#EF4444]' },
  attendance_checkin: { labelAr: 'تسجيل حضور فريق', colorClass: 'text-[#22C55E]' },
  sop_updated: { labelAr: 'تحديث مركز المعرفة', colorClass: 'text-[#3B82F6]' },
  meeting_created: { labelAr: 'إنشاء اجتماع', colorClass: 'text-[#22C55E]' },
  meeting_ended: { labelAr: 'إنهاء اجتماع', colorClass: 'text-zinc-300' },
  production_reset: { labelAr: 'تصفير الإنتاج النظيف', colorClass: 'text-[#F59E0B]' },
};

const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var payload = JSON.parse(e.postData.contents);
  sheet.appendRow([
    new Date(),
    payload.eventType || 'sync',
    payload.batchName || '',
    JSON.stringify(payload.data || payload)
  ]);
  return ContentService.createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}`;

export const AdminSettings: React.FC = () => {
  const {
    db,
    currentUser,
    storageMode,
    updateAnnouncement,
    unpinAnnouncement,
    updateAdminCredentials,
    saveSOPTemplate,
    deleteSOPTemplate,
    updateSettings,
    importBackup,
    cleanProductionReset,
    logout,
  } = useTeamOS();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<'general' | 'audit' | 'sop'>('general');

  // Announcement state
  const [annMessage, setAnnMessage] = useState(db.announcement.message);
  const [annLinkUrl, setAnnLinkUrl] = useState(db.announcement.linkUrl);
  const [annLinkLabel, setAnnLinkLabel] = useState(db.announcement.linkLabel);
  const [annActive, setAnnActive] = useState(db.announcement.isActive);

  // Admin Account Security state
  const [adminFullName, setAdminFullName] = useState(currentUser?.fullName || '');
  const [adminUsername, setAdminUsername] = useState(currentUser?.username || 'admin');
  const [adminNewPass, setAdminNewPass] = useState('');
  const [adminConfirmPass, setAdminConfirmPass] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [credsUpdated, setCredsUpdated] = useState(false);

  // Webhook & Batch Name state
  const [batchName, setBatchName] = useState(db.settings.diplomaBatchName);
  const [webhookUrl, setWebhookUrl] = useState(db.settings.webhookUrl);
  const [syncing, setSyncing] = useState(false);
  const [showScriptSnippet, setShowScriptSnippet] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Audit Log filter state
  const [auditSearch, setAuditSearch] = useState('');
  const [auditActionFilter, setAuditActionFilter] = useState<AuditActionType | 'all'>('all');

  // SOP Builder state
  const [sopTitle, setSopTitle] = useState('');
  const [sopDept, setSopDept] = useState<DepartmentId | 'all'>('all');
  const [sopItemsText, setSopItemsText] = useState('');

  // Gemini API Key (client-side localStorage override for GitHub Pages)
  const [geminiApiKey, setGeminiApiKey] = useState(() => getStoredGeminiApiKey());
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeySource, setApiKeySource] = useState<'localStorage' | 'env' | 'none'>(() =>
    getGeminiApiKeySource()
  );

  // Clean Production Reset Modal state
  const [confirmResetModal, setConfirmResetModal] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = (type: 'ok' | 'err', text: string) => setToast({ type, text });

  const handleSaveGeminiKey = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = geminiApiKey.trim();
    if (!trimmed) {
      clearGeminiApiKey();
      setApiKeySource(getGeminiApiKeySource());
      notify('ok', 'تم مسح مفتاح المتصفح. سيعتمد التطبيق على VITE_GEMINI_API_KEY إن وجد.');
      return;
    }
    saveGeminiApiKey(trimmed);
    setGeminiApiKey(trimmed);
    setApiKeySource(getGeminiApiKeySource());
    notify(
      'ok',
      'تم حفظ مفتاح Gemini API بنجاح في المتصفح وتفعيل جميع أدوات الذكاء الاصطناعي.'
    );
  };

  const handleClearGeminiKey = () => {
    clearGeminiApiKey();
    setGeminiApiKey('');
    setApiKeySource(getGeminiApiKeySource());
    notify('ok', 'تم حذف مفتاح Gemini API المحفوظ في هذا المتصفح.');
  };

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return (db.auditLogs || []).filter((log) => {
      if (auditActionFilter !== 'all' && log.actionType !== auditActionFilter) return false;
      if (q) {
        const hay = `${log.actorName} ${log.targetLabel} ${log.details}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [db.auditLogs, auditSearch, auditActionFilter]);

  const handleSaveAnnouncement = (e: React.FormEvent) => {
    e.preventDefault();
    updateAnnouncement({
      message: annMessage,
      linkUrl: annLinkUrl,
      linkLabel: annLinkLabel,
      isActive: annActive,
    });
    notify('ok', 'تم تحديث شريط الإعلانات المثبت لجميع أعضاء الفريق.');
  };

  const handleSaveAdminCreds = (e: React.FormEvent) => {
    e.preventDefault();
    const res = updateAdminCredentials(
      adminUsername,
      adminNewPass,
      adminFullName,
      adminConfirmPass
    );
    if (!res.ok) {
      notify('err', res.error || 'تعذر تحديث بيانات المدير.');
      return;
    }
    setAdminNewPass('');
    setAdminConfirmPass('');
    setCredsUpdated(true);
    notify(
      'ok',
      storageMode === 'firestore'
        ? 'تم حفظ بيانات حساب المدير ومزامنتها فوراً مع Firebase Firestore.'
        : 'تم حفظ بيانات حساب المدير بنجاح.'
    );
  };

  const handleConfirmProductionReset = async () => {
    setResetting(true);
    const res = await cleanProductionReset();
    setResetting(false);
    setConfirmResetModal(false);
    setAnnMessage('');
    setAnnLinkUrl('');
    setAnnLinkLabel('');
    setAnnActive(false);
    if (res.ok) {
      notify(
        'ok',
        'تم تصفير بيانات الإنتاج النظيف بنجاح (0 مهام، 0 مشاريع، 0 إشعارات، 0 بيانات تجريبية) مع الحفاظ على حساب المدير.'
      );
    } else {
      notify('err', res.error || 'حدث خطأ أثناء تصفير البيانات السحابية.');
    }
  };

  const handleSaveWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      diplomaBatchName: batchName.trim() || db.settings.diplomaBatchName,
      webhookUrl: webhookUrl.trim(),
    });
    notify(
      'ok',
      webhookUrl.trim()
        ? 'تم حفظ رابط Google Apps Script — سيتم إرسال المهام والتسليمات والتقارير تلقائياً.'
        : 'تم حفظ إعدادات الدبلومة بنجاح.'
    );
  };

  const handleSyncWebhookNow = async () => {
    setSyncing(true);
    const result = await storageService.syncToWebhook(webhookUrl, {
      batchName,
      tasks: db.tasks,
      checkIns: db.checkIns,
    });
    setSyncing(false);
    if (result.ok) {
      updateSettings({
        webhookUrl: webhookUrl.trim(),
        lastWebhookSyncAt: new Date().toISOString(),
        lastWebhookEvent: 'مزامنة شاملة يدوية',
      });
      notify('ok', result.message);
    } else {
      notify('err', result.message);
    }
  };

  const handleCopySnippet = () => {
    navigator.clipboard?.writeText(APPS_SCRIPT_SNIPPET);
    setCopiedSnippet(true);
    setTimeout(() => setCopiedSnippet(false), 2000);
  };

  const handleExportJson = () => {
    const json = storageService.exportDatabaseJson(db);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `team-os-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ok', 'تم تحميل نسخة احتياطية كاملة بصيغة JSON.');
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      const res = importBackup(content);
      if (res.ok) {
        notify('ok', 'تم استيراد قاعدة البيانات بنجاح وتحديث جميع السجلات.');
      } else {
        notify('err', res.error || 'ملف النسخة الاحتياطية غير صالح.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleAddSOP = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = sopItemsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (!sopTitle.trim() || lines.length === 0) {
      notify('err', 'أدخل عنوان القالب وخطوة واحدة على الأقل.');
      return;
    }
    saveSOPTemplate({
      title: sopTitle,
      department: sopDept,
      items: lines,
    });
    setSopTitle('');
    setSopItemsText('');
    notify('ok', 'تمت إضافة قالب SOP الجديد إلى مكتبة الفريق.');
  };

  return (
    <div className="space-y-6">
      {/* Header + PWA Install */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            الإعدادات، سجل التدقيق، وقوالب التشغيل
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            التحكم الكامل في بيانات المدير، المزامنة التلقائية مع Google Sheets، سجل التدقيق غير القابل للتعديل، وقوالب SOP.
          </p>
        </div>
        <PWAInstallButton showGuideFallback className="w-full sm:w-auto" />
      </div>

      {/* Section Tabs (Clean horizontal swipeable row on mobile) */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-[#23232F] pb-3 sm:flex-wrap sm:overflow-visible">
        <button
          type="button"
          onClick={() => setActiveTab('general')}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap sm:min-h-[38px] sm:px-4 ${
            activeTab === 'general'
              ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
              : 'bg-[#121218] text-zinc-400 hover:text-white'
          }`}
        >
          <Settings className="h-3.5 w-3.5" />
          <span>الإعدادات والنسخ</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('audit')}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap sm:min-h-[38px] sm:px-4 ${
            activeTab === 'audit'
              ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
              : 'bg-[#121218] text-zinc-400 hover:text-white'
          }`}
        >
          <FileClock className="h-3.5 w-3.5" />
          <span>سجل التدقيق</span>
          <span className="num-ltr text-[11px] opacity-80">({db.auditLogs?.length || 0})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('sop')}
          className={`inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg px-3.5 text-xs font-bold transition-colors whitespace-nowrap sm:min-h-[38px] sm:px-4 ${
            activeTab === 'sop'
              ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white'
              : 'bg-[#121218] text-zinc-400 hover:text-white'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5" />
          <span>قوالب SOP</span>
          <span className="num-ltr text-[11px] opacity-80">({db.sopTemplates.length})</span>
        </button>
      </div>

      {toast && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs ${
            toast.type === 'ok'
              ? 'border-[#22C55E]/40 bg-[#22C55E]/10 text-[#86EFAC]'
              : 'border-[#EF4444]/40 bg-[#EF4444]/10 text-[#FCA5A5]'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {toast.text}
          </span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-zinc-400 hover:text-white"
          >
            إغلاق
          </button>
        </div>
      )}

      {/* TAB 1: General Settings & Webhook */}
      {activeTab === 'general' && (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* 0. Gemini AI API Key Panel (Client-side Direct API for GitHub Pages) */}
          <section
            id="gemini-api-key"
            className="rounded-xl border border-[#2B2B3A] bg-[#121218] p-5 lg:col-span-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[#FF4D94]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  مفتاح Gemini API للذكاء الاصطناعي
                </h3>
              </div>
              <span
                className={`text-xs font-bold ${
                  apiKeySource === 'none' ? 'text-[#F59E0B]' : 'text-[#22C55E]'
                }`}
              >
                {apiKeySource === 'localStorage'
                  ? '● مُفعّل (مفتاح محفوظ في المتصفح)'
                  : apiKeySource === 'env'
                  ? '● مُفعّل (من إعدادات النشر VITE_GEMINI_API_KEY)'
                  : '● غير مُعد — أدخل المفتاح لتشغيل أدوات AI'}
              </span>
            </div>

            <form onSubmit={handleSaveGeminiKey} className="mt-4 space-y-3.5 text-xs">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
                <div className="flex-1">
                  <label htmlFor="gemini-api-key-input" className="block text-zinc-300">
                    مفتاح Gemini API (يُحفظ محلياً في المتصفح ويُستخدم مباشرة لكل ميزات الذكاء الاصطناعي)
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      id="gemini-api-key-input"
                      type={showApiKey ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="off"
                      spellCheck={false}
                      value={geminiApiKey}
                      onChange={(e) => setGeminiApiKey(e.target.value)}
                      placeholder="AIzaSy..."
                      className="num-ltr min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2 pr-3 pl-10 text-xs text-[#F4F4F5] placeholder:text-zinc-600 focus:border-[#FF4D94] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey((prev) => !prev)}
                      aria-label={showApiKey ? 'إخفاء المفتاح' : 'إظهار المفتاح'}
                      className="absolute left-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-zinc-400 hover:text-white"
                    >
                      {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:w-auto"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>حفظ المفتاح</span>
                  </button>
                  {apiKeySource === 'localStorage' && (
                    <button
                      type="button"
                      onClick={handleClearGeminiKey}
                      className="min-h-[42px] w-full rounded-lg border border-[#EF4444]/40 bg-[#180C0D] px-3.5 font-semibold text-[#FCA5A5] hover:bg-[#EF4444]/20 whitespace-nowrap sm:w-auto"
                    >
                      مسح المفتاح
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 py-2.5 text-[11px] leading-relaxed text-zinc-400">
                <span>
                  يقرأ التطبيق المفتاح من هذا الحقل أولاً ثم من متغير البيئة{' '}
                  <code className="num-ltr text-zinc-300">VITE_GEMINI_API_KEY</code>. يُنصح بتقييد المفتاح لنطاق موقعك فقط (HTTP Referrer) داخل Google Cloud Console لحمايته.
                </span>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#FF4D94] hover:underline whitespace-nowrap"
                >
                  <span>إنشاء مفتاح مجاني من Google AI Studio</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </form>
          </section>

          {/* 1. Pinned Announcements Bar */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
            <div className="flex items-center gap-2 border-b border-[#23232F] pb-3.5">
              <Megaphone className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                شريط الإعلانات المثبت للفريق
              </h3>
            </div>
            <form onSubmit={handleSaveAnnouncement} className="mt-4 space-y-3.5 text-xs">
              <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 py-2.5">
                <span className="font-medium text-zinc-200">
                  إظهار الشريط أعلى لوحة جميع الأعضاء
                </span>
                <input
                  type="checkbox"
                  checked={annActive}
                  onChange={(e) => setAnnActive(e.target.checked)}
                  className="h-4 w-4 accent-[#FF4D94]"
                />
              </label>

              <div>
                <label htmlFor="ann-msg" className="block text-zinc-400">
                  نص الإعلان العاجل أو موعد الاجتماع
                </label>
                <textarea
                  id="ann-msg"
                  rows={2}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="ann-url" className="block text-zinc-400">
                    رابط الاجتماع / الملف (اختياري)
                  </label>
                  <input
                    id="ann-url"
                    type="text"
                    dir="ltr"
                    value={annLinkUrl}
                    onChange={(e) => setAnnLinkUrl(e.target.value)}
                    placeholder="/meet أو https://..."
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
                <div>
                  <label htmlFor="ann-label" className="block text-zinc-400">
                    نص الزر
                  </label>
                  <input
                    id="ann-label"
                    type="text"
                    value={annLinkLabel}
                    onChange={(e) => setAnnLinkLabel(e.target.value)}
                    placeholder="دخول الاجتماع"
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] sm:w-auto"
                >
                  تحديث الإعلان المثبت
                </button>
                {db.announcement.isActive && (
                  <button
                    type="button"
                    onClick={() => {
                      unpinAnnouncement();
                      setAnnMessage('');
                      setAnnLinkUrl('');
                      setAnnLinkLabel('');
                      setAnnActive(false);
                      notify('ok', 'تم إلغاء تثبيت الإعلان وإخفاء الشريط العلوي.');
                    }}
                    className="min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 font-semibold text-zinc-300 hover:border-[#EF4444]/50 hover:text-[#FCA5A5] sm:w-auto"
                  >
                    إلغاء تثبيت الإعلان
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* 2. Admin Account Security */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
            <div className="flex items-center justify-between gap-2 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-[#FF4D94]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  إعدادات حساب المدير (Account Security)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAdminPass((p) => !p)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 hover:text-white"
              >
                {showAdminPass ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                <span>{showAdminPass ? 'إخفاء' : 'إظهار'}</span>
              </button>
            </div>
            <form onSubmit={handleSaveAdminCreds} className="mt-4 space-y-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adm-name" className="block text-zinc-400">
                    الاسم الظاهر في اللوحة
                  </label>
                  <input
                    id="adm-name"
                    type="text"
                    value={adminFullName}
                    onChange={(e) => setAdminFullName(e.target.value)}
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="adm-user" className="block text-zinc-400">
                    اسم مستخدم المدير (Username)
                  </label>
                  <input
                    id="adm-user"
                    type="text"
                    dir="ltr"
                    value={adminUsername}
                    onChange={(e) => setAdminUsername(e.target.value)}
                    className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="adm-pass" className="block text-zinc-400">
                    كلمة المرور الجديدة (اختياري)
                  </label>
                  <input
                    id="adm-pass"
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminNewPass}
                    onChange={(e) => setAdminNewPass(e.target.value)}
                    placeholder="6 أحرف على الأقل"
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="adm-pass-confirm" className="block text-zinc-400">
                    تأكيد كلمة المرور الجديدة
                  </label>
                  <input
                    id="adm-pass-confirm"
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminConfirmPass}
                    onChange={(e) => setAdminConfirmPass(e.target.value)}
                    placeholder="أعد كتابة كلمة المرور"
                    className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="min-h-[42px] w-full rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00] sm:w-auto"
                >
                  حفظ إعدادات الأمان
                </button>
                {credsUpdated && (
                  <button
                    type="button"
                    onClick={logout}
                    className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 font-semibold text-zinc-200 hover:border-[#FF4D94] sm:w-auto"
                  >
                    <LogOut className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>تسجيل الخروج لإعادة الدخول</span>
                  </button>
                )}
              </div>
            </form>
          </section>

          {/* 3. Auto Google Sheets Webhook + Backup/Restore */}
          <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#FF4D94]" />
                <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                  المزامنة التلقائية (Google Sheets Webhook) والنسخ الاحتياطي
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowScriptSnippet((p) => !p)}
                className="text-xs font-semibold text-[#FF4D94] hover:underline"
              >
                {showScriptSnippet ? 'إخفاء كود Apps Script' : 'عرض كود Apps Script الجاهز'}
              </button>
            </div>

            {showScriptSnippet && (
              <div className="mt-4 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-300">
                    انسخ الكود التالي داخل Google Sheets → Extensions → Apps Script وانشره كـ Web App:
                  </span>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    className="inline-flex items-center gap-1 rounded-md border border-[#23232F] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:border-[#FF4D94]"
                  >
                    {copiedSnippet ? <Check className="h-3 w-3 text-[#22C55E]" /> : <Copy className="h-3 w-3" />}
                    <span>{copiedSnippet ? 'تم النسخ' : 'نسخ الكود'}</span>
                  </button>
                </div>
                <pre
                  dir="ltr"
                  className="overflow-x-auto rounded-lg bg-[#121218] p-3 font-mono text-[11px] leading-relaxed text-zinc-300"
                >
                  {APPS_SCRIPT_SNIPPET}
                </pre>
              </div>
            )}

            <form onSubmit={handleSaveWebhook} className="mt-4 grid gap-4 text-xs md:grid-cols-2">
              <div>
                <label htmlFor="batch-name" className="block text-zinc-400">
                  اسم الدبلومة / الدفعة الحالية
                </label>
                <input
                  id="batch-name"
                  type="text"
                  value={batchName}
                  onChange={(e) => setBatchName(e.target.value)}
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
              </div>

              <div>
                <label htmlFor="webhook-url" className="block text-zinc-400">
                  رابط Google Apps Script Webhook (يرسل المهام والتسليمات والتقارير تلقائياً)
                </label>
                <input
                  id="webhook-url"
                  type="url"
                  dir="ltr"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
                />
                {db.settings.lastWebhookSyncAt && (
                  <p className="mt-1 text-[11px] text-[#22C55E]">
                    آخر إرسال ناجح ({db.settings.lastWebhookEvent || 'مزامنة'}):{' '}
                    <span className="num-ltr">
                      {new Date(db.settings.lastWebhookSyncAt).toLocaleString('en-GB')}
                    </span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center md:col-span-2">
                <button
                  type="submit"
                  className="min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#181822] px-4 font-semibold text-[#F4F4F5] hover:border-zinc-600 sm:min-h-[40px] sm:w-auto"
                >
                  حفظ الإعدادات
                </button>
                <button
                  type="button"
                  disabled={syncing || !webhookUrl.trim()}
                  onClick={handleSyncWebhookNow}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 font-bold text-white disabled:opacity-50 sm:min-h-[40px] sm:w-auto"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{syncing ? 'جاري المزامنة...' : 'اختبار ومزامنة الآن'}</span>
                </button>
              </div>
            </form>

            <div className="mt-5 space-y-3 border-t border-[#23232F] pt-4">
              <p className="text-xs font-semibold text-zinc-300">إدارة قاعدة البيانات المحلية (JSON)</p>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]"
                >
                  <Download className="h-3.5 w-3.5 text-[#FF4D94]" />
                  <span>تصدير النسخة الاحتياطية (JSON)</span>
                </button>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/json"
                  onChange={handleImportFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>استيراد JSON</span>
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmResetModal(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#1B1014] px-3.5 text-xs font-bold text-[#FCA5A5] hover:bg-[#EF4444]/20"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>تصفير بيانات الإنتاج النظيف (Clean Production Reset)</span>
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Immutable Audit Log */}
      {activeTab === 'audit' && (
        <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#23232F] pb-4">
            <div>
              <h3 className="flex items-center gap-2 font-display text-base font-bold text-[#F4F4F5]">
                <FileClock className="h-4 w-4 text-[#FF4D94]" />
                <span>سجل التدقيق المؤسسي غير القابل للتعديل (Immutable Audit Log)</span>
              </h3>
              <p className="mt-0.5 text-xs text-zinc-400">
                يوثّق تلقائياً كل عملية دخول، إنشاء حساب، توزيع مهام، اعتماد، طلب تعديل، تغيير موعد نهائي، أو تصعيد.
              </p>
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <div className="relative w-full sm:w-48">
                <Search className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="بحث باسم العضو أو الحدث..."
                  aria-label="بحث في سجل التدقيق"
                  className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-1.5 pr-8 pl-2.5 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none sm:min-h-[36px]"
                />
              </div>
              <select
                aria-label="تصفية حسب نوع الإجراء"
                value={auditActionFilter}
                onChange={(e) => setAuditActionFilter(e.target.value as AuditActionType | 'all')}
                className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-xs text-[#F4F4F5] sm:min-h-[36px] sm:w-auto"
              >
                <option value="all">جميع الإجراءات</option>
                {(Object.keys(AUDIT_ACTION_LABELS) as AuditActionType[]).map((key) => (
                  <option key={key} value={key}>
                    {AUDIT_ACTION_LABELS[key].labelAr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[740px] text-right text-xs">
              <thead>
                <tr className="border-b border-[#23232F] text-zinc-400">
                  <th className="px-3 py-2.5 font-semibold">التوقيت</th>
                  <th className="px-3 py-2.5 font-semibold">المنفّذ (Actor)</th>
                  <th className="px-3 py-2.5 font-semibold">نوع الإجراء</th>
                  <th className="px-3 py-2.5 font-semibold">العنصر المستهدف</th>
                  <th className="px-3 py-2.5 font-semibold">التفاصيل</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#23232F]">
                {filteredAuditLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-zinc-500">
                      لا توجد سجلات مطابقة لمعايير البحث.
                    </td>
                  </tr>
                ) : (
                  filteredAuditLogs.map((entry) => {
                    const meta = AUDIT_ACTION_LABELS[entry.actionType] || {
                      labelAr: entry.actionType,
                      colorClass: 'text-zinc-300',
                    };
                    return (
                      <tr key={entry.id} className="hover:bg-[#181822]">
                        <td className="num-ltr px-3 py-3 whitespace-nowrap text-[11px] text-zinc-500">
                          {new Date(entry.timestamp).toLocaleString('en-GB', {
                            day: '2-digit',
                            month: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </td>
                        <td className="px-3 py-3 font-semibold text-[#F4F4F5]">
                          {entry.actorName}
                          <span className="mr-1.5 text-[10px] font-normal text-zinc-500">
                            ({entry.actorRole === 'admin' ? 'مدير' : entry.actorRole === 'team_lead' ? 'قائد فريق' : 'عضو'})
                          </span>
                        </td>
                        <td className={`px-3 py-3 font-bold whitespace-nowrap ${meta.colorClass}`}>
                          {meta.labelAr}
                        </td>
                        <td className="max-w-[200px] truncate px-3 py-3 text-zinc-200">
                          {entry.targetLabel}
                        </td>
                        <td className="px-3 py-3 leading-relaxed text-zinc-400">
                          {entry.details}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: Built-in SOP & Checklist Templates Manager */}
      {activeTab === 'sop' && (
        <section className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex items-center gap-2 border-b border-[#23232F] pb-3.5">
            <BookOpen className="h-4 w-4 text-[#FF4D94]" />
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              قوالب إجراءات التشغيل وقوائم التحقق (SOP)
            </h3>
          </div>

          <form onSubmit={handleAddSOP} className="mt-4 space-y-3 text-xs">
            <div className="grid gap-3 sm:grid-cols-2">
              <input
                type="text"
                value={sopTitle}
                onChange={(e) => setSopTitle(e.target.value)}
                placeholder="عنوان القالب (مثال: تجهيز بث لايف)"
                className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
              />
              <select
                value={sopDept}
                onChange={(e) => setSopDept(e.target.value as DepartmentId | 'all')}
                className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5]"
              >
                <option value="all">لجميع الأقسام</option>
                {DEPARTMENT_LIST.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nameAr}
                  </option>
                ))}
              </select>
            </div>
            <textarea
              rows={3}
              value={sopItemsText}
              onChange={(e) => setSopItemsText(e.target.value)}
              placeholder="اكتب كل خطوة في سطر منفصل..."
              className="w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3 text-xs text-[#F4F4F5]"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 font-bold text-white sm:min-h-[38px] sm:w-auto"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة قالب SOP</span>
            </button>
          </form>

          <div className="mt-4 divide-y divide-[#23232F] border-t border-[#23232F]">
            {db.sopTemplates.length === 0 ? (
              <div className="py-10 text-center text-xs text-zinc-500">
                لا توجد قوالب SOP مضافة بعد. أضف أول دليل تشغيل من النموذج أعلاه.
              </div>
            ) : (
              db.sopTemplates.map((sop) => (
                <div key={sop.id} className="flex items-start justify-between gap-3 py-3">
                  <div>
                    <p className="text-xs font-semibold text-[#F4F4F5]">{sop.title}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-500">
                      {sop.department === 'all' ? 'عام' : DEPARTMENTS[sop.department].shortAr} ·{' '}
                      <span className="num-ltr">{sop.items.length}</span> خطوات
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteSOPTemplate(sop.id)}
                    aria-label={`حذف قالب ${sop.title}`}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 hover:bg-[#180C0D] hover:text-[#EF4444]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Clean Production Reset Confirmation Modal */}
      {confirmResetModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تأكيد تصفير بيانات الإنتاج النظيف"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#EF4444]/40 bg-[#121218] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#23232F] pb-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EF4444]/15 text-[#FCA5A5]">
                  <AlertTriangle className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-base font-bold text-[#F4F4F5]">
                    تصفير بيانات الإنتاج النظيف
                  </h3>
                  <p className="text-[11px] text-zinc-400">Clean Production Reset</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmResetModal(false)}
                aria-label="إغلاق"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-[#181822] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5 text-xs leading-relaxed text-zinc-300">
              <p>
                سيقوم هذا الإجراء بمسح جميع البيانات التجريبية والقديمة نهائياً من{' '}
                <strong className="text-white">
                  {storageMode === 'firestore' ? 'Firebase Firestore والمتصفح' : 'التخزين المحلي'}
                </strong>{' '}
                والبدء ببيئة عمل نظيفة 100%:
              </p>
              <ul className="space-y-1 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3 text-[11px] text-zinc-400">
                <li>• تصفير جميع المهام والمشاريع والاجتماعات والإيفنتات والتذاكر</li>
                <li>• حذف جميع الحسابات التجريبية وغير الإدارية</li>
                <li>• تصفير الإشعارات، التصعيدات، الشريط المثبت، وسجل التدقيق</li>
                <li className="font-semibold text-[#86EFAC]">
                  • الإبقاء على حساب المدير العام الحالي (@{currentUser?.username}) وجلستك النشطة
                </li>
              </ul>
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={resetting}
                onClick={() => setConfirmResetModal(false)}
                className="min-h-[40px] rounded-lg border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={handleConfirmProductionReset}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#EF4444] px-4 text-xs font-bold text-white hover:bg-[#DC2626] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${resetting ? 'animate-spin' : ''}`} />
                <span>{resetting ? 'جاري التصفير...' : 'تأكيد التصفير النظيف الآن'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
