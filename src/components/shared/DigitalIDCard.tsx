import React from 'react';
import { Printer, ShieldCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { DEPARTMENTS, type User } from '../../types/team';
import { BrandMarkSVG } from './BrandLogo';

interface DigitalIDCardProps {
  user: User;
  batchName: string;
  compact?: boolean;
  showPrintButton?: boolean;
}

export const DigitalIDCard: React.FC<DigitalIDCardProps> = ({
  user,
  batchName,
  compact = false,
  showPrintButton = true,
}) => {
  const deptLabel = user.department ? DEPARTMENTS[user.department].nameAr : 'الإدارة والتشغيل';
  const code = user.internCode || 'IS-OS-2600';

  const qrPayload = JSON.stringify({
    app: 'TEAM_OS',
    code,
    uid: user.id,
    name: user.fullName,
    dept: user.department || 'admin',
    batch: batchName,
  });

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-[#2B2B3A] bg-[#0B0B0F] shadow-xl ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
    >
      {/* Top Magenta-to-Orange Brand Gradient Ribbon */}
      <div
        aria-hidden="true"
        className="absolute top-0 right-0 left-0 h-1.5 bg-gradient-to-l from-[#6D00E8] via-[#FF0080] to-[#FF8C00]"
      />

      {/* Subtle Ambient Corner Glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-20 -left-20 h-44 w-44 rounded-full bg-[#E11D84]/15 blur-3xl"
      />

      <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        {/* Identity Info */}
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BrandMarkSVG size={26} />
              <div className="leading-tight">
                <p className="text-xs font-extrabold text-[#F4F4F5]">
                  إسلام سعيد <span className="text-zinc-600">|</span>{' '}
                  <span className="num-ltr text-brand-gradient">TEAM OS</span>
                </p>
                <p className="text-[10px] text-zinc-500">بطاقة حضور رقمية معتمدة — أوفلاين</p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#22C55E]">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>مفعّل</span>
            </span>
          </div>

          <div>
            <h3 className="font-display text-lg font-extrabold text-[#F4F4F5] sm:text-xl">
              {user.fullName}
            </h3>
            <p className="mt-0.5 text-xs font-semibold text-[#FF4D94]">{user.roleTitle}</p>
            <p className="mt-0.5 text-xs text-zinc-400">{deptLabel}</p>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-[#23232F] pt-3 text-xs">
            <div>
              <span className="block text-[10px] text-zinc-500">كود العضو (Intern ID)</span>
              <span className="num-ltr mt-0.5 inline-block font-bold text-[#F4F4F5]">{code}</span>
            </div>
            <div>
              <span className="block text-[10px] text-zinc-500">حساب النظام</span>
              <span className="num-ltr mt-0.5 inline-block max-w-full truncate font-semibold text-zinc-300">
                @{user.username}
              </span>
            </div>
          </div>

          <p className="truncate text-[11px] text-zinc-500">{batchName}</p>
        </div>

        {/* Local Scannable QR Code */}
        <div className="flex flex-col items-center justify-center rounded-xl border border-[#23232F] bg-white p-3 shrink-0 self-center">
          <QRCodeSVG
            value={qrPayload}
            size={compact ? 96 : 118}
            bgColor="#FFFFFF"
            fgColor="#0B0B0F"
            level="M"
          />
          <span className="num-ltr mt-1.5 text-[10px] font-bold tracking-wider text-[#0B0B0F]">
            {code}
          </span>
        </div>
      </div>

      {showPrintButton && (
        <div className="no-print mt-4 flex flex-col items-start justify-between gap-2.5 border-t border-[#23232F] pt-3 sm:flex-row sm:items-center">
          <span className="text-[11px] text-zinc-500">
            اعرض رمز QR عند بوابة القاعة لتسجيل الحضور السريع
          </span>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-lg border border-[#23232F] bg-[#121218] px-3 text-[11px] font-semibold text-zinc-200 hover:border-[#FF4D94] hover:text-[#FF4D94] whitespace-nowrap sm:min-h-[34px] sm:w-auto"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>طباعة البطاقة</span>
          </button>
        </div>
      )}
    </div>
  );
};
