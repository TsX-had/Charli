import React, { useState } from 'react';
import { X, Globe, ExternalLink, Copy, Check, Sparkles, FileText, Link2 } from 'lucide-react';
import { Task } from '../types';

interface GoogleDocCreateModalProps {
  isOpen: boolean;
  onClose: () => void;
  taskTitle: string;
  taskDescription?: string;
  currentDocUrl?: string;
  onSaveDocUrl: (url: string) => void;
}

export default function GoogleDocCreateModal({
  isOpen,
  onClose,
  taskTitle,
  taskDescription = '',
  currentDocUrl = '',
  onSaveDocUrl
}: GoogleDocCreateModalProps) {
  const [docUrlInput, setDocUrlInput] = useState(currentDocUrl);
  const [copiedTitle, setCopiedTitle] = useState(false);
  const [copiedSpec, setCopiedSpec] = useState(false);

  if (!isOpen) return null;

  // Generate clean spec template for task
  const specTemplate = `================================================
ДОКУМЕНТАЦИЯ / ТЕХНИЧЕСКОЕ ЗАДАНИЕ К ЗАДАЧЕ:
"${taskTitle.toUpperCase()}"
================================================

1. ЦЕЛЬ И ЗАДАЧИ:
${taskDescription || 'Опишите основные цели и требуемый результат выполнения задачи.'}

2. ТРЕБОВАНИЯ К РЕЗУЛЬТАТУ:
- [ ] Оформление и согласование ключевых условий.
- [ ] Проведение всех необходимых технических работ.
- [ ] Контроль качества и итоговая проверка.

3. УЧАСТНИКИ И ОТВЕТСТВЕННЫЕ:
- Исполнитель: [Назначенный сотрудник]
- Срок сдачи (Дедлайн): [Укажите дату]

4. ПРИМЕЧАНИЯ И ССЫЛКИ:
- Дата создания документа: ${new Date().toLocaleDateString('ru-RU')}
`;

  const handleOpenDocCreate = () => {
    // Copy title to clipboard first
    navigator.clipboard.writeText(`[ТЗ/Документ] ${taskTitle}`);
    setCopiedTitle(true);
    setTimeout(() => setCopiedTitle(false), 3000);

    // Open Google Doc creation page
    window.open('https://docs.google.com/document/create', '_blank');
  };

  const handleCopySpec = () => {
    navigator.clipboard.writeText(specTemplate);
    setCopiedSpec(true);
    setTimeout(() => setCopiedSpec(false), 2500);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!docUrlInput.trim()) return;
    
    let formatted = docUrlInput.trim();
    if (!formatted.startsWith('http://') && !formatted.startsWith('https://')) {
      formatted = `https://${formatted}`;
    }
    
    onSaveDocUrl(formatted);
    onClose();
  };

  return (
    <div id="gdoc-create-modal-overlay" className="fixed inset-0 z-[65] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fade-in">
      <div className="bg-[#0e0e11] border border-blue-500/30 w-full max-w-xl rounded-2xl shadow-2xl p-5 sm:p-6 space-y-5 text-zinc-100 relative">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-500/15 border border-blue-500/30 rounded-xl text-blue-400">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold font-display text-zinc-100">Создание Google Документа</h3>
              <p className="text-[10px] text-zinc-400 font-mono">Автоматическая привязка к задаче</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step 1: Open Google Doc */}
        <div className="space-y-2 p-3.5 bg-blue-950/20 border border-blue-500/20 rounded-xl">
          <span className="text-[10px] font-mono font-bold text-blue-400 uppercase tracking-wider block">
            Шаг 1: Создать документ в Google Docs
          </span>
          <p className="text-xs text-zinc-300">
            Нажмите кнопку ниже — мы автоматически скопируем название задачи <strong className="text-white">«{taskTitle}»</strong> в буфер и откроем редактор Google Docs.
          </p>
          <button
            type="button"
            onClick={handleOpenDocCreate}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer mt-2"
          >
            <ExternalLink className="w-4 h-4" />
            <span>Открыть Google Docs и скопировать название</span>
          </button>
          {copiedTitle && (
            <p className="text-[10px] text-emerald-400 font-mono text-center flex items-center justify-center gap-1">
              <Check className="w-3 h-3" /> Название задачи скопировано в буфер обмена!
            </p>
          )}
        </div>

        {/* Step 2: Copy AI Template */}
        <div className="space-y-2 p-3.5 bg-zinc-950 border border-zinc-850 rounded-xl">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> Шаг 2: Шаблон ТЗ к этой задаче
            </span>
            <button
              type="button"
              onClick={handleCopySpec}
              className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-emerald-400 border border-zinc-800 rounded-lg text-[10px] font-mono flex items-center gap-1 transition-all"
            >
              {copiedSpec ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedSpec ? 'Скопировано!' : 'Скопировать ТЗ'}</span>
            </button>
          </div>
          <pre className="p-2.5 bg-[#08080a] border border-zinc-900 rounded-lg text-[10px] font-mono text-zinc-400 max-h-28 overflow-y-auto whitespace-pre-wrap leading-relaxed select-all">
            {specTemplate}
          </pre>
        </div>

        {/* Step 3: Paste and Save Google Doc URL */}
        <form onSubmit={handleSave} className="space-y-2 pt-1 border-t border-zinc-850">
          <span className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider block">
            Шаг 3: Вставьте ссылку на созданный Google Doc
          </span>
          <div className="flex gap-2">
            <div className="relative flex-1">
              <input
                type="text"
                value={docUrlInput}
                onChange={(e) => setDocUrlInput(e.target.value)}
                placeholder="https://docs.google.com/document/d/.../edit"
                className="w-full pl-8 pr-3 py-2 bg-zinc-950 border border-zinc-800 focus:border-blue-500 rounded-xl text-xs text-zinc-100 placeholder-zinc-700 focus:outline-none"
              />
              <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-2.5" />
            </div>
            <button
              type="submit"
              disabled={!docUrlInput.trim()}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 disabled:text-zinc-600 text-black font-mono font-bold text-xs rounded-xl transition-all cursor-pointer shadow-md"
            >
              Сохранить
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
