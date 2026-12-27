export type UserRole = 'admin' | 'team_lead' | 'employee';

export type UserStatus = 'active' | 'suspended';

export type DepartmentId =
  | 'content'
  | 'design_video'
  | 'sales_community'
  | 'logistics_events'
  | 'training_assistant';

export type TaskStatus =
  | 'todo'
  | 'in_progress'
  | 'in_review'
  | 'completed'
  | 'needs_revision';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface DepartmentMeta {
  id: DepartmentId;
  nameAr: string;
  nameEn: string;
  shortAr: string;
  roleScopeAr: string;
  quickPrompts: string[];
}

export const DEPARTMENTS: Record<DepartmentId, DepartmentMeta> = {
  content: {
    id: 'content',
    nameAr: 'المحتوى والكتابة الإبداعية',
    nameEn: 'Content Creator & Copywriter',
    shortAr: 'المحتوى',
    roleScopeAr: 'كتابة الإعلانات، خطافات الريلز (Hooks)، سكريبتات الفيديو، بوستات السوشيال ميديا، ومراجعة النصوص التسويقية للدبلومة.',
    quickPrompts: [
      'قسّم المهمة لخطوات تنفيذية سريعة',
      'اقترح 3 خطافات (Hooks) قوية للبداية',
      'راجع مسودة النص وحسّن الـ CTA',
    ],
  },
  design_video: {
    id: 'design_video',
    nameAr: 'التصميم الجرافيكي والمونتاج',
    nameEn: 'Graphic Designer & Video Editor',
    shortAr: 'التصميم',
    roleScopeAr: 'التصميم البصري، توزيع العناصر (Layout)، مونتاج الريلز، إيقاع القطع، اختيار الخطوط والألوان المتوافقة مع الهوية الداكنة وتدرج islamsaeid.me.',
    quickPrompts: [
      'قسّم المهمة لخطوات تنفيذية سريعة',
      'اقترح توزيع بصري (Layout) وهوية للعمل',
      'قائمة مراجعة سريعة قبل التصدير النهائي',
    ],
  },
  sales_community: {
    id: 'sales_community',
    nameAr: 'المبيعات وإدارة المجتمع',
    nameEn: 'Sales & Community Coordinator',
    shortAr: 'المبيعات',
    roleScopeAr: 'سكريبتات المكالمات، الرد على اعتراضات المتدربين (السعر/الوقت)، رسائل الواتساب المتابعة، وتنشيط مجتمع الدبلومة.',
    quickPrompts: [
      'قسّم المهمة لخطوات تنفيذية سريعة',
      'اقترح رد احترافي على اعتراض السعر',
      'اكتب رسالة متابعة واتساب ودودة وحاسمة',
    ],
  },
  logistics_events: {
    id: 'logistics_events',
    nameAr: 'اللوجستيات وتنظيم الفعاليات',
    nameEn: 'Logistics & Event Coordinator',
    shortAr: 'اللوجستيات',
    roleScopeAr: 'تجهيز قاعة المحاضرات الأوفلاين، الصوتيات والشاشة، طباعة البادجات والماتيريال، استقبال المتدربين، وإدارة وقت اليوم التدريبي.',
    quickPrompts: [
      'قسّم المهمة لخطوات تنفيذية سريعة',
      'جهّز قائمة فحص القاعة قبل المحاضرة بساعة',
      'خطة بديلة سريعة لأي عطل تقني في القاعة',
    ],
  },
  training_assistant: {
    id: 'training_assistant',
    nameAr: 'مساعد التدريب',
    nameEn: 'Training Assistant',
    shortAr: 'التدريب',
    roleScopeAr: 'متابعة حضور المتدربين، تجميع وتقييم التاسكات العملية، تجهيز ملخصات المحاضرات، ودعم المدرب أثناء الورش الأوفلاين.',
    quickPrompts: [
      'قسّم المهمة لخطوات تنفيذية سريعة',
      'اقترح معايير سريعة لمراجعة تاسكات المتدربين',
      'لخّص نقاط المتابعة للمتدربين المتعثرين',
    ],
  },
};

export const DEPARTMENT_LIST: DepartmentMeta[] = Object.values(DEPARTMENTS);

export const TASK_STATUS_META: Record<
  TaskStatus,
  { labelAr: string; color: string; dotClass: string; textClass: string }
> = {
  todo: {
    labelAr: 'قيد الانتظار',
    color: '#A1A1AA',
    dotClass: 'bg-zinc-400',
    textClass: 'text-zinc-300',
  },
  in_progress: {
    labelAr: 'قيد التنفيذ',
    color: '#F59E0B',
    dotClass: 'bg-[#F59E0B]',
    textClass: 'text-[#F59E0B]',
  },
  in_review: {
    labelAr: 'قيد المراجعة',
    color: '#3B82F6',
    dotClass: 'bg-[#3B82F6]',
    textClass: 'text-[#3B82F6]',
  },
  completed: {
    labelAr: 'مكتملة',
    color: '#22C55E',
    dotClass: 'bg-[#22C55E]',
    textClass: 'text-[#22C55E]',
  },
  needs_revision: {
    labelAr: 'تحتاج تعديل',
    color: '#EF4444',
    dotClass: 'bg-[#EF4444]',
    textClass: 'text-[#EF4444]',
  },
};

export const TASK_PRIORITY_META: Record<
  TaskPriority,
  { labelAr: string; textClass: string }
> = {
  low: { labelAr: 'منخفضة', textClass: 'text-zinc-400' },
  medium: { labelAr: 'متوسطة', textClass: 'text-[#3B82F6]' },
  high: { labelAr: 'عالية', textClass: 'text-[#F59E0B]' },
  urgent: { labelAr: 'عاجلة', textClass: 'text-[#EF4444]' },
};

export interface UserProfile {
  phone: string;
  email: string;
  portfolioUrl: string;
  universityAvailability: string;
  emergencyContact: string;
  completedAt: string;
}

export interface User {
  id: string;
  username: string;
  password: string;
  fullName: string;
  role: UserRole;
  department?: DepartmentId;
  roleTitle: string;
  internCode?: string;
  isFirstLogin: boolean;
  status: UserStatus;
  createdAt: string;
  profile?: UserProfile;
}

export interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
}

export interface TaskSubmission {
  deliverableUrl: string;
  summary: string;
  blockers: string;
  hoursSpent: number;
  submittedAt: string;
}

export interface TaskReview {
  rating: number; // 1 to 5
  feedback: string;
  reviewedAt: string;
  decision: 'approved' | 'needs_revision';
}

export interface TaskChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export type TaskImpact = 'small' | 'medium' | 'high';

export const TASK_IMPACT_META: Record<
  TaskImpact,
  { labelAr: string; weight: number; badgeClass: string }
> = {
  small: {
    labelAr: 'أثر صغير (1x)',
    weight: 1,
    badgeClass: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/25',
  },
  medium: {
    labelAr: 'أثر متوسط (1.5x)',
    weight: 1.5,
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/25',
  },
  high: {
    labelAr: 'عالي الأثر (2.5x)',
    weight: 2.5,
    badgeClass: 'bg-[#E11D84]/15 text-[#FF4D94] border-[#E11D84]/30',
  },
};

export type EvaluationState =
  | 'evaluated'
  | 'insufficient_data'
  | 'under_review'
  | 'not_applicable';

export const EVALUATION_STATE_META: Record<
  EvaluationState,
  { labelAr: string; badgeClass: string }
> = {
  evaluated: {
    labelAr: 'مُقيّم',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  insufficient_data: {
    labelAr: 'بيانات غير كافية',
    badgeClass: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
  },
  under_review: {
    labelAr: 'قيد المراجعة',
    badgeClass: 'bg-blue-500/15 text-blue-300 border-blue-500/30',
  },
  not_applicable: {
    labelAr: 'غير منطبق',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
};

export interface TaskComment {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt: string;
}

export interface TaskAttachment {
  id: string;
  label: string;
  url: string;
  kind: 'link' | 'image' | 'file';
  addedBy: string;
  createdAt: string;
}

export interface ProjectTrack {
  id: string;
  code: string;
  title: string;
  description: string;
  ownerId: string | null;
  status: 'active' | 'at_risk' | 'completed' | 'planned';
  department?: DepartmentId | 'all';
  priority?: TaskPriority;
  startDate: string; // YYYY-MM-DD
  targetDate: string; // YYYY-MM-DD
  accentColor: string;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  department: DepartmentId;
  projectId?: string;
  assigneeId: string | null;
  priority: TaskPriority;
  impact?: TaskImpact;
  status: TaskStatus;
  deadline: string; // YYYY-MM-DD
  estimatedHours: number;
  actualHours?: number;
  delayReason?: string;
  dependsOnTaskIds?: string[];
  isFinancialOrVenueDecision?: boolean;
  definitionOfDone: string;
  checklist: ChecklistItem[];
  attachments?: TaskAttachment[];
  comments?: TaskComment[];
  revisionCount?: number;
  blocked?: boolean;
  blockerReason?: string;
  blockedAt?: string;
  blockedByUserId?: string;
  submission?: TaskSubmission;
  review?: TaskReview;
  aiHistory?: TaskChatMessage[];
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface PreSubmitCheckResult {
  readinessScore: number;
  status: 'ready' | 'needs_polish' | 'missing_items';
  verdictAr: string;
  metCriteria: string[];
  missingGaps: string[];
  quickTips: string[];
}

export type EventPhase = 'pre_event' | 'doors_open' | 'live_session' | 'wrap_up';

export interface EventChecklistItem {
  id: string;
  title: string;
  phase: EventPhase;
  department: DepartmentId;
  ownerName: string;
  ownerPhone?: string;
  checked: boolean;
  checkedAt?: string;
  checkedBy?: string;
  isCritical?: boolean;
}

export interface EventRunOfShowItem {
  id: string;
  startTime: string; // HH:MM
  endTime: string;   // HH:MM
  title: string;
  ownerName: string;
  zone: string;
  department: DepartmentId;
  status: 'upcoming' | 'live' | 'done' | 'delayed';
  notes?: string;
}

export interface EventAttendanceLog {
  id: string;
  eventId: string;
  qrCode: string;
  attendeeName: string;
  attendeeRole: 'staff' | 'trainee';
  checkedInAt: string;
  recordedOffline: boolean;
  syncedAt?: string;
  checkedInBy: string;
}

export interface EventZoneAssignment {
  id: string;
  zoneName: string;
  ownerName: string;
  ownerPhone?: string;
  equipmentStatus: 'ready' | 'pending' | 'issue';
  equipmentNotes: string;
  headcountNeeded: number;
}

export interface EventHospitalityItem {
  id: string;
  item: string;
  category: 'hospitality' | 'venue' | 'printing' | 'equipment';
  estimatedCost: number;
  actualCost: number;
  status: 'pending' | 'ordered' | 'confirmed' | 'delivered';
  vendorNote?: string;
}

export interface EventIncidentLog {
  id: string;
  title: string;
  severity: 'low' | 'medium' | 'critical';
  zone: string;
  reportedBy: string;
  status: 'open' | 'escalated' | 'resolved';
  actionTaken?: string;
  createdAt: string;
  resolvedAt?: string;
  recordedOffline?: boolean;
}

export interface EventPostSummaryReport {
  id: string;
  generatedAt: string;
  headlineAr: string;
  attendanceSummary: string;
  executionHighlights: string[];
  incidentsReview: string[];
  budgetSnapshot: string;
  nextEventImprovements: string[];
}

export interface EventOpsState {
  eventId: string;
  eventTitle: string;
  eventDate: string;
  venueName: string;
  runOfShow: EventRunOfShowItem[];
  attendanceLogs: EventAttendanceLog[];
  zones: EventZoneAssignment[];
  hospitality: EventHospitalityItem[];
  incidents: EventIncidentLog[];
  postSummary?: EventPostSummaryReport;
  lastSyncedAt?: string;
}

export interface TeamAttendanceRecord {
  id: string;
  eventId: string;
  userId: string;
  fullName: string;
  internCode?: string;
  department?: DepartmentId;
  checkedInAt: string;
  checkedOutAt?: string;
  verifiedBy: string;
}

export interface AttendeeTicket {
  id: string;
  eventId: string;
  eventTitle: string;
  serialNumber: string; // e.g. EVT-2026-0001
  fullName: string;
  phone: string;
  email: string;
  category: string; // متدرب / VIP / ضيف / متحدث
  notes?: string;
  status: 'issued' | 'checked_in';
  checkedInAt?: string;
  checkedInBy?: string;
  createdAt: string;
}

export interface EventRecord {
  id: string;
  title: string;
  eventDate: string; // YYYY-MM-DD
  venueName: string;
  expectedAttendees: number;
  brief: string;
  status: 'upcoming' | 'live' | 'archived';
  checklist: EventChecklistItem[];
  runOfShow: EventRunOfShowItem[];
  zones: EventZoneAssignment[];
  hospitality: EventHospitalityItem[];
  incidents: EventIncidentLog[];
  teamAttendance: TeamAttendanceRecord[];
  attendanceLogs: EventAttendanceLog[];
  postSummary?: EventPostSummaryReport;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface BadgeAward {
  id: string;
  labelAr: string;
  descriptionAr: string;
  iconKey: 'zap' | 'star' | 'flame' | 'shield' | 'award';
  earned: boolean;
}

export interface DraftTask {
  id: string;
  title: string;
  description: string;
  department: DepartmentId;
  projectId?: string;
  assigneeId: string | null;
  priority: TaskPriority;
  impact?: TaskImpact;
  deadline: string;
  estimatedHours: number;
  definitionOfDone: string;
  dependsOnTaskIds?: string[];
  dependsOnIndices?: number[];
  riskLevel?: 'low' | 'medium' | 'high';
  conflictNote?: string;
  suggestedReassignNote?: string;
}

export interface DailyCheckIn {
  id: string;
  userId: string;
  date: string; // YYYY-MM-DD
  doneToday: string;
  workingOn: string;
  blockers: string;
  createdAt: string;
}

export type KnowledgeCategory = 'sop' | 'template' | 'policy';

export interface SOPTemplate {
  id: string;
  title: string;
  department: DepartmentId | 'all';
  category?: KnowledgeCategory;
  summary?: string;
  approvedBy?: string;
  version?: string;
  tags?: string[];
  items: string[];
  createdAt: string;
  updatedAt?: string;
}

export interface Announcement {
  id: string;
  message: string;
  linkUrl: string;
  linkLabel: string;
  isActive: boolean;
  updatedAt: string;
}

export type NotificationType =
  | 'task_assigned'
  | 'submission'
  | 'approved'
  | 'revision'
  | 'blocked'
  | 'deadline'
  | 'broadcast'
  | 'escalation'
  | 'system';

export type NotificationPriority = 'normal' | 'urgent';

export interface AppNotification {
  id: string;
  recipientId: string; // user.id or 'admin'
  title: string;
  message: string;
  type: NotificationType;
  priority?: NotificationPriority;
  taskId?: string;
  route?: string;
  senderName?: string;
  dedupeKey?: string;
  read: boolean;
  createdAt: string;
}

export interface NotificationPreferences {
  inAppPopups: boolean;
  osNotifications: boolean;
  soundEnabled: boolean;
  vibrationEnabled: boolean;
  quietHoursEnabled: boolean;
  quietStart: string; // HH:MM (24h)
  quietEnd: string;   // HH:MM (24h)
  allowUrgentInQuietHours: boolean;
  categories: {
    tasks: boolean;
    reviews: boolean;
    blockers: boolean;
    deadlines: boolean;
    broadcasts: boolean;
  };
}

export type BroadcastScope = 'all' | 'department' | 'user';

export interface BroadcastInput {
  scope: BroadcastScope;
  department?: DepartmentId;
  targetUserId?: string;
  title: string;
  message: string;
  priority: NotificationPriority;
  route?: string;
}

export type EscalationTier =
  | 'pre_deadline'
  | 'at_deadline'
  | 'team_lead_30m'
  | 'admin_critical';

export interface EscalationDeliveryLog {
  id: string;
  taskId: string;
  taskTitle: string;
  tier: EscalationTier;
  dedupeKey: string;
  recipientId: string;
  recipientName: string;
  recipientRole: UserRole;
  channels: {
    inApp: 'sent' | 'skipped';
    whatsapp: 'ready' | 'missing_phone';
    emailWebhook: 'sent' | 'stubbed';
  };
  whatsappUrl?: string;
  verifiedPhone?: string;
  reasonAr: string;
  createdAt: string;
}

export type MeetingStatus = 'scheduled' | 'live' | 'ended';

export interface MeetingAttendeeLog {
  userId: string;
  fullName: string;
  role: UserRole;
  department?: DepartmentId;
  joinedAt: string;
}

export interface MeetingAISummary {
  generatedAt: string;
  executiveSummary: string;
  decisions: string[];
  draftTasks: DraftTask[];
  dispatchedToTasks?: boolean;
}

export interface MeetingRecord {
  id: string;
  roomName: string; // TEAM-OS-islamsaeid-{meetingId}
  title: string;
  status: MeetingStatus;
  isInstant?: boolean;
  scheduledAt: string; // ISO datetime
  startedAt?: string;
  endedAt?: string;
  createdByUserId: string;
  createdByName: string;
  department?: DepartmentId | 'all';
  projectId?: string;
  agenda: string[];
  invitedUserIds: string[]; // empty or ['all'] = all active team members
  linkedTaskIds: string[];
  liveNotes: string;
  attendees: MeetingAttendeeLog[];
  aiSummary?: MeetingAISummary;
  createdAt: string;
  updatedAt: string;
}

export interface BriefingChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
}

export interface ActivityItem {
  id: string;
  actorName: string;
  action: string;
  detail: string;
  timestamp: string;
  department?: DepartmentId;
}

export interface ExecutiveReportRecord {
  id: string;
  generatedAt: string;
  executiveSummary: string;
  strengths: string[];
  bottlenecks: string[];
  memberRecommendations: Array<{
    memberName: string;
    department: string;
    scoreBreakdown: string;
    recommendation: string;
  }>;
  nextWeekPlan: string[];
}

export interface AppSettings {
  webhookUrl: string;
  lastWebhookSyncAt?: string;
  lastWebhookEvent?: string;
  diplomaBatchName: string;
}

export type AuditActionType =
  | 'login'
  | 'account_created'
  | 'account_deleted'
  | 'onboarding_completed'
  | 'task_created'
  | 'task_dispatched'
  | 'task_submitted'
  | 'task_approved'
  | 'task_revision'
  | 'task_reassigned'
  | 'deadline_changed'
  | 'task_blocked'
  | 'escalated'
  | 'broadcast_sent'
  | 'project_updated'
  | 'project_deleted'
  | 'event_created'
  | 'event_deleted'
  | 'ticket_issued'
  | 'ticket_checked_in'
  | 'incident_logged'
  | 'attendance_checkin'
  | 'sop_updated'
  | 'meeting_created'
  | 'meeting_ended'
  | 'production_reset'
  | 'settings_updated';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  actionType: AuditActionType;
  targetLabel: string;
  details: string;
}

export interface MorningBriefRecord {
  generatedAt: string;
  headlineAr: string;
  completedBullet: string;
  urgentActionBullet: string;
  riskPredictionBullet: string;
}

export interface TeamOSDatabase {
  version: number;
  users: User[];
  tasks: Task[];
  projects: ProjectTrack[];
  meetings: MeetingRecord[];
  events: EventRecord[];
  activeEventId?: string | null;
  tickets: AttendeeTicket[];
  checkIns: DailyCheckIn[];
  sopTemplates: SOPTemplate[];
  eventChecklist: EventChecklistItem[];
  eventOps: EventOpsState;
  escalationLogs: EscalationDeliveryLog[];
  auditLogs: AuditLogEntry[];
  morningBrief?: MorningBriefRecord;
  announcement: Announcement;
  notifications: AppNotification[];
  activities: ActivityItem[];
  reports: ExecutiveReportRecord[];
  settings: AppSettings;
}
