import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Mail,
  Phone,
  QrCode,
  RotateCcw,
  Search,
  ShieldCheck,
  Tag,
  Ticket,
  UserCheck,
} from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import type { AttendeeTicket } from '../../types/team';
import { lookupTicketByCodeOrSerial } from '../../utils/eventTicketLogic';

interface QRCheckInScannerProps {
  activeEventId: string | null;
  activeEventTitle?: string;
}

/**
 * Strict Two-Step QR / Serial Attendance Verification Portal:
 * Step 1: Scanning a QR code or entering a serial number NEVER auto-checks-in;
 *         it opens an Attendee Verification Card showing full CRM details & status.
 * Step 2: Staff explicitly clicks "تأكيد الحضور" to commit attendance and block duplicates.
 */
export const QRCheckInScanner: React.FC<QRCheckInScannerProps> = ({
  activeEventId,
  activeEventTitle,
}) => {
  const { db, confirmAttendeeTicketCheckIn } = useTeamOS();
  const readerDomId = `teamos-qr-reader-${useId().replace(/:/g, '')}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [serialInput, setSerialInput] = useState('');

  // Step 1: Inspected ticket waiting for human confirmation (or already checked-in review)
  const [inspectedTicketId, setInspectedTicketId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [confirmFeedback, setConfirmFeedback] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Always derive the live ticket from db.tickets so real-time Firestore updates reflect immediately
  const inspectedTicket: AttendeeTicket | null = inspectedTicketId
    ? db.tickets.find((t) => t.id === inspectedTicketId) || null
    : null;

  const stopCamera = async () => {
    const instance = scannerRef.current;
    scannerRef.current = null;
    setCameraActive(false);
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
      instance.clear();
    } catch {
      // Ignore cleanup errors if already stopped
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const performLookup = (rawCode: string) => {
    setLookupError('');
    setConfirmFeedback(null);
    const result = lookupTicketByCodeOrSerial(db.tickets, rawCode, activeEventId);
    if (!result.found) {
      setInspectedTicketId(null);
      setLookupError(result.error);
      return;
    }
    setInspectedTicketId(result.ticket.id);
    setSerialInput(result.ticket.serialNumber);
  };

  const startCamera = async () => {
    setCameraError('');
    setLookupError('');
    setConfirmFeedback(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices) {
      setCameraError(
        'الكاميرا غير مدعومة في هذا المتصفح أو يتطلب اتصال HTTPS آمن. يمكنك البحث بالرقم التسلسلي يدوياً.'
      );
      return;
    }

    try {
      await stopCamera();
      const html5Qr = new Html5Qrcode(readerDomId);
      scannerRef.current = html5Qr;
      setCameraActive(true);

      await html5Qr.start(
        { facingMode: 'environment' },
        {
          fps: 10,
          qrbox: { width: 220, height: 220 },
        },
        (decodedText) => {
          // Strict Step 1: pause/stop camera and show verification card — NEVER auto-check-in
          void stopCamera();
          performLookup(decodedText);
        },
        () => {
          // Per-frame non-match errors are expected while aiming
        }
      );
    } catch {
      setCameraActive(false);
      scannerRef.current = null;
      setCameraError(
        'تعذر تشغيل الكاميرا (تحقق من صلاحية الكاميرا في المتصفح). يمكنك استخدام البحث بالرقم التسلسلي أدناه.'
      );
    }
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(serialInput);
  };

  const handleConfirmCheckIn = () => {
    if (!inspectedTicket) return;
    const res = confirmAttendeeTicketCheckIn(inspectedTicket.id);
    if (!res.ok) {
      setConfirmFeedback({
        ok: false,
        message: res.error || 'تم تسجيل حضور هذه التذكرة مسبقاً.',
      });
      return;
    }
    setConfirmFeedback({
      ok: true,
      message: `تم تأكيد حضور "${inspectedTicket.fullName}" رسمياً وتوثيق التوقيت في السجل.`,
    });
  };

  const handleResetScan = () => {
    setInspectedTicketId(null);
    setSerialInput('');
    setLookupError('');
    setConfirmFeedback(null);
  };

  const isDifferentEvent = Boolean(
    inspectedTicket && activeEventId && inspectedTicket.eventId !== activeEventId
  );

  const eventTickets = activeEventId
    ? db.tickets.filter((t) => t.eventId === activeEventId)
    : db.tickets;
  const recentCheckIns = eventTickets
    .filter((t) => t.status === 'checked_in' && t.checkedInAt)
    .sort((a, b) => (b.checkedInAt || '').localeCompare(a.checkedInAt || ''))
    .slice(0, 8);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left Column: Live Camera Scanner + Manual Serial Lookup */}
      <section className="space-y-4 rounded-xl border border-[#23232F] bg-[#121218] p-5 lg:col-span-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#FF4D94]" />
            <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
              ماسح التذاكر والتحقق الميداني
            </h3>
          </div>
          <span className="rounded-md border border-[#23232F] bg-[#0B0B0F] px-2 py-0.5 text-[10px] font-bold text-zinc-400">
            تحقق على خطوتين
          </span>
        </div>

        <p className="text-xs leading-relaxed text-zinc-400">
          امسح كود الـ QR بالكاميرا أو أدخل الرقم التسلسلي للتذكرة لعرض بيانات الحاضر كاملة أولاً، ثم اضغط{' '}
          <strong className="text-[#F4F4F5]">«تأكيد الحضور»</strong> بعد المطابقة.
        </p>

        {/* Camera Viewport */}
        <div className="overflow-hidden rounded-xl border border-[#23232F] bg-[#0B0B0F] p-3">
          <div
            id={readerDomId}
            className={cameraActive ? 'min-h-[240px] w-full overflow-hidden rounded-lg' : 'hidden'}
          />

          {!cameraActive && (
            <div className="flex flex-col items-center justify-center py-7 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#23232F] bg-[#121218] text-[#FF4D94]">
                <Camera className="h-6 w-6" />
              </div>
              <p className="mt-3 text-xs font-semibold text-zinc-300">
                الكاميرا جاهزة لمسح بطاقات الدخول (QR)
              </p>
              <p className="mt-1 text-[11px] text-zinc-500">
                يعمل مباشرة على الموبايل واللابتوب بدون تطبيقات خارجية.
              </p>
            </div>
          )}

          <div className="mt-3 flex gap-2">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white"
              >
                <Camera className="h-4 w-4" />
                <span>تشغيل الكاميرا للمسح</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void stopCamera()}
                className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[#EF4444]/45 bg-[#1A0E10] px-4 text-xs font-bold text-[#FCA5A5]"
              >
                <CameraOff className="h-4 w-4" />
                <span>إيقاف الكاميرا</span>
              </button>
            )}
          </div>

          {cameraError && (
            <p className="mt-2.5 rounded-lg border border-[#F59E0B]/40 bg-[#1A140A] px-3 py-2 text-[11px] text-[#FCD34D]">
              {cameraError}
            </p>
          )}
        </div>

        {/* Manual Serial Lookup Form */}
        <form onSubmit={handleManualLookup} className="space-y-2.5 border-t border-[#23232F] pt-4">
          <label htmlFor="manual-serial-lookup" className="block text-xs font-semibold text-zinc-300">
            أو البحث بالرقم التسلسلي يدوياً
          </label>
          <div className="flex gap-2">
            <input
              id="manual-serial-lookup"
              type="text"
              dir="ltr"
              value={serialInput}
              onChange={(e) => setSerialInput(e.target.value)}
              placeholder="EVT-2026-0001"
              className="num-ltr min-h-[42px] flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3 text-sm text-[#F4F4F5] focus:border-[#FF4D94] focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-lg border border-[#FF4D94]/45 bg-[#FF4D94]/15 px-4 text-xs font-extrabold text-[#FF4D94] hover:bg-[#FF4D94]/25"
            >
              <Search className="h-4 w-4" />
              <span>فحص</span>
            </button>
          </div>
          {lookupError && (
            <p className="rounded-lg border border-[#EF4444]/40 bg-[#180C0D] px-3 py-2 text-xs text-[#FCA5A5]">
              {lookupError}
            </p>
          )}
        </form>
      </section>

      {/* Right Column: Step 1 Verification Card + Step 2 Confirmation + Recent Check-ins */}
      <section className="space-y-5 lg:col-span-7">
        {/* Verification Card */}
        <div className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#23232F] pb-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#FF4D94]" />
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                بطاقة التحقق قبل تأكيد الدخول
              </h3>
            </div>
            {inspectedTicket && (
              <button
                type="button"
                onClick={handleResetScan}
                className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-2.5 text-[11px] font-semibold text-zinc-300 hover:border-[#FF4D94]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>فحص تذكرة أخرى</span>
              </button>
            )}
          </div>

          {!inspectedTicket ? (
            <div className="flex flex-col items-center justify-center py-10 text-center">
              <Ticket className="h-9 w-9 text-zinc-600" />
              <p className="mt-3 text-sm font-bold text-zinc-300">
                في انتظار مسح كود QR أو إدخال الرقم التسلسلي
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                عند المسح ستظهر هنا كامل بيانات الحاضر (الاسم، الهاتف، البريد، الفئة، وحالة الحضور) للمراجعة قبل التأكيد النهائي.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {/* Status Banner */}
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-4 py-3 text-xs font-bold ${
                  inspectedTicket.status === 'checked_in'
                    ? 'border-[#F59E0B]/50 bg-[#1A140A] text-[#FCD34D]'
                    : 'border-[#22C55E]/40 bg-[#0D1E14] text-[#86EFAC]'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  {inspectedTicket.status === 'checked_in' ? (
                    <>
                      <AlertTriangle className="h-4 w-4 text-[#F59E0B]" />
                      <span>تم تسجيل حضوره مسبقاً</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#22C55E]" />
                      <span>لم يحضر بعد — جاهز لتأكيد الدخول</span>
                    </>
                  )}
                </span>
                <span className="num-ltr rounded-md bg-[#0B0B0F] px-2.5 py-1 text-[11px] font-extrabold text-[#FF4D94]">
                  {inspectedTicket.serialNumber}
                </span>
              </div>

              {isDifferentEvent && (
                <div className="flex items-start gap-2 rounded-xl border border-[#EF4444]/45 bg-[#1A0E10] px-3.5 py-2.5 text-xs text-[#FCA5A5]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                  <span>
                    تنبيه: هذه التذكرة صادرة لإيفنت مختلف ({inspectedTicket.eventTitle}) وليس للإيفنت النشط حالياً ({activeEventTitle || 'الإيفنت الحالي'}).
                  </span>
                </div>
              )}

              {/* Full Attendee CRM Details */}
              <div className="grid gap-3 rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <p className="text-[11px] text-zinc-500">الاسم الكامل</p>
                  <p className="mt-0.5 font-display text-lg font-extrabold text-[#F4F4F5]">
                    {inspectedTicket.fullName}
                  </p>
                </div>

                <div>
                  <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Phone className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>رقم الهاتف</span>
                  </p>
                  <p className="num-ltr mt-0.5 text-sm font-semibold text-zinc-200">
                    {inspectedTicket.phone || 'غير مسجل'}
                  </p>
                </div>

                <div>
                  <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Mail className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>البريد الإلكتروني</span>
                  </p>
                  <p className="num-ltr mt-0.5 truncate text-sm font-semibold text-zinc-200">
                    {inspectedTicket.email || 'غير مسجل'}
                  </p>
                </div>

                <div>
                  <p className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                    <Tag className="h-3.5 w-3.5 text-[#FF4D94]" />
                    <span>فئة التذكرة</span>
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-[#F4F4F5]">
                    {inspectedTicket.category || 'متدرب'}
                  </p>
                </div>

                <div>
                  <p className="text-[11px] text-zinc-500">الإيفنت</p>
                  <p className="mt-0.5 text-xs font-bold text-zinc-200">
                    {inspectedTicket.eventTitle}
                  </p>
                </div>

                {inspectedTicket.notes && (
                  <div className="sm:col-span-2 border-t border-[#23232F] pt-2.5">
                    <p className="text-[11px] text-zinc-500">ملاحظات إدارية</p>
                    <p className="mt-0.5 text-xs text-zinc-300">{inspectedTicket.notes}</p>
                  </div>
                )}

                {inspectedTicket.status === 'checked_in' && inspectedTicket.checkedInAt && (
                  <div className="sm:col-span-2 border-t border-[#23232F] pt-2.5 text-xs text-[#FCD34D]">
                    تم التحقق بواسطة <strong>{inspectedTicket.checkedInBy || 'فريق الاستقبال'}</strong> الساعة{' '}
                    <span className="num-ltr font-bold">
                      {new Date(inspectedTicket.checkedInAt).toLocaleTimeString('en-GB', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                )}
              </div>

              {confirmFeedback && (
                <div
                  role="status"
                  className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
                    confirmFeedback.ok
                      ? 'border-[#22C55E]/40 bg-[#0D1E14] text-[#86EFAC]'
                      : 'border-[#F59E0B]/45 bg-[#1A140A] text-[#FCD34D]'
                  }`}
                >
                  {confirmFeedback.message}
                </div>
              )}

              {/* Step 2: Explicit Confirm Attendance Button */}
              <button
                type="button"
                disabled={inspectedTicket.status === 'checked_in'}
                onClick={handleConfirmCheckIn}
                className={`inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl text-sm font-extrabold transition-all ${
                  inspectedTicket.status === 'checked_in'
                    ? 'cursor-not-allowed border border-[#23232F] bg-[#1A1A26] text-zinc-500'
                    : 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white shadow-lg shadow-[#E11D84]/20 hover:opacity-95'
                }`}
              >
                <UserCheck className="h-4 w-4" />
                <span>
                  {inspectedTicket.status === 'checked_in'
                    ? 'تم تأكيد الحضور مسبقاً (ممنوع التكرار)'
                    : 'تأكيد الحضور'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Recent Confirmed Attendee Check-ins */}
        <div className="rounded-xl border border-[#23232F] bg-[#121218] p-5">
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold text-[#F4F4F5]">
              أحدث تأكيدات حضور المتدربين والضيوف ({eventTickets.filter((t) => t.status === 'checked_in').length}/{eventTickets.length})
            </h4>
          </div>
          {recentCheckIns.length === 0 ? (
            <p className="py-6 text-center text-xs text-zinc-500">
              لم يتم تأكيد دخول أي تذكرة لهذا الإيفنت بعد.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-[#23232F]">
              {recentCheckIns.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#F4F4F5]">{t.fullName}</p>
                    <p className="mt-0.5 text-[11px] text-zinc-400">
                      <span className="num-ltr font-semibold text-[#FF4D94]">{t.serialNumber}</span> ·{' '}
                      {t.category} · بواسطة {t.checkedInBy}
                    </p>
                  </div>
                  <span className="num-ltr text-[11px] font-semibold text-[#86EFAC]">
                    {t.checkedInAt
                      ? new Date(t.checkedInAt).toLocaleTimeString('en-GB', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
