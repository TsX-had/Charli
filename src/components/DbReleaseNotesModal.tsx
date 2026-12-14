import React, { useState } from 'react';
import { Database, AlertTriangle, Copy, Check, X, Terminal, Sparkles, ShieldAlert, ArrowRight, RefreshCw, FileCode } from 'lucide-react';
import { SQL_SCHEMA_INSTRUCTION, checkDatabaseVersion, CURRENT_DB_VERSION } from '../lib/db';
import { SupabaseConfig } from '../types';

interface DbReleaseNotesModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVersion: string | null;
  requiredVersion: string;
  config: SupabaseConfig | null;
  onOpenSupabaseConfig: () => void;
  onRecheckVersion: () => void;
}

export default function DbReleaseNotesModal({
  isOpen,
  onClose,
  currentVersion,
  requiredVersion,
  config,
  onOpenSupabaseConfig,
  onRecheckVersion
}: DbReleaseNotesModalProps) {
  const [copied, setCopied] = useState(false);
  const [showSqlPreview, setShowSqlPreview] = useState(false);
  const [rechecking, setRechecking] = useState(false);

  if (!isOpen) return null;

  const handleCopySql = () => {
    navigator.clipboard.writeText(SQL_SCHEMA_INSTRUCTION);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleRecheck = async () => {
    setRechecking(true);
    await onRecheckVersion();
    setRechecking(false);
  };

  return (
    <div 
      id="db-release-notes-modal-overlay"
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in overflow-y-auto"
      onClick={onClose}
    >
      <div 
        id="db-release-notes-modal-content"
        className="relative w-full max-w-2xl bg-zinc-950 border border-red-500/30 rounded-2xl shadow-2xl overflow-hidden my-auto text-zinc-100 flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Header */}
        <div className="bg-red-950/60 border-b border-red-500/30 p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-500/20 text-red-400 border border-red-500/30 rounded-xl shrink-0">
              <ShieldAlert className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-lg font-bold text-red-200">Требуется обновление структуры БД</h3>
                <span className="px-2 py-0.5 text-[10px] font-mono bg-red-500/20 text-red-300 border border-red-500/30 rounded-full font-semibold">
                  {requiredVersion}
                </span>
              </div>
              <p className="text-xs text-red-300/80 font-mono mt-0.5">
                Текущая версия в Supabase: <span className="text-red-100 font-bold">{currentVersion || 'не определена / старая'}</span>
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 text-sm text-zinc-300 custom-scrollbar">
          
          {/* Release Notes Overview Box */}
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
              <h4 className="font-semibold text-zinc-100 flex items-center gap-2 text-xs uppercase tracking-wider font-mono">
                <Sparkles className="w-4 h-4 text-red-400" />
                Что изменилось в версии {requiredVersion}
              </h4>
              <span className="text-[10px] text-zinc-500 font-mono">Release Changelog</span>
            </div>

            <ul className="space-y-2.5 text-xs">
              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-amber-500/10 text-amber-400 border border-amber-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Модуль «Команда, успеваемость и геймификация» (`v1.0.6`):</strong>
                  Добавлены таблицы `motivation_offers`, `motivation_media`, `employee_achievements`, `performance_metrics` для управления мотивационными вызовами, видео-обучением и Витриной бонусов.
                </div>
              </li>

              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Эстафетный хэндовер Наблюдателям (`after_task_completed_trigger`):</strong>
                  При завершении задачи система автоматически создаёт задачи на проверку («Проверить / Принять работу») для каждого Наблюдателя с наследованием описания, файлов и контекста.
                </div>
              </li>

              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Повторяющиеся задачи и расходы (`is_recurring`):</strong>
                  Добавлены поля регулярных повторений в таблицы `tasks` и `expenses` для автоматического переноса ежемесячных дел и регулярных выплат.
                </div>
              </li>

              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Строгая изоляция категории 'Семейные дела':</strong>
                  Правила RLS и фильтрации гарантируют доступ к личным и семейным задачам только их автору и исполнителю.
                </div>
              </li>

              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Системный контроль версий (`db_version`):</strong>
                  Внедрена автоматическая таблица отслеживания версии схемы PostgreSQL для защиты от рассогласований.
                </div>
              </li>

              <li className="flex items-start gap-2.5 text-zinc-300">
                <div className="p-1 rounded bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0 mt-0.5">
                  <Check className="w-3 h-3" />
                </div>
                <div>
                  <strong className="text-zinc-100 block">Кастомные платежные реквизиты:</strong>
                  Поддержка произвольных сумм, названий поставщиков услуг и статусов оплаты счетов.
                </div>
              </li>
            </ul>
          </div>

          {/* Quick Instructions Step by Step */}
          <div className="space-y-3">
            <h4 className="text-xs font-mono font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-2">
              <Terminal className="w-4 h-4 text-red-400" />
              Инструкция по обновлению в Supabase Dashboard
            </h4>
            <ol className="list-decimal list-inside space-y-2 text-xs text-zinc-400 font-mono bg-zinc-950 p-4 border border-zinc-900 rounded-xl">
              <li>Откройте панель управления <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-emerald-400 underline hover:text-emerald-300 font-sans">Supabase Dashboard</a>.</li>
              <li>Перейдите в раздел <strong>SQL Editor</strong> &rarr; <strong>New Query</strong>.</li>
              <li>Нажмите кнопку ниже <strong>«Скопировать SQL-скрипт»</strong> и вставьте его в редактор SQL.</li>
              <li>Нажмите <strong>Run</strong> (Запустить). После завершения вернитесь сюда и нажмите <strong>«Проверить снова»</strong>.</li>
            </ol>
          </div>

          {/* SQL Code Preview Toggle */}
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setShowSqlPreview(!showSqlPreview)}
              className="flex items-center gap-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors font-mono cursor-pointer"
            >
              <FileCode className="w-4 h-4 text-zinc-500" />
              {showSqlPreview ? 'Скрыть исходный SQL-скрипт' : 'Показать полный SQL-скрипт миграции'}
            </button>

            {showSqlPreview && (
              <div className="relative bg-zinc-950 border border-zinc-800 rounded-xl p-4 font-mono text-[11px] text-emerald-400 max-h-60 overflow-y-auto leading-relaxed custom-scrollbar">
                <pre className="whitespace-pre-wrap break-all">{SQL_SCHEMA_INSTRUCTION}</pre>
              </div>
            )}
          </div>

        </div>

        {/* Modal Actions Footer */}
        <div className="bg-zinc-900/80 border-t border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopySql}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs transition-all cursor-pointer shadow-lg ${
                copied 
                  ? 'bg-emerald-500 text-black border border-emerald-400 shadow-emerald-500/20' 
                  : 'bg-red-600 hover:bg-red-500 text-white border border-red-500/40 shadow-red-600/20'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Скопировано в буфер!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>Скопировать SQL-скрипт ({requiredVersion})</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={handleRecheck}
              disabled={rechecking}
              className="flex items-center gap-1.5 px-3 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-xl text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${rechecking ? 'animate-spin' : ''}`} />
              <span>{rechecking ? 'Проверка...' : 'Проверить снова'}</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSupabaseConfig();
              }}
              className="px-3.5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 rounded-xl text-xs font-medium transition-colors cursor-pointer"
            >
              Настройки Supabase
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
            >
              Закрыть
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
