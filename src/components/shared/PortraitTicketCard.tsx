import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QRCodeSVG } from 'qrcode.react';
import { toPng } from 'html-to-image';
import {
  CheckCircle2,
  Download,
  Loader2,
  MessageCircle,
  Printer,
  X,
} from 'lucide-react';
import type { AttendeeTicket } from '../../types/team';
import { buildTicketQrPayload } from '../../utils/eventTicketLogic';
import { buildWhatsAppEscalationUrl } from '../../utils/taskLogic';
import { BrandMarkSVG } from './BrandLogo';

interface PortraitTicketCardProps {
  ticket: AttendeeTicket;
  onClose?: () => void;
}

/**
 * Strictly minimal 9cm x 15cm (90mm x 150mm, 3:5 aspect ratio) Portrait ID Ticket.
 * Displays ONLY:
 * - Top: Brand Identity (إسلام سعيد | TEAM OS) + Event Name
 * - Center: High-contrast QR Code + Unique Serial Number + Attendee Full Name
 * - Bottom: Minimal footer (islamsaeed.me)
 * NEVER renders attendee phone or email on the card.
 */
const TicketCanvasContent: React.FC<{
  ticket: AttendeeTicket;
  isPrintSurface?: boolean;
}> = ({ ticket, isPrintSurface = false }) => {
  const qrPayload = buildTicketQrPayload(ticket);

  return (
    <div
      dir="rtl"
      data-testid={isPrintSurface ? 'portrait-ticket-print-surface' : 'portrait-ticket-card'}
      className={
        isPrintSurface
          ? 'relative flex h-[150mm] w-[90mm] flex-col justify-between overflow-hidden bg-[#0B0B0F] p-[6mm] text-[#F4F4F5]'
          : 'relative flex aspect-[3/5] w-[300px] max-w-full flex-col justify-between overflow-hidden rounded-[22px] border border-[#23232F] bg-[#0B0B0F] p-5 text-[#F4F4F5] shadow-[0_24px_60px_rgba(0,0,0,0.65)]'
      }
    >
      {/* Top Signature Gradient Accent Strip */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-l from-[#E11D84] via-[#FF4D94] to-[#FF6B00]" />

      {/* Subtle Ambient Brand Glow */}
      <div className="pointer-events-none absolute -top-12 left-1/2 h-32 w-48 -translate-x-1/2 rounded-full bg-[#E11D84]/15 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-12 left-1/2 h-28 w-44 -translate-x-1/2 rounded-full bg-[#FF6B00]/12 blur-3xl" />

      {/* Lanyard Slot Cutout Visual Hint */}
      <div className="relative z-10 mx-auto mb-1 h-1.5 w-12 rounded-full border border-[#23232F] bg-[#121218]" />

      {/* TOP SECTION: Brand Identity + Event Name */}
      <div className="relative z-10 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 rounded-xl border border-[#23232F] bg-[#121218] px-3 py-1.5">
          <BrandMarkSVG size={22} />
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold tracking-tight">
            <span className="text-[#F4F4F5]">إسلام سعيد</span>
            <span className="text-zinc-600">|</span>
            <span className="num-ltr text-brand-gradient font-display">TEAM OS</span>
          </div>
        </div>

        <h3 className="mt-3.5 line-clamp-2 font-display text-base font-extrabold leading-snug text-[#F4F4F5]">
          {ticket.eventTitle}
        </h3>
      </div>

      {/* CENTER SECTION: High-Contrast QR + Serial Number + Attendee Name */}
      <div className="relative z-10 my-2 flex flex-col items-center">
        <div className="rounded-2xl border border-[#23232F] bg-[#121218] p-3">
          <div className="rounded-xl bg-white p-3">
            <QRCodeSVG
              value={qrPayload}
              size={isPrintSurface ? 156 : 148}
              level="M"
              bgColor="#FFFFFF"
              fgColor="#0B0B0F"
            />
          </div>
        </div>

        <div className="mt-3.5 rounded-lg border border-[#FF4D94]/35 bg-[#121218] px-3.5 py-1">
          <p className="num-ltr text-xs font-extrabold tracking-[0.14em] text-[#FF4D94]">
            {ticket.serialNumber}
          </p>
        </div>

        <p className="mt-3 line-clamp-2 max-w-full px-2 text-center font-display text-lg font-extrabold leading-tight text-[#F4F4F5]">
          {ticket.fullName}
        </p>
      </div>

      {/* BOTTOM SECTION: Minimal Website Footer */}
      <div className="relative z-10 flex flex-col items-center border-t border-[#23232F] pt-3">
        <p className="num-ltr text-[11px] font-semibold tracking-[0.18em] text-zinc-400">
          islamsaeed.me
        </p>
      </div>
    </div>
  );
};

export const PortraitTicketCard: React.FC<PortraitTicketCardProps> = ({
  ticket,
  onClose,
}) => {
  const cardCaptureRef = useRef<HTMLDivElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [actionMsg, setActionMsg] = useState('');
  const [printContainer, setPrintContainer] = useState<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('portrait-ticket-print-root');
    if (!el) {
      el = document.createElement('div');
      el.id = 'portrait-ticket-print-root';
      document.body.appendChild(el);
    }
    setPrintContainer(el);
  }, []);

  const handleDownloadPng = async () => {
    if (!cardCaptureRef.current) return;
    setDownloading(true);
    setActionMsg('');
    try {
      const dataUrl = await toPng(cardCaptureRef.current, {
        pixelRatio: 3,
        cacheBust: true,
        backgroundColor: '#0B0B0F',
      });
      const link = document.createElement('a');
      link.download = `${ticket.serialNumber}.png`;
      link.href = dataUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setActionMsg('تم تحميل بطاقة الدخول بصيغة PNG عالية الدقة (نسبة 9×15 سم).');
    } catch {
      setActionMsg('تعذر تصدير الصورة حالياً. يمكنك استخدام زر الطباعة كبديل فوري.');
    } finally {
      setDownloading(false);
    }
  };

  const handlePrintTicket = () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    document.body.classList.add('printing-portrait-ticket');

    const cleanup = () => {
      document.body.classList.remove('printing-portrait-ticket');
      window.removeEventListener('afterprint', cleanup);
    };

    window.addEventListener('afterprint', cleanup);
    // Allow React portal + print layout to paint cleanly before triggering print dialog
    window.setTimeout(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    }, 80);
  };

  const whatsappUrl = ticket.phone
    ? buildWhatsAppEscalationUrl(
        ticket.phone,
        `أهلاً ${ticket.fullName}، هذه بيانات تذكرة حضورك في "${ticket.eventTitle}" عبر TEAM OS (إسلام سعيد).\nالرقم التسلسلي للتذكرة: ${ticket.serialNumber}\nيرجى إبراز بطاقة الدخول (QR) عند بوابة الاستقبال.`
      )
    : '';

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`بطاقة الدخول ${ticket.serialNumber}`}
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      >
        <div className="relative flex max-h-[94vh] w-full max-w-md flex-col items-center overflow-y-auto rounded-2xl border border-[#23232F] bg-[#121218] p-5 shadow-2xl">
          {/* Modal Header */}
          <div className="mb-4 flex w-full items-center justify-between gap-2 border-b border-[#23232F] pb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-[#F4F4F5]">
                بطاقة الدخول الرقمية (9×15 سم)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                تصميم طولي للطباعة أو التحميل دون إظهار الهاتف أو البريد على البطاقة.
              </p>
            </div>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق معاينة التذكرة"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#23232F] bg-[#0B0B0F] text-zinc-400 hover:border-[#FF4D94] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Capturable Exact 3:5 Portrait Card */}
          <div ref={cardCaptureRef} className="inline-block">
            <TicketCanvasContent ticket={ticket} />
          </div>

          {/* Action Feedback */}
          {actionMsg && (
            <div className="mt-3 flex w-full items-center gap-2 rounded-xl border border-[#22C55E]/35 bg-[#0D1E14] px-3 py-2 text-xs text-[#86EFAC]">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#22C55E]" />
              <span>{actionMsg}</span>
            </div>
          )}

          {/* Export / Print / Share Controls */}
          <div className="mt-4 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownloadPng}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#E11D84] to-[#FF6B00] px-4 text-xs font-extrabold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
            >
              {downloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              <span>تحميل التذكرة (PNG)</span>
            </button>

            <button
              type="button"
              onClick={handlePrintTicket}
              className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] px-4 text-xs font-bold text-[#F4F4F5] hover:border-[#FF4D94]"
            >
              <Printer className="h-4 w-4 text-[#FF4D94]" />
              <span>طباعة (9×15 سم)</span>
            </button>
          </div>

          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#22C55E]/40 bg-[#22C55E]/10 px-4 text-xs font-bold text-[#86EFAC] hover:bg-[#22C55E]/20"
            >
              <MessageCircle className="h-4 w-4" />
              <span>مشاركة بيانات التذكرة عبر واتساب</span>
            </a>
          )}
        </div>
      </div>

      {/* Dedicated 90mm x 150mm Print Portal */}
      {printContainer &&
        createPortal(<TicketCanvasContent ticket={ticket} isPrintSurface />, printContainer)}
    </>
  );
};
