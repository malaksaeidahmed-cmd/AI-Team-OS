import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type {
  Announcement,
  AppNotification,
  AppSettings,
  ChecklistItem,
  DailyCheckIn,
  DepartmentId,
  DraftTask,
  ExecutiveReportRecord,
  SOPTemplate,
  Task,
  TaskChatMessage,
  TaskPriority,
  TaskStatus,
  TeamOSDatabase,
  User,
} from '../types/team';
import { storageService } from '../services/storageService';
import type { OnboardingInput } from '../utils/taskLogic';

interface TeamOSContextValue {
  db: TeamOSDatabase;
  currentUser: User | null;
  unreadNotificationsCount: number;
  userNotifications: AppNotification[];
  login: (username: string, password: string) => { ok: boolean; error?: string };
  logout: () => void;
  completeOnboarding: (input: OnboardingInput) => void;
  createEmployee: (payload: {
    fullName: string;
    username: string;
    password: string;
    department: DepartmentId;
    roleTitle: string;
  }) => { ok: boolean; error?: string };
  resetEmployeePassword: (userId: string, newPassword: string) => void;
  toggleEmployeeStatus: (userId: string) => void;
  updateAdminCredentials: (username: string, newPassword: string, fullName: string) => { ok: boolean; error?: string };
  createTask: (payload: {
    title: string;
    description: string;
    department: DepartmentId;
    assigneeId: string | null;
    priority: TaskPriority;
    deadline: string;
    estimatedHours: number;
    definitionOfDone: string;
    checklist?: string[];
  }) => void;
  dispatchDraftTasks: (drafts: DraftTask[]) => number;
  updateTaskStatus: (taskId: string, status: TaskStatus) => void;
  toggleChecklistItem: (taskId: string, itemId: string) => void;
  applySOPToTask: (taskId: string, templateId: string) => void;
  submitTaskWork: (
    taskId: string,
    payload: {
      deliverableUrl: string;
      summary: string;
      blockers: string;
      hoursSpent: number;
    }
  ) => void;
  reviewTaskSubmission: (
    taskId: string,
    payload: {
      rating: number;
      feedback: string;
      decision: 'approved' | 'needs_revision';
    }
  ) => void;
  appendTaskChat: (taskId: string, messages: TaskChatMessage[]) => void;
  deleteTask: (taskId: string) => void;
  addDailyCheckIn: (payload: { doneToday: string; workingOn: string; blockers: string }) => void;
  saveSOPTemplate: (payload: { title: string; department: DepartmentId | 'all'; items: string[] }) => void;
  deleteSOPTemplate: (templateId: string) => void;
  updateAnnouncement: (announcement: Omit<Announcement, 'id' | 'updatedAt'>) => void;
  markNotificationRead: (notificationId: string) => void;
  markAllNotificationsRead: () => void;
  saveExecutiveReport: (report: ExecutiveReportRecord) => void;
  updateSettings: (partial: Partial<AppSettings>) => void;
  importBackup: (rawJson: string) => { ok: boolean; error?: string };
  resetDatabase: () => void;
}

const TeamOSContext = createContext<TeamOSContextValue | null>(null);

export const TeamOSProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [db, setDb] = useState<TeamOSDatabase>(() => storageService.loadDatabase());
  const [sessionUserId, setSessionUserId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart');
    if (autostart === '1' || autostart === 'admin') return 'user-admin';
    if (autostart === 'employee') return 'emp-design';
    return storageService.getSessionUserId();
  });

  useEffect(() => {
    storageService.saveDatabase(db);
  }, [db]);

  useEffect(() => {
    storageService.setSessionUserId(sessionUserId);
  }, [sessionUserId]);

  const currentUser = useMemo(() => {
    if (!sessionUserId) return null;
    const found = db.users.find((u) => u.id === sessionUserId);
    if (!found || found.status === 'suspended') return null;
    return found;
  }, [db.users, sessionUserId]);

  const userNotifications = useMemo(() => {
    if (!currentUser) return [];
    const recipientKey = currentUser.role === 'admin' ? 'admin' : currentUser.id;
    return db.notifications
      .filter((n) => n.recipientId === recipientKey)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [currentUser, db.notifications]);

  const unreadNotificationsCount = useMemo(
    () => userNotifications.filter((n) => !n.read).length,
    [userNotifications]
  );

  const login = useCallback(
    (username: string, password: string): { ok: boolean; error?: string } => {
      const cleanUser = username.trim().toLowerCase();
      if (!cleanUser || !password) {
        return { ok: false, error: 'يرجى إدخال اسم المستخدم وكلمة المرور.' };
      }
      const match = db.users.find(
        (u) => u.username.toLowerCase() === cleanUser && u.password === password
      );
      if (!match) {
        return { ok: false, error: 'اسم المستخدم أو كلمة المرور غير صحيحة.' };
      }
      if (match.status === 'suspended') {
        return { ok: false, error: 'هذا الحساب موقوف مؤقتاً. تواصل مع قائد الفريق.' };
      }
      setSessionUserId(match.id);
      return { ok: true };
    },
    [db.users]
  );

  const logout = useCallback(() => {
    setSessionUserId(null);
  }, []);

  const completeOnboarding = useCallback(
    (input: OnboardingInput) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === currentUser.id
            ? {
                ...u,
                fullName: input.fullName.trim(),
                password: input.newPassword,
                isFirstLogin: false,
                profile: {
                  phone: input.phone.trim(),
                  email: input.email.trim(),
                  portfolioUrl: input.portfolioUrl.trim(),
                  universityAvailability: input.universityAvailability.trim(),
                  emergencyContact: input.emergencyContact.trim(),
                  completedAt: now,
                },
              }
            : u
        ),
        activities: [
          {
            id: `act-${Date.now()}`,
            actorName: input.fullName.trim(),
            action: 'أكمل إعداد ملفه الشخصي',
            detail: `انضم بنجاح لفريق ${currentUser.roleTitle}`,
            timestamp: now,
            department: currentUser.department,
          },
          ...prev.activities,
        ].slice(0, 40),
        notifications: [
          {
            id: `notif-${Date.now()}`,
            recipientId: 'admin',
            title: 'اكتمال تفعيل حساب عضو جديد',
            message: `أكمل ${input.fullName.trim()} بيانات التسجيل الأولي ودخل إلى مساحة العمل.`,
            type: 'system',
            read: false,
            createdAt: now,
          },
          ...prev.notifications,
        ],
      }));
    },
    [currentUser]
  );

  const createEmployee = useCallback(
    (payload: {
      fullName: string;
      username: string;
      password: string;
      department: DepartmentId;
      roleTitle: string;
    }): { ok: boolean; error?: string } => {
      const cleanUsername = payload.username.trim().toLowerCase();
      if (!cleanUsername || !/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
        return {
          ok: false,
          error: 'اسم المستخدم يجب أن يكون بالإنجليزية (3-30 حرفاً، أرقام أو _ بدون مسافات).',
        };
      }
      if (!payload.password || payload.password.length < 4) {
        return { ok: false, error: 'كلمة المرور المؤقتة يجب ألا تقل عن 4 أحرف.' };
      }
      if (!payload.roleTitle.trim()) {
        return { ok: false, error: 'يرجى تحديد المسمى الوظيفي.' };
      }
      if (db.users.some((u) => u.username.toLowerCase() === cleanUsername)) {
        return { ok: false, error: 'اسم المستخدم مسجل بالفعل. اختر اسماً آخر.' };
      }

      const now = new Date().toISOString();
      const newUser: User = {
        id: `emp-${Date.now()}`,
        username: cleanUsername,
        password: payload.password,
        fullName: payload.fullName.trim() || cleanUsername,
        role: 'employee',
        department: payload.department,
        roleTitle: payload.roleTitle.trim(),
        isFirstLogin: true,
        status: 'active',
        createdAt: now,
      };

      setDb((prev) => ({
        ...prev,
        users: [...prev.users, newUser],
        activities: [
          {
            id: `act-${Date.now()}`,
            actorName: currentUser?.fullName || 'المدير',
            action: 'أنشأ حساب عضو جديد',
            detail: `${newUser.fullName} (@${newUser.username}) — ${newUser.roleTitle}`,
            timestamp: now,
            department: newUser.department,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
      return { ok: true };
    },
    [currentUser, db.users]
  );

  const resetEmployeePassword = useCallback((userId: string, newPassword: string) => {
    if (!newPassword.trim()) return;
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId ? { ...u, password: newPassword.trim() } : u
      ),
    }));
  }, []);

  const toggleEmployeeStatus = useCallback((userId: string) => {
    setDb((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === userId
          ? { ...u, status: u.status === 'active' ? 'suspended' : 'active' }
          : u
      ),
    }));
  }, []);

  const updateAdminCredentials = useCallback(
    (username: string, newPassword: string, fullName: string) => {
      const cleanUser = username.trim().toLowerCase();
      if (!cleanUser || cleanUser.length < 3) {
        return { ok: false, error: 'اسم المستخدم يجب ألا يقل عن 3 أحرف.' };
      }
      if (newPassword && newPassword.length < 6) {
        return { ok: false, error: 'كلمة المرور يجب ألا تقل عن 6 أحرف.' };
      }
      setDb((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.role === 'admin'
            ? {
                ...u,
                username: cleanUser,
                fullName: fullName.trim() || u.fullName,
                password: newPassword ? newPassword : u.password,
              }
            : u
        ),
      }));
      return { ok: true };
    },
    []
  );

  const createTask = useCallback(
    (payload: {
      title: string;
      description: string;
      department: DepartmentId;
      assigneeId: string | null;
      priority: TaskPriority;
      deadline: string;
      estimatedHours: number;
      definitionOfDone: string;
      checklist?: string[];
    }) => {
      const now = new Date().toISOString();
      const taskId = `task-${Date.now()}`;
      const checklistItems: ChecklistItem[] = (payload.checklist || []).map((label, i) => ({
        id: `chk-${Date.now()}-${i}`,
        label,
        checked: false,
      }));
      const newTask: Task = {
        id: taskId,
        title: payload.title.trim(),
        description: payload.description.trim(),
        department: payload.department,
        assigneeId: payload.assigneeId,
        priority: payload.priority,
        status: 'todo',
        deadline: payload.deadline,
        estimatedHours: payload.estimatedHours,
        definitionOfDone: payload.definitionOfDone.trim(),
        checklist: checklistItems,
        createdAt: now,
        updatedAt: now,
      };

      setDb((prev) => {
        const notifications = [...prev.notifications];
        if (payload.assigneeId) {
          notifications.unshift({
            id: `notif-${Date.now()}`,
            recipientId: payload.assigneeId,
            title: 'مهمة جديدة مُسندة إليك',
            message: `تم إسناد مهمة "${newTask.title}" بموعد تسليم ${newTask.deadline}.`,
            type: 'task_assigned',
            taskId,
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          tasks: [newTask, ...prev.tasks],
          notifications,
          activities: [
            {
              id: `act-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action: 'أضاف مهمة جديدة',
              detail: newTask.title,
              timestamp: now,
              department: newTask.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });
    },
    [currentUser]
  );

  const dispatchDraftTasks = useCallback(
    (drafts: DraftTask[]): number => {
      if (drafts.length === 0) return 0;
      const now = new Date().toISOString();
      let createdCount = 0;

      setDb((prev) => {
        const activeEmployees = prev.users.filter(
          (u) => u.role === 'employee' && u.status === 'active'
        );
        const newTasks: Task[] = [];
        const newNotifs: AppNotification[] = [];

        drafts.forEach((d, idx) => {
          const fallbackAssignee =
            d.assigneeId ||
            activeEmployees.find((e) => e.department === d.department)?.id ||
            null;
          const taskId = `task-ai-${Date.now()}-${idx}`;
          newTasks.push({
            id: taskId,
            title: d.title.trim(),
            description: d.description.trim(),
            department: d.department,
            assigneeId: fallbackAssignee,
            priority: d.priority,
            status: 'todo',
            deadline: d.deadline,
            estimatedHours: d.estimatedHours,
            definitionOfDone: d.definitionOfDone.trim(),
            checklist: [],
            createdAt: now,
            updatedAt: now,
          });
          createdCount += 1;
          if (fallbackAssignee) {
            newNotifs.push({
              id: `notif-ai-${Date.now()}-${idx}`,
              recipientId: fallbackAssignee,
              title: 'مهمة جديدة من خطة الذكاء الاصطناعي',
              message: `تم توزيع مهمة "${d.title.trim()}" عليك (الموعد النهائي ${d.deadline}).`,
              type: 'task_assigned',
              taskId,
              read: false,
              createdAt: now,
            });
          }
        });

        return {
          ...prev,
          tasks: [...newTasks, ...prev.tasks],
          notifications: [...newNotifs, ...prev.notifications],
          activities: [
            {
              id: `act-ai-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action: `وزّع ${newTasks.length} مهام بالذكاء الاصطناعي`,
              detail: newTasks[0]?.title || 'خطة عمل جديدة',
              timestamp: now,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });

      return createdCount;
    },
    [currentUser]
  );

  const updateTaskStatus = useCallback(
    (taskId: string, status: TaskStatus) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status,
                  updatedAt: now,
                  completedAt: status === 'completed' ? now : t.completedAt,
                }
              : t
          ),
          activities: target
            ? [
                {
                  id: `act-${Date.now()}`,
                  actorName: currentUser?.fullName || 'عضو الفريق',
                  action: status === 'in_progress' ? 'بدأ تنفيذ مهمة' : 'حدّث حالة مهمة',
                  detail: target.title,
                  timestamp: now,
                  department: target.department,
                },
                ...prev.activities,
              ].slice(0, 40)
            : prev.activities,
        };
      });
    },
    [currentUser]
  );

  const toggleChecklistItem = useCallback((taskId: string, itemId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              checklist: t.checklist.map((item) =>
                item.id === itemId ? { ...item, checked: !item.checked } : item
              ),
              updatedAt: new Date().toISOString(),
            }
          : t
      ),
    }));
  }, []);

  const applySOPToTask = useCallback((taskId: string, templateId: string) => {
    setDb((prev) => {
      const tpl = prev.sopTemplates.find((s) => s.id === templateId);
      if (!tpl) return prev;
      const newItems: ChecklistItem[] = tpl.items.map((label, idx) => ({
        id: `sop-item-${Date.now()}-${idx}`,
        label,
        checked: false,
      }));
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                checklist: [...t.checklist, ...newItems],
                updatedAt: new Date().toISOString(),
              }
            : t
        ),
      };
    });
  }, []);

  const submitTaskWork = useCallback(
    (
      taskId: string,
      payload: {
        deliverableUrl: string;
        summary: string;
        blockers: string;
        hoursSpent: number;
      }
    ) => {
      const now = new Date().toISOString();
      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: 'in_review',
                  submission: {
                    deliverableUrl: payload.deliverableUrl.trim(),
                    summary: payload.summary.trim(),
                    blockers: payload.blockers.trim() || 'لا يوجد عوائق.',
                    hoursSpent: payload.hoursSpent,
                    submittedAt: now,
                  },
                  updatedAt: now,
                }
              : t
          ),
          notifications: [
            {
              id: `notif-sub-${Date.now()}`,
              recipientId: 'admin',
              title: 'تسليم جديد بانتظار المراجعة',
              message: `سلّم ${currentUser?.fullName || 'أحد الأعضاء'} مهمة "${target?.title || ''}".`,
              type: 'submission',
              taskId,
              read: false,
              createdAt: now,
            },
            ...prev.notifications,
          ],
          activities: [
            {
              id: `act-sub-${Date.now()}`,
              actorName: currentUser?.fullName || 'عضو الفريق',
              action: 'سلّم مهمة للمراجعة',
              detail: target?.title || '',
              timestamp: now,
              department: target?.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });
    },
    [currentUser]
  );

  const reviewTaskSubmission = useCallback(
    (
      taskId: string,
      payload: {
        rating: number;
        feedback: string;
        decision: 'approved' | 'needs_revision';
      }
    ) => {
      const now = new Date().toISOString();
      const nextStatus: TaskStatus =
        payload.decision === 'approved' ? 'completed' : 'needs_revision';

      setDb((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        const newNotifs = [...prev.notifications];
        if (target?.assigneeId) {
          newNotifs.unshift({
            id: `notif-rev-${Date.now()}`,
            recipientId: target.assigneeId,
            title:
              payload.decision === 'approved'
                ? `تم اعتماد مهمتك بتقييم ${payload.rating}/5`
                : 'مطلوب تعديل على تسليمك',
            message:
              payload.feedback.trim() ||
              (payload.decision === 'approved'
                ? `تم اعتماد مهمة "${target.title}".`
                : `يرجى مراجعة ملاحظات مهمة "${target.title}".`),
            type: payload.decision === 'approved' ? 'approved' : 'revision',
            taskId,
            read: false,
            createdAt: now,
          });
        }
        return {
          ...prev,
          tasks: prev.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  status: nextStatus,
                  review: {
                    rating: payload.rating,
                    feedback: payload.feedback.trim(),
                    reviewedAt: now,
                    decision: payload.decision,
                  },
                  completedAt: payload.decision === 'approved' ? now : t.completedAt,
                  updatedAt: now,
                }
              : t
          ),
          notifications: newNotifs,
          activities: [
            {
              id: `act-rev-${Date.now()}`,
              actorName: currentUser?.fullName || 'المدير',
              action:
                payload.decision === 'approved'
                  ? `اعتمد مهمة بتقييم ${payload.rating}/5`
                  : 'طلب تعديلاً على مهمة',
              detail: target?.title || '',
              timestamp: now,
              department: target?.department,
            },
            ...prev.activities,
          ].slice(0, 40),
        };
      });
    },
    [currentUser]
  );

  const appendTaskChat = useCallback((taskId: string, messages: TaskChatMessage[]) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              aiHistory: [...(t.aiHistory || []), ...messages],
            }
          : t
      ),
    }));
  }, []);

  const deleteTask = useCallback((taskId: string) => {
    setDb((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== taskId),
    }));
  }, []);

  const addDailyCheckIn = useCallback(
    (payload: { doneToday: string; workingOn: string; blockers: string }) => {
      if (!currentUser) return;
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const entry: DailyCheckIn = {
        id: `chk-${Date.now()}`,
        userId: currentUser.id,
        date: today,
        doneToday: payload.doneToday.trim(),
        workingOn: payload.workingOn.trim(),
        blockers: payload.blockers.trim() || 'لا يوجد عوائق.',
        createdAt: now,
      };
      setDb((prev) => ({
        ...prev,
        checkIns: [entry, ...prev.checkIns],
        activities: [
          {
            id: `act-chk-${Date.now()}`,
            actorName: currentUser.fullName,
            action: 'سجّل المتابعة اليومية (Check-in)',
            detail: payload.doneToday.trim(),
            timestamp: now,
            department: currentUser.department,
          },
          ...prev.activities,
        ].slice(0, 40),
      }));
    },
    [currentUser]
  );

  const saveSOPTemplate = useCallback(
    (payload: { title: string; department: DepartmentId | 'all'; items: string[] }) => {
      const tpl: SOPTemplate = {
        id: `sop-${Date.now()}`,
        title: payload.title.trim(),
        department: payload.department,
        items: payload.items.map((i) => i.trim()).filter(Boolean),
        createdAt: new Date().toISOString(),
      };
      setDb((prev) => ({
        ...prev,
        sopTemplates: [tpl, ...prev.sopTemplates],
      }));
    },
    []
  );

  const deleteSOPTemplate = useCallback((templateId: string) => {
    setDb((prev) => ({
      ...prev,
      sopTemplates: prev.sopTemplates.filter((s) => s.id !== templateId),
    }));
  }, []);

  const updateAnnouncement = useCallback(
    (announcement: Omit<Announcement, 'id' | 'updatedAt'>) => {
      setDb((prev) => ({
        ...prev,
        announcement: {
          ...prev.announcement,
          ...announcement,
          updatedAt: new Date().toISOString(),
        },
      }));
    },
    []
  );

  const markNotificationRead = useCallback((notificationId: string) => {
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.id === notificationId ? { ...n, read: true } : n
      ),
    }));
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    if (!currentUser) return;
    const recipientKey = currentUser.role === 'admin' ? 'admin' : currentUser.id;
    setDb((prev) => ({
      ...prev,
      notifications: prev.notifications.map((n) =>
        n.recipientId === recipientKey ? { ...n, read: true } : n
      ),
    }));
  }, [currentUser]);

  const saveExecutiveReport = useCallback((report: ExecutiveReportRecord) => {
    setDb((prev) => ({
      ...prev,
      reports: [report, ...prev.reports].slice(0, 10),
    }));
  }, []);

  const updateSettings = useCallback((partial: Partial<AppSettings>) => {
    setDb((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
  }, []);

  const importBackup = useCallback((rawJson: string) => {
    const res = storageService.importDatabaseJson(rawJson);
    if (res.ok) {
      setDb(res.data);
      return { ok: true };
    }
    return { ok: false, error: res.error };
  }, []);

  const resetDatabase = useCallback(() => {
    const fresh = storageService.resetToSeed();
    setDb(fresh);
  }, []);

  const value: TeamOSContextValue = {
    db,
    currentUser,
    unreadNotificationsCount,
    userNotifications,
    login,
    logout,
    completeOnboarding,
    createEmployee,
    resetEmployeePassword,
    toggleEmployeeStatus,
    updateAdminCredentials,
    createTask,
    dispatchDraftTasks,
    updateTaskStatus,
    toggleChecklistItem,
    applySOPToTask,
    submitTaskWork,
    reviewTaskSubmission,
    appendTaskChat,
    deleteTask,
    addDailyCheckIn,
    saveSOPTemplate,
    deleteSOPTemplate,
    updateAnnouncement,
    markNotificationRead,
    markAllNotificationsRead,
    saveExecutiveReport,
    updateSettings,
    importBackup,
    resetDatabase,
  };

  return <TeamOSContext.Provider value={value}>{children}</TeamOSContext.Provider>;
};

export function useTeamOS(): TeamOSContextValue {
  const ctx = useContext(TeamOSContext);
  if (!ctx) throw new Error('useTeamOS must be used within TeamOSProvider');
  return ctx;
}
