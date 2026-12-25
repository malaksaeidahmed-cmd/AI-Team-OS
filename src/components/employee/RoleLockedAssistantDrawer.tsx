import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, Bot, Loader2, Lock, Send, Sparkles, X } from 'lucide-react';
import { useTeamOS } from '../../context/TeamOSContext';
import { aiService, isApiKeyConfigError } from '../../services/aiService';
import { DEPARTMENTS, type Task, type TaskChatMessage } from '../../types/team';

interface RoleLockedAssistantDrawerProps {
  task: Task | null;
  onClose: () => void;
}

export const RoleLockedAssistantDrawer: React.FC<RoleLockedAssistantDrawerProps> = ({
  task,
  onClose,
}) => {
  const { currentUser, appendTaskChat } = useTeamOS();
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  const history = task?.aiHistory || [];

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history.length, loading]);

  if (!task || !currentUser) return null;

  const deptId = currentUser.department || task.department;
  const deptMeta = DEPARTMENTS[deptId];

  const sendMessage = async (textToSend: string) => {
    const clean = textToSend.trim();
    if (!clean || loading) return;
    setError('');
    setInput('');
    setLoading(true);

    const userMsg: TaskChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      text: clean,
      createdAt: new Date().toISOString(),
    };
    appendTaskChat(task.id, [userMsg]);

    try {
      const reply = await aiService.askRoleLockedAssistant({
        roleTitle: currentUser.roleTitle,
        departmentName: deptMeta.nameAr,
        roleScope: deptMeta.roleScopeAr,
        task,
        message: clean,
        history: [...history, userMsg],
      });
      const aiMsg: TaskChatMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        text: reply,
        createdAt: new Date().toISOString(),
      };
      appendTaskChat(task.id, [aiMsg]);
    } catch (err) {
      if (isApiKeyConfigError(err)) {
        setError(
          'مفتاح Gemini API غير مُعد بعد. يرجى إبلاغ المدير العام بإدخال المفتاح في صفحة الإعدادات لتفعيل المساعد الذكي.'
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : 'تعذر الحصول على رد من المساعد الذكي. يرجى المحاولة مرة أخرى.'
        );
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/75 backdrop-blur-xs sm:items-stretch">
      <button
        type="button"
        aria-label="إغلاق المساعد الذكي"
        onClick={onClose}
        className="hidden flex-1 cursor-default sm:block"
      />
      <aside className="flex h-[88vh] w-full flex-col rounded-t-2xl border-t border-[#23232F] bg-[#121218] sm:h-full sm:max-w-lg sm:rounded-none sm:border-t-0 sm:border-r">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#23232F] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#FF4D94]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>المساعد الذكي المخصص للدور</span>
            </div>
            <h3 className="mt-1 truncate font-display text-sm font-bold text-[#F4F4F5]">
              {task.title}
            </h3>
            <p className="mt-0.5 flex items-center gap-1 text-[11px] text-zinc-400">
              <Lock className="h-3 w-3 shrink-0 text-zinc-500" />
              <span className="truncate">
                مقفل على تخصص: {deptMeta.shortAr} ({currentUser.roleTitle})
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Role-specific Quick Prompt Buttons */}
        <div className="border-b border-[#23232F] bg-[#0E0E14] px-5 py-3">
          <p className="text-[11px] font-medium text-zinc-500">أوامر سريعة لتخصصك:</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {deptMeta.quickPrompts.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                disabled={loading}
                onClick={() => sendMessage(prompt)}
                className="min-h-[34px] rounded-lg border border-[#23232F] bg-[#121218] px-3 py-1.5 text-xs text-zinc-200 transition-colors hover:border-[#FF4D94]/60 hover:text-[#FF4D94] disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Chat Messages */}
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {history.length === 0 && (
            <div className="rounded-xl border border-[#23232F] bg-[#0B0B0F] p-4 text-xs leading-relaxed text-zinc-300">
              <div className="flex items-center gap-2 font-bold text-[#FF4D94]">
                <Bot className="h-4 w-4" />
                <span>جاهز لمساعدتك في هذه المهمة</span>
              </div>
              <p className="mt-2 text-zinc-400">
                نطاق المساعدة محصور في مهمتك الحالية وتخصص <strong className="text-zinc-200">{deptMeta.nameAr}</strong>. يمكنك اختيار أحد الأوامر السريعة بالأعلى أو كتابة سؤالك أو لصق مسودتك لمراجعتها فوراً.
              </p>
            </div>
          )}

          {history.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-start' : 'justify-end'}`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-4 py-3 text-xs leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-l from-[#E11D84] to-[#FF6B00] font-medium text-white'
                    : 'border border-[#23232F] bg-[#0B0B0F] text-zinc-200'
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-end">
              <div className="inline-flex items-center gap-2 rounded-xl border border-[#23232F] bg-[#0B0B0F] px-4 py-3 text-xs text-zinc-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF4D94]" />
                <span>المساعد يفكر في أفضل خطوات لمهمتك...</span>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 p-3 text-xs text-[#FCA5A5]"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
              <span>{error}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-2 border-t border-[#23232F] bg-[#0E0E14] p-3.5 pb-safe"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="اسأل عن خطوات التنفيذ أو الصق مسودتك..."
            aria-label="رسالة إلى المساعد الذكي"
            className="min-h-[44px] flex-1 rounded-lg border border-[#23232F] bg-[#0B0B0F] px-3.5 text-xs text-[#F4F4F5] placeholder:text-zinc-500 focus:border-[#FF4D94] focus:outline-none"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="إرسال للمساعد الذكي"
            className="flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-lg bg-gradient-to-l from-[#E11D84] to-[#FF6B00] text-white transition-colors hover:from-[#FF0080] hover:to-[#FF8C00] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </aside>
    </div>
  );
};
