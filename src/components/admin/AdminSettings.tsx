import React, { useRef, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Download,
  Megaphone,
  Plus,
  RefreshCw,
  Send,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { storageService } from '../../services/storageService';
import { DEPARTMENT_LIST, DEPARTMENTS, type DepartmentId } from '../../types/team';
import { PWAInstallButton } from '../shared/PWAInstallButton';

export const AdminSettings: React.FC = () => {
  const {
    db,
    currentUser,
    updateAnnouncement,
    updateAdminCredentials,
    saveSOPTemplate,
    deleteSOPTemplate,
    updateSettings,
    importBackup,
    resetDatabase,
  } = useTeamOS();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Announcement state
  const [annMessage, setAnnMessage] = useState(db.announcement.message);
  const [annLinkUrl, setAnnLinkUrl] = useState(db.announcement.linkUrl);
  const [annLinkLabel, setAnnLinkLabel] = useState(db.announcement.linkLabel);
  const [annActive, setAnnActive] = useState(db.announcement.isActive);

  // Admin Credentials state
  const [adminFullName, setAdminFullName] = useState(currentUser?.fullName || '');
  const [adminUsername, setAdminUsername] = useState(currentUser?.username || 'admin');
  const [adminNewPass, setAdminNewPass] = useState('');

  // Webhook & Batch Name state
  const [batchName, setBatchName] = useState(db.settings.diplomaBatchName);
  const [webhookUrl, setWebhookUrl] = useState(db.settings.webhookUrl);
  const [syncing, setSyncing] = useState(false);

  // SOP Builder state
  const [sopTitle, setSopTitle] = useState('');
  const [sopDept, setSopDept] = useState<DepartmentId | 'all'>('all');
  const [sopItemsText, setSopItemsText] = useState('');

  // Reset confirmation
  const [confirmReset, setConfirmReset] = useState(false);
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const notify = (type: 'ok' | 'err', text: string) => setToast({ type, text });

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
    const res = updateAdminCredentials(adminUsername, adminNewPass, adminFullName);
    if (!res.ok) {
      notify('err', res.error || 'تعذر تحديث بيانات المدير.');
      return;
    }
    setAdminNewPass('');
    notify('ok', 'تم حفظ بيانات حساب المدير بنجاح.');
  };

  const handleSaveWebhook = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings({
      diplomaBatchName: batchName.trim() || db.settings.diplomaBatchName,
      webhookUrl: webhookUrl.trim(),
    });
    notify('ok', 'تم حفظ إعدادات الدبلومة ورابط Google Apps Script.');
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
      });
      notify('ok', result.message);
    } else {
      notify('err', result.message);
    }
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            الإعدادات، الإعلانات، وقوالب SOP
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            إدارة بيانات المدير، شريط الإعلانات المثبت، النسخ الاحتياطي، المزامنة مع Google Sheets، وقوالب التشغيل القياسية.
          </p>
        </div>
        <PWAInstallButton />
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

      <div className="grid gap-6 lg:grid-cols-2">
        {/* 1. Pinned Announcements Bar */}
        <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-5">
          <div className="flex items-center gap-2 border-b border-[#1F1F23] pb-3.5">
            <Megaphone className="h-4 w-4 text-[#CCFF00]" />
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              شريط الإعلانات المثبت للفريق
            </h3>
          </div>
          <form onSubmit={handleSaveAnnouncement} className="mt-4 space-y-3.5 text-xs">
            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 py-2.5">
              <span className="font-medium text-zinc-200">إظهار الشريط أعلى لوحة جميع الأعضاء</span>
              <input
                type="checkbox"
                checked={annActive}
                onChange={(e) => setAnnActive(e.target.checked)}
                className="h-4 w-4 accent-[#CCFF00]"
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
                className="mt-1.5 w-full rounded-lg border border-[#1F1F23] bg-[#050505] p-3 text-xs text-[#F4F4F5] focus:border-[#CCFF00] focus:outline-none"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="ann-url" className="block text-zinc-400">
                  رابط الاجتماع / الملف (اختياري)
                </label>
                <input
                  id="ann-url"
                  type="url"
                  dir="ltr"
                  value={annLinkUrl}
                  onChange={(e) => setAnnLinkUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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
                  className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[42px] rounded-lg bg-[#CCFF00] px-5 font-bold text-[#050505] hover:bg-[#d6ff33]"
            >
              تحديث الإعلان المثبت
            </button>
          </form>
        </section>

        {/* 2. Admin Credentials */}
        <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-5">
          <div className="flex items-center gap-2 border-b border-[#1F1F23] pb-3.5">
            <Shield className="h-4 w-4 text-[#CCFF00]" />
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              بيانات حساب قائد الفريق (Admin)
            </h3>
          </div>
          <form onSubmit={handleSaveAdminCreds} className="mt-4 space-y-3.5 text-xs">
            <div>
              <label htmlFor="adm-name" className="block text-zinc-400">
                الاسم الظاهر في اللوحة
              </label>
              <input
                id="adm-name"
                type="text"
                value={adminFullName}
                onChange={(e) => setAdminFullName(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="adm-user" className="block text-zinc-400">
                  اسم مستخدم المدير
                </label>
                <input
                  id="adm-user"
                  type="text"
                  dir="ltr"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
                />
              </div>
              <div>
                <label htmlFor="adm-pass" className="block text-zinc-400">
                  كلمة مرور جديدة (اتركها فارغة للإبقاء)
                </label>
                <input
                  id="adm-pass"
                  type="password"
                  dir="ltr"
                  value={adminNewPass}
                  onChange={(e) => setAdminNewPass(e.target.value)}
                  placeholder="••••••••"
                  className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
                />
              </div>
            </div>

            <button
              type="submit"
              className="min-h-[42px] rounded-lg border border-[#1F1F23] bg-[#16161A] px-5 font-semibold text-[#F4F4F5] hover:border-[#CCFF00] hover:text-[#CCFF00]"
            >
              حفظ بيانات المدير
            </button>
          </form>
        </section>

        {/* 3. Backup, Import & Google Apps Script Webhook */}
        <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-5">
          <div className="flex items-center gap-2 border-b border-[#1F1F23] pb-3.5">
            <Database className="h-4 w-4 text-[#CCFF00]" />
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              النسخ الاحتياطي والمزامنة (Google Sheets)
            </h3>
          </div>

          <form onSubmit={handleSaveWebhook} className="mt-4 space-y-3.5 text-xs">
            <div>
              <label htmlFor="batch-name" className="block text-zinc-400">
                اسم الدبلومة / الدفعة الحالية
              </label>
              <input
                id="batch-name"
                type="text"
                value={batchName}
                onChange={(e) => setBatchName(e.target.value)}
                className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
              />
            </div>

            <div>
              <label htmlFor="webhook-url" className="block text-zinc-400">
                رابط Google Apps Script Webhook (اختياري للمزامنة مع Google Sheets)
              </label>
              <input
                id="webhook-url"
                type="url"
                dir="ltr"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="num-ltr mt-1.5 min-h-[40px] w-full rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
              />
              {db.settings.lastWebhookSyncAt && (
                <p className="num-ltr mt-1 text-[11px] text-zinc-500">
                  آخر مزامنة: {new Date(db.settings.lastWebhookSyncAt).toLocaleString('en-GB')}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="min-h-[40px] rounded-lg border border-[#1F1F23] bg-[#16161A] px-4 font-semibold text-[#F4F4F5] hover:border-zinc-600"
              >
                حفظ الإعدادات
              </button>
              <button
                type="button"
                disabled={syncing || !webhookUrl.trim()}
                onClick={handleSyncWebhookNow}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#CCFF00] px-4 font-bold text-[#050505] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{syncing ? 'جاري المزامنة...' : 'مزامنة مع Google Sheets'}</span>
              </button>
            </div>
          </form>

          <div className="mt-5 space-y-3 border-t border-[#1F1F23] pt-4">
            <p className="text-xs font-semibold text-zinc-300">إدارة قاعدة البيانات المحلية (JSON)</p>
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportJson}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-xs font-semibold text-zinc-200 hover:border-[#CCFF00]"
              >
                <Download className="h-3.5 w-3.5 text-[#CCFF00]" />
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
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#1F1F23] bg-[#050505] px-3.5 text-xs font-semibold text-zinc-200 hover:border-zinc-600"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>استيراد JSON</span>
              </button>

              {!confirmReset ? (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[#EF4444]/30 px-3.5 text-xs font-medium text-[#FCA5A5] hover:bg-[#EF4444]/10"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>استعادة البيانات التجريبية</span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      resetDatabase();
                      setConfirmReset(false);
                      notify('ok', 'تمت استعادة البيانات التجريبية الافتراضية.');
                    }}
                    className="min-h-[38px] rounded-lg bg-[#EF4444] px-3 text-xs font-bold text-white"
                  >
                    تأكيد الاستعادة
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="min-h-[38px] rounded-lg border border-[#1F1F23] px-3 text-xs text-zinc-400"
                  >
                    تراجع
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* 4. Built-in SOP & Checklist Templates Manager */}
        <section className="rounded-xl border border-[#1F1F23] bg-[#0E0E10] p-5">
          <div className="flex items-center gap-2 border-b border-[#1F1F23] pb-3.5">
            <BookOpen className="h-4 w-4 text-[#CCFF00]" />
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
                className="min-h-[40px] rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
              />
              <select
                value={sopDept}
                onChange={(e) => setSopDept(e.target.value as DepartmentId | 'all')}
                className="min-h-[40px] rounded-lg border border-[#1F1F23] bg-[#050505] px-3 text-xs text-[#F4F4F5]"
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
              className="w-full rounded-lg border border-[#1F1F23] bg-[#050505] p-3 text-xs text-[#F4F4F5]"
            />
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#CCFF00] px-4 font-bold text-[#050505]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>إضافة قالب SOP</span>
            </button>
          </form>

          <div className="mt-4 divide-y divide-[#1F1F23] border-t border-[#1F1F23]">
            {db.sopTemplates.map((sop) => (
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
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
