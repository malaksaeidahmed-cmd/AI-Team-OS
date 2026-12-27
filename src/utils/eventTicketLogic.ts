import type {
  AttendeeTicket,
  DepartmentId,
  ProjectTrack,
  Task,
  TeamAttendanceRecord,
  User,
} from '../types/team';

/**
 * Generates the next sequential project code (e.g., PRJ-01, PRJ-02) avoiding collisions.
 */
export function generateNextProjectCode(projects: ProjectTrack[]): string {
  let maxNum = 0;
  for (const p of projects) {
    const match = p.code?.match(/(\d+)$/);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxNum) maxNum = n;
    }
  }
  const next = Math.max(maxNum + 1, projects.length + 1);
  return `PRJ-${String(next).padStart(2, '0')}`;
}

/**
 * Pure project deletion handler supporting two explicit Admin choices:
 * - deleteTasks = false -> remove project and unlink projectId from its tasks
 * - deleteTasks = true  -> remove project AND delete all linked tasks
 */
export function applyProjectDeletion(
  projects: ProjectTrack[],
  tasks: Task[],
  projectId: string,
  deleteTasks: boolean,
  nowIso: string = new Date().toISOString()
): {
  nextProjects: ProjectTrack[];
  nextTasks: Task[];
  affectedTasksCount: number;
} {
  const nextProjects = projects.filter((p) => p.id !== projectId);
  const linkedCount = tasks.filter((t) => t.projectId === projectId).length;
  const nextTasks = deleteTasks
    ? tasks.filter((t) => t.projectId !== projectId)
    : tasks.map((t) =>
        t.projectId === projectId ? { ...t, projectId: undefined, updatedAt: nowIso } : t
      );

  return {
    nextProjects,
    nextTasks,
    affectedTasksCount: linkedCount,
  };
}

/**
 * Generates a guaranteed collision-free serial number (e.g. EVT-2026-0001)
 * checked against every existing ticket serial in state/Firestore.
 */
export function generateUniqueTicketSerial(
  existingSerials: Iterable<string>,
  year: number = new Date().getFullYear()
): string {
  const normalizedSet = new Set<string>();
  let maxSeq = 0;
  const prefix = `EVT-${year}-`;

  for (const raw of existingSerials) {
    const clean = (raw || '').trim().toUpperCase();
    if (!clean) continue;
    normalizedSet.add(clean);
    if (clean.startsWith(prefix)) {
      const suffix = clean.slice(prefix.length);
      if (/^\d+$/.test(suffix)) {
        const num = Number(suffix);
        if (num > maxSeq) maxSeq = num;
      }
    }
  }

  let candidateSeq = maxSeq + 1;
  let candidate = `${prefix}${String(candidateSeq).padStart(4, '0')}`;
  while (normalizedSet.has(candidate)) {
    candidateSeq += 1;
    candidate = `${prefix}${String(candidateSeq).padStart(4, '0')}`;
  }
  return candidate;
}

/**
 * Builds the compact QR payload embedded in the minimal portrait ID ticket.
 * Never embeds attendee phone or email inside the printed QR payload.
 */
export function buildTicketQrPayload(ticket: Pick<AttendeeTicket, 'serialNumber' | 'eventId'>): string {
  return JSON.stringify({
    app: 'TEAM_OS_TICKET',
    serial: ticket.serialNumber,
    eventId: ticket.eventId,
  });
}

/**
 * Parses either a raw serial string ("EVT-2026-0001") or a scanned JSON QR payload
 * and returns the normalized serial / lookup code.
 */
export function parseQrLookupCode(rawInput: string): { serial: string; eventId?: string } {
  const trimmed = (rawInput || '').trim();
  if (!trimmed) return { serial: '' };

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        serial?: string;
        serialNumber?: string;
        code?: string;
        eventId?: string;
      };
      const extracted = (parsed.serial || parsed.serialNumber || parsed.code || '').trim();
      if (extracted) {
        return { serial: extracted.toUpperCase(), eventId: parsed.eventId };
      }
    } catch {
      // Fallback to raw text
    }
  }

  return { serial: trimmed.toUpperCase() };
}

export type TicketLookupResult =
  | { found: true; ticket: AttendeeTicket }
  | { found: false; error: string };

/**
 * Step 1 of Two-Step QR Verification: looks up the attendee ticket without modifying state.
 */
export function lookupTicketByCodeOrSerial(
  tickets: AttendeeTicket[],
  rawInput: string,
  activeEventId?: string | null
): TicketLookupResult {
  const { serial } = parseQrLookupCode(rawInput);
  if (!serial) {
    return { found: false, error: 'يرجى إدخال الرقم التسلسلي للتذكرة أو مسح كود QR.' };
  }

  const exactMatch = tickets.find(
    (t) =>
      t.serialNumber.trim().toUpperCase() === serial &&
      (!activeEventId || t.eventId === activeEventId)
  );
  if (exactMatch) {
    return { found: true, ticket: exactMatch };
  }

  // Fallback: check across all events in case staff scanned a ticket from another event
  const crossEventMatch = tickets.find((t) => t.serialNumber.trim().toUpperCase() === serial);
  if (crossEventMatch) {
    return { found: true, ticket: crossEventMatch };
  }

  return {
    found: false,
    error: `لم يتم العثور على تذكرة بالرقم التسلسلي (${serial}). تأكد من الرقم وحاول مرة أخرى.`,
  };
}

export type TicketConfirmResult =
  | { ok: true; nextTickets: AttendeeTicket[]; ticket: AttendeeTicket }
  | { ok: false; error: string; ticket?: AttendeeTicket };

/**
 * Step 2 of Two-Step QR Verification: officially confirms attendance and blocks duplicate check-ins.
 */
export function confirmTicketCheckIn(
  tickets: AttendeeTicket[],
  ticketId: string,
  verifierName: string,
  nowIso: string = new Date().toISOString()
): TicketConfirmResult {
  const target = tickets.find((t) => t.id === ticketId);
  if (!target) {
    return { ok: false, error: 'لم يتم العثور على التذكرة المطلوبة.' };
  }
  if (target.status === 'checked_in') {
    return {
      ok: false,
      error: `تم تسجيل حضور "${target.fullName}" مسبقاً ولا يمكن تكرار التسجيل.`,
      ticket: target,
    };
  }

  const updated: AttendeeTicket = {
    ...target,
    status: 'checked_in',
    checkedInAt: nowIso,
    checkedInBy: verifierName.trim() || 'فريق الاستقبال',
  };

  return {
    ok: true,
    ticket: updated,
    nextTickets: tickets.map((t) => (t.id === ticketId ? updated : t)),
  };
}

/**
 * Team Attendance tracker (separate from Guest/Attendee tickets):
 * - First toggle checks the team member IN with timestamp
 * - Second toggle checks the team member OUT with timestamp
 */
export function toggleTeamEventAttendance(
  records: TeamAttendanceRecord[],
  params: {
    eventId: string;
    user: Pick<User, 'id' | 'fullName' | 'internCode' | 'department'>;
    verifiedBy: string;
    mode?: 'check_in' | 'check_out' | 'auto';
    nowIso?: string;
  }
): {
  nextRecords: TeamAttendanceRecord[];
  action: 'checked_in' | 'checked_out';
  record: TeamAttendanceRecord;
} {
  const now = params.nowIso || new Date().toISOString();
  const existing = records.find(
    (r) => r.eventId === params.eventId && r.userId === params.user.id
  );

  const shouldCheckOut =
    params.mode === 'check_out' ||
    (params.mode !== 'check_in' && Boolean(existing && !existing.checkedOutAt));

  if (existing && shouldCheckOut) {
    const updated: TeamAttendanceRecord = {
      ...existing,
      checkedOutAt: now,
    };
    return {
      action: 'checked_out',
      record: updated,
      nextRecords: records.map((r) => (r.id === existing.id ? updated : r)),
    };
  }

  if (existing && !shouldCheckOut) {
    // Re-entering (clear checkout, refresh check-in)
    const updated: TeamAttendanceRecord = {
      ...existing,
      checkedInAt: existing.checkedInAt || now,
      checkedOutAt: undefined,
      verifiedBy: params.verifiedBy,
    };
    return {
      action: 'checked_in',
      record: updated,
      nextRecords: records.map((r) => (r.id === existing.id ? updated : r)),
    };
  }

  const created: TeamAttendanceRecord = {
    id: `tatt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    eventId: params.eventId,
    userId: params.user.id,
    fullName: params.user.fullName,
    internCode: params.user.internCode,
    department: params.user.department as DepartmentId | undefined,
    checkedInAt: now,
    verifiedBy: params.verifiedBy,
  };

  return {
    action: 'checked_in',
    record: created,
    nextRecords: [created, ...records],
  };
}

export interface BulkAttendeeRow {
  fullName: string;
  phone: string;
  email: string;
  category: string;
  notes: string;
}

/**
 * Parses bulk attendee paste/CSV lines formatted as:
 * Full Name, Phone, Email, Category, Notes
 */
export function parseBulkAttendeesInput(rawText: string, defaultCategory = 'متدرب'): BulkAttendeeRow[] {
  const lines = (rawText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const rows: BulkAttendeeRow[] = [];
  for (const line of lines) {
    const parts = line.split(/[,،|\t]/).map((p) => p.trim());
    const fullName = parts[0] || '';
    if (!fullName || fullName.toLowerCase() === 'name' || fullName === 'الاسم') continue;
    rows.push({
      fullName,
      phone: parts[1] || '',
      email: parts[2] || '',
      category: parts[3] || defaultCategory,
      notes: parts[4] || '',
    });
  }
  return rows;
}

/**
 * Validates Admin account credential update with strict confirmation password check.
 */
export function validateAdminCredentialsUpdate(input: {
  username: string;
  fullName: string;
  newPassword: string;
  confirmPassword: string;
  existingUsernames: string[];
  currentUsername: string;
}): { ok: true; cleanUsername: string; cleanFullName: string } | { ok: false; error: string } {
  const cleanUsername = input.username.trim().toLowerCase();
  const cleanFullName = input.fullName.trim();

  if (!cleanFullName || cleanFullName.length < 2) {
    return { ok: false, error: 'يرجى إدخال الاسم الظاهر للمدير (حرفين على الأقل).' };
  }

  if (!cleanUsername || !/^[a-z0-9_.-]{3,30}$/.test(cleanUsername)) {
    return {
      ok: false,
      error: 'اسم المستخدم يجب أن يكون بالإنجليزية (3 إلى 30 حرفاً بدون مسافات).',
    };
  }

  const taken = input.existingUsernames.some(
    (u) =>
      u.toLowerCase() === cleanUsername &&
      u.toLowerCase() !== input.currentUsername.trim().toLowerCase()
  );
  if (taken) {
    return { ok: false, error: 'اسم المستخدم مستخدم بالفعل لحساب آخر.' };
  }

  if (input.newPassword || input.confirmPassword) {
    if (input.newPassword.length < 6) {
      return { ok: false, error: 'كلمة المرور الجديدة يجب ألا تقل عن 6 أحرف.' };
    }
    if (input.newPassword !== input.confirmPassword) {
      return { ok: false, error: 'كلمة المرور الجديدة وتأكيد كلمة المرور غير متطابقتين.' };
    }
  }

  return { ok: true, cleanUsername, cleanFullName };
}
