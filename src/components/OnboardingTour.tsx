import React, { useState, useEffect } from 'react';
import { 
  Sparkles, 
  ChevronRight, 
  ChevronLeft, 
  X, 
  CheckCircle2, 
  Building2, 
  Users, 
  FolderKanban, 
  CheckSquare, 
  Calendar, 
  Receipt, 
  Bot, 
  RotateCcw,
  ShieldCheck,
  Zap
} from 'lucide-react';

export interface OnboardingStep {
  id: string;
  title: string;
  description: string;
  targetId?: string; // Optional element ID to highlight/scroll to
  icon: React.ReactNode;
  badge?: string;
}

interface OnboardingTourProps {
  isOpen: boolean;
  onClose: () => void;
  userRole?: string | null;
  currentEmployeeName?: string;
  onNavigateTab?: (tab: string) => void;
}

const STORAGE_KEY = 'charli_onboarding_completed_v1';

export function isOnboardingCompleted(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

export function setOnboardingCompleted(completed: boolean = true): void {
  try {
    if (completed) {
      localStorage.setItem(STORAGE_KEY, 'true');
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch (e) {
    console.error('Error saving onboarding state:', e);
  }
}

export const OnboardingTour: React.FC<OnboardingTourProps> = ({
  isOpen,
  onClose,
  userRole,
  currentEmployeeName,
  onNavigateTab
}) => {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  const isAdminOrOwner = userRole === 'owner' || userRole === 'admin' || userRole === 'Владелец' || userRole === 'Администратор';

  // Role-specific onboarding steps
  const steps: OnboardingStep[] = isAdminOrOwner ? [
    {
      id: 'welcome_admin',
      title: 'Добро пожаловать в Charli!',
      description: `Приветствуем${currentEmployeeName ? `, ${currentEmployeeName}` : ''}! Вы вошли с правами администратора/владельца. Charli — это корпоративная экосистема для управления проектами, задачами, сотрудниками и расходами. Давайте коротко познакомимся с возможностями!`,
      icon: <Sparkles className="w-8 h-8 text-emerald-400" />,
      badge: 'Руководителю'
    },
    {
      id: 'org_settings',
      title: 'Управление Организацией и Доступом',
      description: 'Вверху панели вы можете переключать текущую организацию или управлять настройками. Каждая организация изолирует свои задачи, проекты, финансовые отметки и базу сотрудников.',
      targetId: 'org-switcher-button',
      icon: <Building2 className="w-8 h-8 text-emerald-400" />,
      badge: 'Структура'
    },
    {
      id: 'employees_mgmt',
      title: 'Команда и Сотрудники',
      description: 'Добавляйте сотрудников, назначайте им роли и привязывайте Telegram ID для получения мгновенных уведомлений и работы с ИИ-ботом.',
      targetId: 'employees-mgmt-button',
      icon: <Users className="w-8 h-8 text-emerald-400" />,
      badge: 'Команда'
    },
    {
      id: 'projects_mgmt',
      title: 'Проекты и Документы',
      description: 'Создавайте проекты с бюджетами, дедлайнами и прикрепляйте сметы или ТЗ. Проекты объединяют задачи и финансовые расходы.',
      targetId: 'tab-projects',
      icon: <FolderKanban className="w-8 h-8 text-emerald-400" />,
      badge: 'Проекты'
    },
    {
      id: 'tasks_board',
      title: 'Канбан Доска и Назначение Задач',
      description: 'Создавайте задачи с приоритетами, дедлайнами и подзадачами. Назначайте исполнителей и следите за статусом выполнения на наглядной доске.',
      targetId: 'tab-tasks',
      icon: <CheckSquare className="w-8 h-8 text-emerald-400" />,
      badge: 'Задачи'
    },
    {
      id: 'expenses_finances',
      title: 'Финансовый Учет и Затраты',
      description: 'Фиксируйте расходы с категориями и прикреплением чеков, разносительный статус по смете и статусы компенсации сотрудникам.',
      targetId: 'tab-expenses',
      icon: <Receipt className="w-8 h-8 text-emerald-400" />,
      badge: 'Финансы'
    },
    {
      id: 'calendar_plans',
      title: 'Календарь и Напоминания',
      description: 'Планируйте ключевые события, привязывайте задачи и настраивайте напоминания по времени или гео-метке.',
      targetId: 'tab-calendar',
      icon: <Calendar className="w-8 h-8 text-emerald-400" />,
      badge: 'Календарь'
    },
    {
      id: 'ai_assistant',
      title: 'ИИ Голосовой Ассистент & N8N',
      description: 'Используйте ИИ-ассистента Charli для быстрого создания задач голосом или текстом, а также интегрируйте N8N агентов для автоматизации.',
      targetId: 'ai-assistant-left-trigger',
      icon: <Bot className="w-8 h-8 text-emerald-400" />,
      badge: 'Интеллект'
    }
  ] : [
    {
      id: 'welcome_emp',
      title: 'Добро пожаловать в Charli!',
      description: `Приветствуем${currentEmployeeName ? `, ${currentEmployeeName}` : ''}! Это рабочее пространство вашего проекта. Здесь вы сможете удобно отслеживать задачи, фиксировать расходы и вести календарь.`,
      icon: <Sparkles className="w-8 h-8 text-emerald-400" />,
      badge: 'Сотруднику'
    },
    {
      id: 'my_tasks',
      title: 'Мои Задачи и Доска',
      description: 'Следите за порученными вам задачами, меняйте их статус (Планы -> В работе -> Готово), добавляйте подзадачи и прикрепляйте файлы.',
      targetId: 'tab-tasks',
      icon: <CheckSquare className="w-8 h-8 text-emerald-400" />,
      badge: 'Задачи'
    },
    {
      id: 'add_task',
      title: 'Создание Новой Задачи',
      description: 'Нажмите кнопку "+ Новая задача" чтобы бысто поставить задачу себе или коллегам, указать дедлайн и привязать проект.',
      targetId: 'btn-add-task',
      icon: <Zap className="w-8 h-8 text-emerald-400" />,
      badge: 'Быстрый старт'
    },
    {
      id: 'calendar_schedule',
      title: 'Календарный План',
      description: 'Просматривайте встречи и важные даты, создавайте напоминания для себя по времени или локации.',
      targetId: 'tab-calendar',
      icon: <Calendar className="w-8 h-8 text-emerald-400" />,
      badge: 'Расписание'
    },
    {
      id: 'expenses_reporting',
      title: 'Учет Расходов и Чеков',
      description: 'Если вы совершили рабочую закупку, внесите расход, прикрепите фото чека и запросите компенсацию у компании.',
      targetId: 'tab-expenses',
      icon: <Receipt className="w-8 h-8 text-emerald-400" />,
      badge: 'Отчетность'
    },
    {
      id: 'ai_helper',
      title: 'ИИ Голосовой Помощник',
      description: 'Нажмите на плавающую зеленую кнопку ИИ в левом нижнем углу, чтобы надиктовать задачу или задать вопрос по проектам.',
      targetId: 'ai-assistant-left-trigger',
      icon: <Bot className="w-8 h-8 text-emerald-400" />,
      badge: 'ИИ Помощник'
    }
  ];

  const currentStep = steps[currentStepIndex] || steps[0];

  // Highlight effect or navigation trigger when step changes
  useEffect(() => {
    if (!isOpen || !currentStep) return;

    if (currentStep.targetId) {
      const elem = document.getElementById(currentStep.targetId);
      if (elem) {
        elem.scrollIntoView({ behavior: 'smooth', block: 'center' });
        elem.classList.add('ring-2', 'ring-emerald-400', 'ring-offset-2', 'ring-offset-zinc-950', 'transition-all');
        
        return () => {
          elem.classList.remove('ring-2', 'ring-emerald-400', 'ring-offset-2', 'ring-offset-zinc-950', 'transition-all');
        };
      }
    }
  }, [isOpen, currentStepIndex, currentStep]);

  if (!isOpen) return null;

  const handleNext = () => {
    if (currentStepIndex < steps.length - 1) {
      setCurrentStepIndex(prev => prev + 1);
    } else {
      handleComplete();
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      setCurrentStepIndex(prev => prev - 1);
    }
  };

  const handleComplete = () => {
    setOnboardingCompleted(true);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-zinc-950 border border-zinc-800 rounded-2xl p-6 shadow-2xl shadow-emerald-500/10 flex flex-col gap-6">
        
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-zinc-800/80 pb-4">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold tracking-wider uppercase bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              {currentStep.badge || 'Обучение'}
            </span>
            <span className="text-xs font-mono text-zinc-500">
              {currentStepIndex + 1} / {steps.length}
            </span>
          </div>

          <button
            onClick={handleComplete}
            className="text-zinc-400 hover:text-zinc-200 p-1.5 rounded-lg hover:bg-zinc-900 transition-colors text-xs font-mono flex items-center gap-1"
            title="Пропустить обучение"
          >
            <span>Пропустить</span>
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body Content */}
        <div className="flex flex-col gap-4 py-2">
          <div className="flex items-start gap-4">
            <div className="p-3 bg-zinc-900/80 border border-zinc-800 rounded-xl shrink-0 shadow-inner">
              {currentStep.icon}
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-bold text-zinc-100 tracking-tight">
                {currentStep.title}
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {currentStep.description}
              </p>
            </div>
          </div>
        </div>

        {/* Step Indicator Progress Dots */}
        <div className="flex items-center justify-center gap-1.5 py-1">
          {steps.map((s, idx) => (
            <button
              key={s.id}
              onClick={() => setCurrentStepIndex(idx)}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === currentStepIndex 
                  ? 'w-6 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.5)]' 
                  : 'w-1.5 bg-zinc-800 hover:bg-zinc-700'
              }`}
            />
          ))}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-zinc-800/80">
          <button
            onClick={handlePrev}
            disabled={currentStepIndex === 0}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium transition-all ${
              currentStepIndex === 0 
                ? 'opacity-0 pointer-events-none' 
                : 'text-zinc-400 hover:text-zinc-100 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800'
            }`}
          >
            <ChevronLeft className="w-4 h-4" />
            Назад
          </button>

          <button
            onClick={handleNext}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold font-mono uppercase tracking-wider text-zinc-950 bg-emerald-400 hover:bg-emerald-300 shadow-[0_0_15px_rgba(52,211,153,0.25)] transition-all transform active:scale-95"
          >
            {currentStepIndex === steps.length - 1 ? (
              <>
                <span>Завершить</span>
                <CheckCircle2 className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>Далее</span>
                <ChevronRight className="w-4 h-4" />
              </>
            )}
          </button>
        </div>

      </div>
    </div>
  );
};
