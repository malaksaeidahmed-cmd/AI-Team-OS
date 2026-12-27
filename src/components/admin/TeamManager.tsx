import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Mail,
  Phone,
  Search,
  Shield,
  ShieldBan,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { DEPARTMENT_LIST, DEPARTMENTS, type DepartmentId, type User } from '../../types/team';
import { computeMemberEvaluation } from '../../utils/analytics';
import { DigitalIDCard } from '../shared/DigitalIDCard';

export const TeamManager: React.FC = () => {
  const {
    db,
    currentUser,
    createEmployee,
    resetEmployeePassword,
    toggleEmployeeStatus,
    deleteMember,
  } = useTeamOS();
  const isAdmin = currentUser?.role === 'admin';

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<DepartmentId | 'all'>('all');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  // Permanent Delete Member Modal state
  const [deleteTarget, setDeleteTarget] = useState<User | null>(null);
  const [deleteTaskMode, setDeleteTaskMode] = useState<'reassign' | 'delete_incomplete'>('reassign');
  const [reassignToId, setReassignToId] = useState<string>('');
  const [deleteError, setDeleteError] = useState('');

  // Create form state
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [tempPassword, setTempPassword] = useState('');
  const [department, setDepartment] = useState<DepartmentId>('content');
  const [roleTitle, setRoleTitle] = useState('');
  const [accountRole, setAccountRole] = useState<'employee' | 'team_lead'>('employee');
  const [createError, setCreateError] = useState('');

  const teamMembers = useMemo(
    () => db.users.filter((u) => u.role === 'employee' || u.role === 'team_lead'),
    [db.users]
  );

  const filteredMembers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return teamMembers.filter((emp) => {
      if (deptFilter !== 'all' && emp.department !== deptFilter) return false;
      if (q) {
        const hay = `${emp.fullName} ${emp.username} ${emp.roleTitle} ${emp.internCode || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [teamMembers, search, deptFilter]);

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError('');
    const res = createEmployee({
      fullName,
      username,
      password: tempPassword,
      department,
      roleTitle,
      role: accountRole,
    });
    if (!res.ok) {
      setCreateError(res.error || 'تعذر إنشاء الحساب.');
      return;
    }
    setStatusMessage(
      accountRole === 'team_lead'
        ? `تم إنشاء حساب قائد الفريق @${username.trim().toLowerCase()} بنجاح.`
        : `تم إنشاء حساب @${username.trim().toLowerCase()} بنجاح (سيُطلب منه إكمال ملفه وتوليد بطاقة QR عند أول دخول).`
    );
    setFullName('');
    setUsername('');
    setTempPassword('');
    setRoleTitle('');
    setAccountRole('employee');
    setShowCreateModal(false);
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetUser || newPasswordInput.trim().length < 4) return;
    resetEmployeePassword(resetUser.id, newPasswordInput.trim());
    setStatusMessage(`تم تحديث كلمة مرور ${resetUser.fullName} بنجاح.`);
    setResetUser(null);
    setNewPasswordInput('');
  };

  const openDeleteModal = (user: User) => {
    if (!isAdmin || user.id === currentUser?.id || user.role === 'admin') return;
    setDeleteTarget(user);
    setDeleteTaskMode('reassign');
    setReassignToId('');
    setDeleteError('');
  };

  const deleteTargetStats = useMemo(() => {
    if (!deleteTarget) {
      return { total: 0, incomplete: 0, completed: 0, reassignCandidates: [] as User[] };
    }
    const assigned = db.tasks.filter((t) => t.assigneeId === deleteTarget.id);
    const incomplete = assigned.filter((t) => t.status !== 'completed').length;
    const completed = assigned.length - incomplete;
    const reassignCandidates = db.users
      .filter(
        (u) =>
          u.id !== deleteTarget.id &&
          u.role !== 'admin' &&
          u.status === 'active'
      )
      .sort((a, b) => {
        const aSame = a.department === deleteTarget.department ? 0 : 1;
        const bSame = b.department === deleteTarget.department ? 0 : 1;
        return aSame - bSame;
      });
    return { total: assigned.length, incomplete, completed, reassignCandidates };
  }, [deleteTarget, db.tasks, db.users]);

  const handleConfirmDeleteMember = () => {
    if (!deleteTarget) return;
    setDeleteError('');
    const res = deleteMember({
      userId: deleteTarget.id,
      taskHandling: deleteTaskMode,
      reassignToUserId: deleteTaskMode === 'reassign' && reassignToId ? reassignToId : null,
    });
    if (!res.ok) {
      setDeleteError(res.error || 'تعذر حذف العضو.');
      return;
    }

    const taskNote =
      deleteTaskMode === 'delete_incomplete'
        ? `تم حذف ${res.affectedIncompleteCount || 0} مهام غير مكتملة والإبقاء على السجل المكتمل`
        : res.reassignTargetName
        ? `تم تحويل ${res.affectedIncompleteCount || 0} مهام نشطة إلى ${res.reassignTargetName}`
        : `تم تحويل ${res.affectedIncompleteCount || 0} مهام نشطة إلى «غير مسندة»`;

    setStatusMessage(
      `تم حذف حساب ${deleteTarget.fullName} (@${deleteTarget.username}) نهائياً — ${taskNote}، وتوثيق العملية في سجل التدقيق.`
    );

    if (selectedUser?.id === deleteTarget.id) setSelectedUser(null);
    if (resetUser?.id === deleteTarget.id) setResetUser(null);
    setDeleteTarget(null);
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F4F4F5] sm:text-2xl">
            إدارة الفريق وحسابات الدخول
          </h2>
          <p className="mt-1 text-xs text-zinc-400">
            {isAdmin
              ? 'إنشاء حسابات المتدربين وقادة الفريق، متابعة التسجيل الأولي (Onboarding)، البطاقات الرقمية، ومؤشرات التوجيه.'
              : 'صلاحية قائد الفريق (Team Lead): استعراض ملفات الأعضاء، النقاط، وحالة المهام (إنشاء أو إيقاف الحسابات للمدير العام فقط).'}
          </p>
        </div>

        {isAdmin && (
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setShowCreateModal(true);
            }}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-bold text-white transition-colors hover:from-[#FF0080] hover:to-[#FF8C00] whitespace-nowrap sm:w-auto"
          >
            <UserPlus className="h-4 w-4" />
            <span>إضافة عضو / قائد فريق</span>
          </button>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 py-3 text-xs text-[#86EFAC]"
        >
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage('')}
            aria-label="إغلاق الرسالة"
            className="text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Search & Track Filter */}
      <div className="flex flex-col gap-3 rounded-xl border border-[#23232F] bg-[#121218] p-3.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:p-4">
        <div className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap sm:overflow-visible">
          <button
            type="button"
            onClick={() => setDeptFilter('all')}
            className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              deptFilter === 'all'
                ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                : 'bg-[#181822] text-zinc-400 hover:text-white'
            }`}
          >
            الكل ({teamMembers.length})
          </button>
          {DEPARTMENT_LIST.map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDeptFilter(d.id)}
              className={`min-h-[36px] shrink-0 rounded-lg px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                deptFilter === d.id
                  ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-bold text-white'
                  : 'bg-[#181822] text-zinc-400 hover:text-white'
              }`}
            >
              {d.shortAr}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث بالاسم أو الكود..."
            aria-label="بحث في الأعضاء"
            className="min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] py-2 pr-9 pl-3 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
        </div>
      </div>

      {/* Team Members Grid or Empty State */}
      {filteredMembers.length === 0 ? (
        <section className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-[#23232F] bg-[#121218] px-6 py-14 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#23232F] bg-[#0B0B0F] text-[#FF4D94]">
            <UserPlus className="h-6 w-6" />
          </div>
          <h3 className="mt-4 font-display text-base font-bold text-[#F4F4F5]">
            {teamMembers.length === 0
              ? 'لا يوجد أعضاء فريق مضافون بعد'
              : 'لا توجد نتائج مطابقة للبحث'}
          </h3>
          <p className="mt-1 max-w-md text-xs text-zinc-400">
            {teamMembers.length === 0
              ? 'النظام جاهز للإنتاج الفعلي — ابدأ بإنشاء حسابات أعضاء الفريق وقادة المسارات لإسناد المهام ومتابعة أدائهم.'
              : 'جرّب تعديل كلمة البحث أو اختيار قسم آخر.'}
          </p>
          {isAdmin && teamMembers.length === 0 && (
            <button
              type="button"
              onClick={() => {
                setCreateError('');
                setShowCreateModal(true);
              }}
              className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-extrabold text-white"
            >
              <UserPlus className="h-4 w-4" />
              <span>إضافة أول عضو في الفريق</span>
            </button>
          )}
        </section>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredMembers.map((emp) => {
          const ev = computeMemberEvaluation(emp, db.tasks, db.checkIns);
          const deptMeta = emp.department ? DEPARTMENTS[emp.department] : null;
          const earnedBadges = ev.badges.filter((b) => b.earned).length;
          return (
            <article
              key={emp.id}
              className={`flex flex-col justify-between rounded-xl border bg-[#121218] p-5 transition-colors ${
                emp.status === 'suspended' ? 'border-[#EF4444]/30 opacity-75' : 'border-[#23232F]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="truncate font-display text-base font-bold text-[#F4F4F5]">
                        {emp.fullName}
                      </h3>
                      {emp.role === 'team_lead' && (
                        <Shield className="h-3.5 w-3.5 shrink-0 text-[#3B82F6]" aria-label="قائد فريق" />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {emp.roleTitle}
                      {emp.role === 'team_lead' ? ' · Team Lead' : ''}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-semibold whitespace-nowrap ${
                      emp.status === 'active' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                    }`}
                  >
                    {emp.status === 'active' ? 'نشط' : 'موقوف'}
                  </span>
                </div>

                {/* Clean unboxed metadata row */}
                <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                  <span className="num-ltr text-zinc-300">@{emp.username}</span>
                  <span aria-hidden="true">·</span>
                  <span>{deptMeta?.shortAr || 'العمليات'}</span>
                  <span aria-hidden="true">·</span>
                  {emp.isFirstLogin ? (
                    <span className="inline-flex items-center gap-1 font-medium text-[#F59E0B]">
                      <Clock className="h-3.5 w-3.5" />
                      بانتظار أول دخول
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 font-medium text-[#22C55E]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      ملف مكتمل
                    </span>
                  )}
                </div>

                {/* Coaching Warning if 2+ revisions */}
                {emp.role === 'employee' && ev.needsCoaching && (
                  <p className="mt-2.5 flex items-center gap-1.5 text-[11px] font-semibold text-[#F59E0B]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>يحتاج توجيه (تعديلات متكررة 2+)</span>
                  </p>
                )}

                {/* Compact Metric Strip */}
                {emp.role === 'employee' ? (
                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-[#23232F] pt-3.5">
                    <div>
                      <p className="text-[11px] text-zinc-500">المهام</p>
                      <p className="num-ltr mt-0.5 text-sm font-bold text-[#F4F4F5]">
                        {ev.completedCount}/{ev.totalAssigned}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">XP / شارات</p>
                      <p className="num-ltr mt-0.5 flex items-center gap-1 text-sm font-bold text-[#F4F4F5]">
                        <span>{ev.xpPoints}</span>
                        <Award className="h-3 w-3 text-[#FF4D94]" />
                        <span className="text-xs text-zinc-400">{earnedBadges}</span>
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-zinc-500">التقييم العام</p>
                      <p className="num-ltr mt-0.5 text-sm font-bold text-[#FF4D94]">
                        {ev.overallScore !== null ? `${ev.overallScore}/100` : 'غير كافٍ'}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 border-t border-[#23232F] pt-3.5 text-xs text-zinc-400">
                    صلاحية مراجعة المهام والتصعيد للمدير العام بدون تعديل إعدادات النظام.
                  </div>
                )}
              </div>

              {/* Member Actions */}
              <div className="mt-4 flex items-center gap-2 border-t border-[#23232F] pt-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedUser(emp)}
                  className="min-h-[42px] flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs font-semibold text-zinc-200 hover:border-[#FF4D94]/50 hover:text-[#FF4D94] whitespace-nowrap"
                >
                  عرض الملف والبطاقة
                </button>
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setResetUser(emp);
                        setNewPasswordInput('');
                      }}
                      aria-label={`إعادة تعيين كلمة مرور ${emp.fullName}`}
                      title="تغيير كلمة المرور"
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:border-zinc-600 hover:text-white"
                    >
                      <KeyRound className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleEmployeeStatus(emp.id)}
                      aria-label={
                        emp.status === 'active'
                          ? `إيقاف حساب ${emp.fullName}`
                          : `إعادة تفعيل حساب ${emp.fullName}`
                      }
                      title={emp.status === 'active' ? 'إيقاف الحساب' : 'إعادة تفعيل الحساب'}
                      className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:border-[#EF4444]/50 hover:text-[#EF4444]"
                    >
                      {emp.status === 'active' ? (
                        <ShieldBan className="h-4 w-4" />
                      ) : (
                        <ShieldCheck className="h-4 w-4 text-[#22C55E]" />
                      )}
                    </button>
                    {emp.id !== currentUser?.id && emp.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => openDeleteModal(emp)}
                        aria-label={`حذف العضو ${emp.fullName}`}
                        title="حذف العضو"
                        className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-lg border border-[#EF4444]/30 bg-[#180C0D] text-[#FCA5A5] transition-colors hover:border-[#EF4444] hover:bg-[#EF4444]/20 hover:text-white"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </>
                )}
              </div>
            </article>
          );
        })}
        </div>
      )}

      {/* Create Employee / Team Lead Modal (Admin Only) */}
      {isAdmin && showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3.5 backdrop-blur-xs sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-4 sm:p-6">
            <div className="flex items-center justify-between border-b border-[#23232F] pb-4">
              <h3 className="font-display text-lg font-bold text-[#F4F4F5]">
                إنشاء حساب جديد في الفريق
              </h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                aria-label="إغلاق النافذة"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-emp-role-type" className="block text-xs font-medium text-zinc-300">
                    نوع الصلاحية (RBAC) *
                  </label>
                  <select
                    id="new-emp-role-type"
                    value={accountRole}
                    onChange={(e) => setAccountRole(e.target.value as 'employee' | 'team_lead')}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  >
                    <option value="employee">عضو / متدرب (Employee)</option>
                    <option value="team_lead">قائد فريق (Team Lead)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="new-emp-fullname" className="block text-xs font-medium text-zinc-300">
                    الاسم الكامل (اختياري)
                  </label>
                  <input
                    id="new-emp-fullname"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="الاسم الكامل للعضو"
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-emp-username" className="block text-xs font-medium text-zinc-300">
                    اسم المستخدم (بالإنجليزية) *
                  </label>
                  <input
                    id="new-emp-username"
                    type="text"
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="member_username"
                    className="num-ltr mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="new-emp-pass" className="block text-xs font-medium text-zinc-300">
                    كلمة المرور المؤقتة *
                  </label>
                  <input
                    id="new-emp-pass"
                    type="text"
                    dir="ltr"
                    value={tempPassword}
                    onChange={(e) => setTempPassword(e.target.value)}
                    placeholder="pass123"
                    className="num-ltr mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="new-emp-dept" className="block text-xs font-medium text-zinc-300">
                    القسم / المسار *
                  </label>
                  <select
                    id="new-emp-dept"
                    value={department}
                    onChange={(e) => setDepartment(e.target.value as DepartmentId)}
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  >
                    {DEPARTMENT_LIST.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.nameAr}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="new-emp-role" className="block text-xs font-medium text-zinc-300">
                    المسمى الوظيفي *
                  </label>
                  <input
                    id="new-emp-role"
                    type="text"
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="مصمم جرافيك ومونتير"
                    className="mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                  />
                </div>
              </div>

              {createError && (
                <div
                  role="alert"
                  className="rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
                >
                  {createError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 border-t border-[#23232F] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="min-h-[42px] rounded-lg border border-[#23232F] px-4 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-5 text-xs font-bold text-white hover:from-[#FF0080] hover:to-[#FF8C00]"
                >
                  إنشاء الحساب
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Employee Profile & Digital QR ID Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3.5 backdrop-blur-xs sm:p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-4 sm:p-6">
            <div className="flex items-start justify-between border-b border-[#23232F] pb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-[#F4F4F5]">
                  {selectedUser.fullName}
                </h3>
                <p className="mt-0.5 text-xs text-zinc-400">
                  {selectedUser.roleTitle} ·{' '}
                  <span className="num-ltr">@{selectedUser.username}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                aria-label="إغلاق ملف العضو"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedUser.isFirstLogin || !selectedUser.profile ? (
              <div className="py-8 text-center">
                <Clock className="mx-auto h-8 w-8 text-[#F59E0B]" />
                <p className="mt-3 text-sm font-semibold text-[#F4F4F5]">
                  لم يكمل العضو التسجيل الأولي بعد
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  بمجرد تسجيل دخوله الأول بكلمة المرور المؤقتة ({' '}
                  <span className="num-ltr text-zinc-200">{selectedUser.password}</span>)، سيُطلب منه تعبئة كامل بياناته وتوليد بطاقة QR الرقمية.
                </p>
              </div>
            ) : (
              <div className="mt-5 space-y-4 text-xs">
                <DigitalIDCard
                  user={selectedUser}
                  batchName={db.settings.diplomaBatchName}
                  compact
                  showPrintButton={false}
                />

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3">
                    <span className="flex items-center gap-1.5 text-zinc-500">
                      <Phone className="h-3.5 w-3.5" />
                      الموبايل / واتساب
                    </span>
                    <p className="num-ltr mt-1 font-semibold text-[#F4F4F5]">
                      {selectedUser.profile.phone}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3">
                    <span className="flex items-center gap-1.5 text-zinc-500">
                      <Mail className="h-3.5 w-3.5" />
                      البريد الإلكتروني
                    </span>
                    <p className="num-ltr mt-1 truncate font-semibold text-[#F4F4F5]">
                      {selectedUser.profile.email}
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3">
                  <span className="text-zinc-500">الجامعة وجدول التفرغ</span>
                  <p className="mt-1 leading-relaxed text-zinc-200">
                    {selectedUser.profile.universityAvailability}
                  </p>
                </div>

                <div className="rounded-lg border border-[#23232F] bg-[#0B0B0F] p-3">
                  <span className="text-zinc-500">جهة اتصال الطوارئ</span>
                  <p className="mt-1 text-zinc-200">{selectedUser.profile.emergencyContact}</p>
                </div>

                {selectedUser.profile.portfolioUrl && (
                  <a
                    href={selectedUser.profile.portfolioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold text-[#FF4D94] hover:underline"
                  >
                    <span>فتح البورتفوليو / LinkedIn</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Reset Password Modal (Admin Only) */}
      {isAdmin && resetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-[#23232F] bg-[#121218] p-6">
            <h3 className="font-display text-base font-bold text-[#F4F4F5]">
              تغيير كلمة مرور {resetUser.fullName}
            </h3>
            <form onSubmit={handleResetSubmit} className="mt-4 space-y-4">
              <div>
                <label htmlFor="reset-pass-input" className="block text-xs text-zinc-400">
                  كلمة المرور الجديدة (4 أحرف على الأقل)
                </label>
                <input
                  id="reset-pass-input"
                  type="text"
                  dir="ltr"
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="newPass123"
                  className="num-ltr mt-1.5 min-h-[42px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetUser(null)}
                  className="min-h-[40px] rounded-lg border border-[#23232F] px-4 text-xs text-zinc-300"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-bold text-white"
                >
                  تحديث
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Permanent Delete Member Confirmation Modal (Admin Only) */}
      {isAdmin && deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-member-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3.5 backdrop-blur-xs sm:p-4"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-[#EF4444]/40 bg-[#121218] p-4 shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3 border-b border-[#23232F] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#EF4444]/40 bg-[#1B0D10] text-[#EF4444]">
                  <Trash2 className="h-5 w-5" />
                </span>
                <div>
                  <h3
                    id="delete-member-modal-title"
                    className="font-display text-base font-bold text-[#F4F4F5]"
                  >
                    حذف العضو نهائياً
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-400">
                    راجع تفاصيل المهام المسندة قبل تأكيد إزالة الحساب
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                aria-label="إغلاق نافذة الحذف"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Member & Assigned Tasks Summary */}
            <div className="mt-4 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold text-[#F4F4F5]">
                    {deleteTarget.fullName}
                  </p>
                  <p className="mt-0.5 text-zinc-400">
                    <span className="num-ltr text-zinc-300">@{deleteTarget.username}</span> ·{' '}
                    {deleteTarget.department
                      ? DEPARTMENTS[deleteTarget.department].nameAr
                      : 'العمليات'}{' '}
                    ({deleteTarget.role === 'team_lead' ? 'قائد فريق' : 'عضو / متدرب'})
                  </p>
                </div>
              </div>

              <div className="mt-3.5 grid grid-cols-3 gap-2 border-t border-[#23232F] pt-3 text-center">
                <div className="rounded-lg bg-[#121218] p-2">
                  <p className="text-[11px] text-zinc-500">إجمالي المهام</p>
                  <p className="num-ltr mt-0.5 text-sm font-extrabold text-[#F4F4F5]">
                    {deleteTargetStats.total}
                  </p>
                </div>
                <div className="rounded-lg bg-[#121218] p-2">
                  <p className="text-[11px] text-zinc-500">مهام نشطة</p>
                  <p className="num-ltr mt-0.5 text-sm font-extrabold text-[#F59E0B]">
                    {deleteTargetStats.incomplete}
                  </p>
                </div>
                <div className="rounded-lg bg-[#121218] p-2">
                  <p className="text-[11px] text-zinc-500">مكتملة (سجل)</p>
                  <p className="num-ltr mt-0.5 text-sm font-extrabold text-[#22C55E]">
                    {deleteTargetStats.completed}
                  </p>
                </div>
              </div>
            </div>

            {/* Task Handling Options */}
            <div className="mt-4 space-y-3 text-xs">
              <p className="font-semibold text-zinc-300">
                كيف تريد التعامل مع المهام غير المكتملة ({deleteTargetStats.incomplete})؟
              </p>

              {/* Option A: Reassign Tasks */}
              <div
                className={`rounded-xl border p-3.5 transition-colors ${
                  deleteTaskMode === 'reassign'
                    ? 'border-[#FF4D94]/60 bg-[#1A121C]'
                    : 'border-[#23232F] bg-[#0B0B0F]'
                }`}
              >
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="radio"
                    name="delete-task-mode"
                    value="reassign"
                    checked={deleteTaskMode === 'reassign'}
                    onChange={() => setDeleteTaskMode('reassign')}
                    className="mt-0.5 h-4 w-4 accent-[#FF4D94]"
                  />
                  <div className="flex-1">
                    <span className="font-bold text-[#F4F4F5]">
                      الخيار الأول: تحويل المهام النشطة (Reassign Tasks)
                    </span>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                      إسناد المهام النشطة لعضو آخر أو تركها «غير مسندة» مع الحفاظ الكامل على سجل المهام المكتملة.
                    </p>
                  </div>
                </label>

                {deleteTaskMode === 'reassign' && (
                  <div className="mt-3 pr-6">
                    <label
                      htmlFor="reassign-tasks-select"
                      className="block text-[11px] text-zinc-400"
                    >
                      تحويل المهام النشطة إلى:
                    </label>
                    <select
                      id="reassign-tasks-select"
                      value={reassignToId}
                      onChange={(e) => setReassignToId(e.target.value)}
                      className="mt-1.5 min-h-[40px] w-full rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-xs text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
                    >
                      <option value="">غير مسندة (Unassigned)</option>
                      {deleteTargetStats.reassignCandidates.map((candidate) => (
                        <option key={candidate.id} value={candidate.id}>
                          {candidate.fullName} —{' '}
                          {candidate.department
                            ? DEPARTMENTS[candidate.department].shortAr
                            : 'العمليات'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Option B: Delete Incomplete Tasks Too */}
              <div
                className={`rounded-xl border p-3.5 transition-colors ${
                  deleteTaskMode === 'delete_incomplete'
                    ? 'border-[#EF4444]/60 bg-[#1B0D10]'
                    : 'border-[#23232F] bg-[#0B0B0F]'
                }`}
              >
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={deleteTaskMode === 'delete_incomplete'}
                    onChange={(e) =>
                      setDeleteTaskMode(e.target.checked ? 'delete_incomplete' : 'reassign')
                    }
                    className="mt-0.5 h-4 w-4 accent-[#EF4444]"
                  />
                  <div className="flex-1">
                    <span className="font-bold text-[#FCA5A5]">
                      الخيار الثاني: حذف المهام غير المكتملة أيضاً (Delete Tasks Too)
                    </span>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-400">
                      إزالة جميع المهام غير المكتملة المسندة لهذا العضو ({deleteTargetStats.incomplete}) نهائياً، مع الإبقاء على المهام المكتملة فقط في الأرشيف.
                    </p>
                  </div>
                </label>
              </div>
            </div>

            {/* Irreversible Danger Notice */}
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#EF4444]/30 bg-[#180C0D] p-3 text-[11px] leading-relaxed text-[#FCA5A5]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>
                سيتم حذف حساب <strong>{deleteTarget.fullName}</strong> نهائياً من النظام وإلغاء صلاحية تسجيل دخوله فوراً مع توثيق العملية في سجل التدقيق (Audit Log).
              </span>
            </div>

            {deleteError && (
              <div
                role="alert"
                className="mt-3 rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
              >
                {deleteError}
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-2.5 border-t border-[#23232F] pt-4">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] rounded-lg border border-[#23232F] px-4 text-xs font-semibold text-zinc-300 hover:text-white"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteMember}
                className="inline-flex min-h-[42px] items-center gap-1.5 rounded-lg bg-[#EF4444] px-5 text-xs font-extrabold text-white transition-colors hover:bg-[#dc2626]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>تأكيد الحذف</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
