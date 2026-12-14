import React, { useState, useEffect } from 'react';
import { X, ClipboardList, UserCheck, AlertTriangle, CalendarRange, Link2, ShieldAlert, FolderMinus, Sparkles, Briefcase, Home, CreditCard, Coins, Paperclip, Trash2, UploadCloud, FileText, Globe, Plus, Eye, Repeat } from 'lucide-react';
import { Task, Employee, TaskPriority, TaskStatus, Attachment, Organization, Project } from '../types';
import FilePreviewModal from './FilePreviewModal';
import GoogleDocCreateModal from './GoogleDocCreateModal';

interface TaskFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (taskData: Omit<Task, 'id' | 'created_at'>) => void;
  editingTask: Task | null;
  employees: Employee[];
  allTasks: Task[];
  organizations?: Organization[];
  selectedOrgId?: string;
  projects?: Project[];
}

export default function TaskFormModal({ isOpen, onClose, onSubmit, editingTask, employees, allTasks, organizations = [], selectedOrgId = 'all', projects = [] }: TaskFormModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [dueDate, setDueDate] = useState('');
  const [googleDocUrl, setGoogleDocUrl] = useState('');
  const [parentId, setParentId] = useState('');
  const [docAccessLevel, setDocAccessLevel] = useState<'public' | 'restricted'>('public');
  const [organizationId, setOrganizationId] = useState('');
  const [projectId, setProjectId] = useState('');

  // Category and Bill parameters
  const [category, setCategory] = useState<'work' | 'family'>('work');
  const [isBillPayment, setIsBillPayment] = useState(false);
  const [billAmount, setBillAmount] = useState('');

  // New fields for bill_payment type
  const [taskType, setTaskType] = useState<'task' | 'bill_payment'>('task');
  const [amount, setAmount] = useState('');
  const [providerName, setProviderName] = useState('');
  const [price, setPrice] = useState('');

  // Recurring repetition state
  const [isRecurring, setIsRecurring] = useState(false);

  // Custom styled dropdown overlay states
  const [showAssigneeDropdown, setShowAssigneeDropdown] = useState(false);
  const [showParentDropdown, setShowParentDropdown] = useState(false);
  const [showPrivacyDropdown, setShowPrivacyDropdown] = useState(false);
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showProjectDropdown, setShowProjectDropdown] = useState(false);

  // File Upload states
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [dragActive, setDragActive] = useState(false);

  // Document Modal States
  const [showGoogleDocCreateModal, setShowGoogleDocCreateModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewFile, setPreviewFile] = useState<{ name: string; url: string; size?: string; content?: string } | null>(null);

  const prevIsOpenRef = React.useRef(false);
  const prevEditingTaskIdRef = React.useRef<string | null | undefined>(undefined);

  // Synchronize state strictly when modal opens or editingTask changes (avoids resetting user input during background re-renders)
  useEffect(() => {
    const isOpening = isOpen && !prevIsOpenRef.current;
    const isEditingTaskChanged = isOpen && editingTask?.id !== prevEditingTaskIdRef.current;

    if (isOpening || isEditingTaskChanged) {
      if (editingTask) {
        setTitle(editingTask.title || '');
        setDescription(editingTask.description || '');
        setAssignedTo(editingTask.assigned_to || employees[0]?.id || '');
        setStatus(editingTask.status || 'todo');
        setPriority(editingTask.priority || 'medium');
        setDueDate(editingTask.due_date || '');
        setGoogleDocUrl(editingTask.google_doc_url || '');
        setParentId(editingTask.parent_id || '');
        // Infer access level if document has restriction annotations
        setDocAccessLevel(editingTask.google_doc_url?.includes('restricted') ? 'restricted' : 'public');
        setCategory(editingTask.category || 'work');
        setOrganizationId(editingTask.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : (organizations[0]?.id || '')));
        setProjectId(editingTask.project_id || '');
        setAttachments(editingTask.attachments || []);
        
        const isBillType = editingTask.type === 'bill_payment' || editingTask.is_bill_payment || false;
        setIsBillPayment(isBillType);
        setTaskType(isBillType ? 'bill_payment' : 'task');
        
        const amtVal = editingTask.amount ? String(editingTask.amount) : editingTask.bill_amount ? String(editingTask.bill_amount) : '';
        setBillAmount(amtVal);
        setAmount(amtVal);
        setProviderName(editingTask.provider_name || '');
        setIsRecurring(Boolean(editingTask.is_recurring));
        const priceVal = editingTask.price !== undefined && editingTask.price !== null ? String(editingTask.price) : '';
        setPrice(priceVal);
      } else {
        // Defaults for new task
        setTitle('');
        setDescription('');
        setAssignedTo(employees[0]?.id || '');
        setStatus('todo');
        setPriority('medium');
        setGoogleDocUrl('');
        setParentId('');
        setDocAccessLevel('public');
        setCategory('work');
        setIsBillPayment(false);
        setBillAmount('');
        setTaskType('task');
        setAmount('');
        setProviderName('');
        setIsRecurring(false);
        setPrice('');
        const defaultOrg = selectedOrgId !== 'all' ? selectedOrgId : (organizations[0]?.id || '');
        setOrganizationId(defaultOrg);
        const availableProjs = projects.filter(p => !defaultOrg || p.organization_id === defaultOrg);
        setProjectId(availableProjs[0]?.id || '');
        setAttachments([]);
        // Set default due date to 3 days from now
        const threeDaysLater = new Date();
        threeDaysLater.setDate(threeDaysLater.getDate() + 3);
        setDueDate(threeDaysLater.toISOString().split('T')[0]);
      }
    }

    prevIsOpenRef.current = isOpen;
    prevEditingTaskIdRef.current = editingTask?.id || null;
  }, [isOpen, editingTask]);

  // Fallback default assignee only if empty and employee list loads
  useEffect(() => {
    if (isOpen && !assignedTo && employees.length > 0) {
      setAssignedTo(employees[0].id);
    }
  }, [isOpen, employees, assignedTo]);

  if (!isOpen) return null;

  // File drag & drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files);
      filesArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = (ev.target?.result as string) || '#';
          const isImg = file.type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(file.name);
          
          if (!isImg && file.size < 500000) {
            const textReader = new FileReader();
            textReader.onload = (tEv) => {
              const content = (tEv.target?.result as string) || '';
              setAttachments(prev => [...prev, {
                name: file.name,
                url: dataUrl,
                size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
                added_at: new Date().toISOString(),
                content,
                file_type: 'doc'
              }]);
            };
            textReader.readAsText(file);
          } else {
            setAttachments(prev => [...prev, {
              name: file.name,
              url: dataUrl,
              size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
              added_at: new Date().toISOString(),
              file_type: isImg ? 'image' : 'doc'
            }]);
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      filesArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = (ev.target?.result as string) || '#';
          const isImg = file.type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(file.name);

          if (!isImg && file.size < 500000) {
            const textReader = new FileReader();
            textReader.onload = (tEv) => {
              const content = (tEv.target?.result as string) || '';
              setAttachments(prev => [...prev, {
                name: file.name,
                url: dataUrl,
                size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
                added_at: new Date().toISOString(),
                content,
                file_type: 'doc'
              }]);
            };
            textReader.readAsText(file);
          } else {
            setAttachments(prev => [...prev, {
              name: file.name,
              url: dataUrl,
              size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
              added_at: new Date().toISOString(),
              file_type: isImg ? 'image' : 'doc'
            }]);
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleDeleteAttachment = (idx: number) => {
    setAttachments(prev => prev.filter((_, i) => i !== idx));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const matchedProject = projects.find(p => p.id === projectId);
    const currentType = taskType;
    onSubmit({
      title: title.trim(),
      description: description.trim(),
      assigned_to: assignedTo,
      status,
      priority,
      due_date: dueDate || new Date().toISOString().split('T')[0],
      is_personal: false,
      google_doc_url: googleDocUrl.trim() || undefined,
      parent_id: parentId || undefined,
      category,
      type: currentType,
      amount: currentType === 'bill_payment' ? Number(amount) || undefined : undefined,
      provider_name: currentType === 'bill_payment' ? providerName.trim() || undefined : undefined,
      is_bill_payment: currentType === 'bill_payment',
      bill_amount: currentType === 'bill_payment' ? Number(amount) || undefined : undefined,
      bill_status: currentType === 'bill_payment' ? (editingTask?.bill_status || 'unpaid') : undefined,
      organization_id: organizationId || undefined,
      project_id: projectId || undefined,
      project_name: matchedProject ? matchedProject.name : undefined,
      attachments,
      is_recurring: isRecurring,
      recurrence_pattern: isRecurring ? 'monthly' : undefined,
      price: price.trim() !== '' && !isNaN(Number(price)) ? Number(price) : undefined
    });
    onClose();
  };

  // Filter tasks that can be parent tasks (exclude current editing task to avoid circular dependency)
  const availableParentTasks = allTasks.filter(t => !editingTask || t.id !== editingTask.id);

  return (
    <div id="task-form-modal" className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/85 backdrop-blur-md animate-fade-in overflow-y-auto">
      <div className="relative w-full max-w-xl max-h-[92dvh] sm:max-h-[85vh] flex flex-col bg-brand-card border border-zinc-850 hover:border-emerald-500/10 rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden transition-all duration-300 my-0 sm:my-auto">
        
        {/* Decorative dynamic top indicator */}
        <div className="absolute top-0 left-0 right-0 h-[3px] bg-emerald-500 z-30" />

        {/* Header - Sticky at top */}
        <div className="sticky top-0 z-30 flex items-center justify-between px-4 py-3 sm:px-6 sm:py-4 border-b border-zinc-900 bg-zinc-950/95 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-xl border border-emerald-500/20 shrink-0">
              <ClipboardList className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-display font-bold text-zinc-100 uppercase tracking-wide truncate">
                {editingTask ? 'Изменить параметры' : 'Новое поручение'}
              </h3>
              <p className="text-[10px] text-zinc-500 font-mono truncate">Создание и редактирование задачи</p>
            </div>
          </div>
          <button 
            id="close-task-form-btn"
            type="button"
            onClick={onClose}
            className="p-2 min-w-[44px] min-h-[44px] flex items-center justify-center bg-zinc-900/80 text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 rounded-xl border border-zinc-800 transition-colors cursor-pointer shrink-0"
            title="Закрыть"
          >
            <X className="w-5 h-5 text-zinc-200" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-4 sm:p-6 space-y-4 flex-1 overflow-y-auto">
          {/* Organization & Project Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Organization Selection (only if no specific organization is currently selected on the main board) */}
            {(!selectedOrgId || selectedOrgId === 'all') && organizations.length > 0 && (
              <div>
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-emerald-400" /> Организация *
                </label>
                <div className="relative">
                  <button
                    id="task-org-select-btn"
                    type="button"
                    onClick={() => {
                      setShowOrgDropdown(!showOrgDropdown);
                      setShowProjectDropdown(false);
                      setShowAssigneeDropdown(false);
                      setShowParentDropdown(false);
                      setShowPrivacyDropdown(false);
                    }}
                    className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 text-xs font-semibold text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer"
                  >
                    <span className="truncate">
                      {organizations.find(org => org.id === organizationId)?.name || 'Выберите организацию'}
                    </span>
                    <svg className={`w-4 h-4 text-zinc-600 transition-transform ${showOrgDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {showOrgDropdown && (
                    <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                      {organizations.map((org) => (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => {
                            setOrganizationId(org.id);
                            setShowOrgDropdown(false);
                            // Auto reset project if not belonging to new org
                            const filteredP = projects.filter(p => p.organization_id === org.id);
                            if (filteredP.length > 0) setProjectId(filteredP[0].id);
                            else setProjectId('');
                          }}
                          className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                            organizationId === org.id 
                              ? 'bg-zinc-900 text-emerald-400 font-bold' 
                              : 'text-zinc-300 hover:bg-zinc-950'
                          }`}
                        >
                          {org.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Project Selection */}
            {projects.length > 0 && (
              <div className={(!selectedOrgId || selectedOrgId === 'all') && organizations.length > 0 ? '' : 'sm:col-span-2'}>
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <FolderMinus className="w-3.5 h-3.5 text-amber-400" /> Проект (Контекст)
                </label>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowProjectDropdown(!showProjectDropdown);
                      setShowOrgDropdown(false);
                      setShowAssigneeDropdown(false);
                      setShowParentDropdown(false);
                      setShowPrivacyDropdown(false);
                    }}
                    className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 text-xs font-semibold text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer"
                  >
                    <div className="flex items-center gap-2 truncate">
                      {projectId && projects.find(p => p.id === projectId) ? (
                        <>
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: projects.find(p => p.id === projectId)?.color || '#3b82f6' }}
                          />
                          <span className="truncate">{projects.find(p => p.id === projectId)?.name}</span>
                        </>
                      ) : (
                        <span className="text-zinc-500">Без привязки к проекту</span>
                      )}
                    </div>
                    <svg className={`w-4 h-4 text-zinc-600 transition-transform ${showProjectDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>

                  {showProjectDropdown && (
                    <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setProjectId('');
                          setShowProjectDropdown(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                          !projectId ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                        }`}
                      >
                        Без проекта
                      </button>
                      {projects
                        .filter(p => !organizationId || p.organization_id === organizationId)
                        .map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => {
                              setProjectId(p.id);
                              setShowProjectDropdown(false);
                            }}
                            className={`w-full text-left px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 ${
                              projectId === p.id 
                                ? 'bg-zinc-900 text-emerald-400 font-bold' 
                                : 'text-zinc-300 hover:bg-zinc-950'
                            }`}
                          >
                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: p.color || '#3b82f6' }} />
                            <span className="truncate">{p.name}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Title */}
          <div>
            <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
              Название задачи *
            </label>
            <input
              id="task-title-input"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Например, Подготовить отчет по рекламной кампании"
              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-100 placeholder-zinc-700 focus:outline-none transition-colors text-xs font-semibold"
            />
          </div>

          {/* Description */}
          <div>
            <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
              Техническое описание и требования
            </label>
            <textarea
              id="task-desc-input"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Детальный разбор задачи, цели, необходимые ресурсы и ссылки..."
              rows={3}
              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-100 placeholder-zinc-700 focus:outline-none transition-colors text-xs leading-relaxed resize-none font-medium"
            />
          </div>

          {/* Row 1: Assignee & Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-emerald-400" /> Исполнитель
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowAssigneeDropdown(!showAssigneeDropdown);
                    setShowParentDropdown(false);
                    setShowPrivacyDropdown(false);
                  }}
                  className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 text-xs font-semibold text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer"
                >
                  <span className="truncate">
                    {employees.find(e => e.id === assignedTo)
                      ? `${employees.find(e => e.id === assignedTo)?.full_name} (@${employees.find(e => e.id === assignedTo)?.tg_username})`
                      : 'Не назначена'}
                  </span>
                  <svg className={`w-4 h-4 text-zinc-600 transition-transform ${showAssigneeDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {showAssigneeDropdown && (
                  <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAssignedTo('');
                        setShowAssigneeDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                        assignedTo === '' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                      }`}
                    >
                      Не назначена
                    </button>
                    {employees.map((emp) => (
                      <button
                        key={emp.id}
                        type="button"
                        onClick={() => {
                          setAssignedTo(emp.id);
                          setShowAssigneeDropdown(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                          assignedTo === emp.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                        }`}
                      >
                        {emp.full_name} (@{emp.tg_username})
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarRange className="w-3.5 h-3.5 text-emerald-400" /> Срок сдачи
                </label>
                <span className="text-[9px] font-mono text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                  Исполнитель может установить сам
                </span>
              </div>
              <input
                id="task-date-input"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full px-4 py-2 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 focus:outline-none transition-colors text-xs font-mono font-semibold cursor-pointer mb-2"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 1);
                    setDueDate(d.toISOString().split('T')[0]);
                  }}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded-lg border border-zinc-850 transition-all cursor-pointer"
                >
                  +1 день
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 3);
                    setDueDate(d.toISOString().split('T')[0]);
                  }}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded-lg border border-zinc-850 transition-all cursor-pointer"
                >
                  +3 дня
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const d = new Date();
                    d.setDate(d.getDate() + 7);
                    setDueDate(d.toISOString().split('T')[0]);
                  }}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded-lg border border-zinc-850 transition-all cursor-pointer"
                >
                  +1 неделя
                </button>
                <button
                  type="button"
                  onClick={() => setDueDate('')}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-amber-400 hover:text-amber-300 text-[10px] font-mono rounded-lg border border-zinc-850 transition-all cursor-pointer ml-auto"
                >
                  На выбор исполнителя
                </button>
              </div>
            </div>
          </div>

          {/* Row 2: Status & Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {editingTask ? (
              <>
                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
                    Текущий статус
                  </label>
                  <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-xl">
                    {(['todo', 'in_progress', 'done'] as TaskStatus[]).map((s) => (
                      <button
                        id={`status-select-btn-${s}`}
                        key={s}
                        type="button"
                        onClick={() => setStatus(s)}
                        className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          status === s
                            ? 'bg-zinc-900 text-emerald-400 border border-zinc-800'
                            : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        {s === 'todo' ? 'План' : s === 'in_progress' ? 'Работа' : 'Готово'}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-emerald-400" /> Приоритет выполнения
                  </label>
                  <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-xl">
                    {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => (
                      <button
                        id={`priority-select-btn-${p}`}
                        key={p}
                        type="button"
                        onClick={() => setPriority(p)}
                        className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                          priority === p
                            ? p === 'high'
                              ? 'bg-rose-950/30 border border-rose-500/30 text-rose-400'
                              : p === 'medium'
                              ? 'bg-amber-950/30 border border-amber-500/30 text-amber-400'
                              : 'bg-zinc-900 border border-zinc-800 text-zinc-400'
                            : 'text-zinc-500 hover:text-zinc-350'
                        }`}
                      >
                        {p === 'high' ? 'Крит.' : p === 'medium' ? 'Приор.' : 'Обычн.'}
                      </button>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="col-span-1 sm:col-span-2">
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-emerald-400" /> Приоритет выполнения
                </label>
                <div className="grid grid-cols-3 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-xl">
                  {(['low', 'medium', 'high'] as TaskPriority[]).map((p) => (
                    <button
                      id={`priority-select-btn-${p}`}
                      key={p}
                      type="button"
                      onClick={() => setPriority(p)}
                      className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer ${
                        priority === p
                          ? p === 'high'
                            ? 'bg-rose-950/30 border border-rose-500/30 text-rose-400'
                            : p === 'medium'
                            ? 'bg-amber-950/30 border border-amber-500/30 text-amber-400'
                            : 'bg-zinc-900 border border-zinc-800 text-zinc-400'
                          : 'text-zinc-500 hover:text-zinc-350'
                      }`}
                    >
                      {p === 'high' ? 'Крит.' : p === 'medium' ? 'Приор.' : 'Обычн.'}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Category & Bill Payments Section */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-zinc-900/40">
            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Briefcase className="w-3.5 h-3.5 text-emerald-400" /> Категория дела
              </label>
              <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-xl">
                <button
                  type="button"
                  id="category-work-btn"
                  onClick={() => setCategory('work')}
                  className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    category === 'work'
                      ? 'bg-zinc-900 text-emerald-400 border border-zinc-800'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Briefcase className="w-3 h-3" />
                  <span>Работа</span>
                </button>
                <button
                  type="button"
                  id="category-family-btn"
                  onClick={() => setCategory('family')}
                  className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    category === 'family'
                      ? 'bg-zinc-900 text-emerald-400 border border-zinc-800'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Home className="w-3 h-3" />
                  <span>Семейное</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-emerald-400" /> Тип поручения
              </label>
              <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-xl">
                <button
                  type="button"
                  id="task-type-regular-btn"
                  onClick={() => setTaskType('task')}
                  className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    taskType === 'task'
                      ? 'bg-zinc-900 text-emerald-400 border border-zinc-800'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <ClipboardList className="w-3 h-3" />
                  <span>Задача</span>
                </button>
                <button
                  type="button"
                  id="task-type-bill-btn"
                  onClick={() => setTaskType('bill_payment')}
                  className={`py-1.5 rounded-lg text-[10px] font-mono font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center justify-center gap-1 ${
                    taskType === 'bill_payment'
                      ? 'bg-zinc-900 text-emerald-400 border border-zinc-800'
                      : 'text-zinc-500 hover:text-zinc-300'
                  }`}
                >
                  <Coins className="w-3 h-3" />
                  <span>Оплата счета</span>
                </button>
              </div>
            </div>
          </div>

          {/* Bill details if active */}
          {taskType === 'bill_payment' && (
            <div className="p-3.5 bg-emerald-950/5 border border-emerald-500/10 rounded-2xl flex flex-col gap-2.5 animate-fade-in">
              <div className="flex items-center gap-2.5">
                <Coins className="w-4 h-4 text-emerald-400" />
                <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wide">Параметры платежа</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[9px] font-mono font-bold text-zinc-500 uppercase tracking-wider mb-1">Сумма к оплате (BYN) *</label>
                  <input
                    id="bill-amount-input"
                    type="number"
                    required={taskType === 'bill_payment'}
                    value={amount}
                    onChange={(e) => {
                      setAmount(e.target.value);
                      setBillAmount(e.target.value); // Sync legacy field
                    }}
                    placeholder="Например, 5000"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-lg text-zinc-200 placeholder-zinc-850 text-xs focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[9px] font-mono font-bold text-zinc-500 uppercase tracking-wider mb-1">Получатель / Провайдер *</label>
                  <input
                    id="bill-provider-input"
                    type="text"
                    required={taskType === 'bill_payment'}
                    value={providerName}
                    onChange={(e) => setProviderName(e.target.value)}
                    placeholder="Например, Мосэнергосбыт"
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-lg text-zinc-200 placeholder-zinc-850 text-xs focus:outline-none"
                  />
                </div>
              </div>
              <p className="text-[9px] text-zinc-500 italic leading-relaxed">
                * Этот счет будет отображаться со специальной меткой в общем списке и в разделе аналитики платежей.
              </p>
            </div>
          )}

          {/* Unit Economics / Task Valuation */}
          <div className="pt-2 border-t border-zinc-900/60">
            <div className="p-3.5 bg-zinc-950/80 border border-zinc-900/90 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <label htmlFor="task-price-input" className="text-[10px] font-mono font-bold text-zinc-300 uppercase tracking-wider flex items-center gap-1.5 cursor-pointer">
                  <Coins className="w-3.5 h-3.5 text-amber-400" /> Стоимость / Оценка (BYN)
                </label>
                <span className="text-[9px] font-mono text-amber-400/90 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                  Юнит-экономика
                </span>
              </div>
              <div className="relative">
                <input
                  id="task-price-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="0.00"
                  className="w-full pl-3 pr-14 py-2 bg-zinc-900/80 border border-zinc-800 focus:border-amber-500/70 rounded-xl text-zinc-100 placeholder-zinc-700 focus:outline-none transition-colors text-xs font-mono font-semibold"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-zinc-500 pointer-events-none">
                  BYN
                </span>
              </div>
              <p className="text-[9px] text-zinc-500 leading-tight">
                Необязательное поле. Учитывается в смете и расчете финансовой маржинальности проекта.
              </p>
            </div>
          </div>

          {/* Recurring Monthly Toggle */}
          <div className="pt-2 border-t border-zinc-900/60">
            <label 
              id="task-recurring-toggle-label"
              className="flex items-center gap-3 p-3 bg-zinc-950/80 border border-zinc-900 hover:border-emerald-500/30 rounded-xl cursor-pointer transition-all group"
            >
              <input
                id="task-recurring-checkbox"
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="w-4 h-4 rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/20 focus:ring-offset-0 cursor-pointer accent-emerald-500"
              />
              <div className="flex items-center gap-2.5">
                <div className={`p-1.5 rounded-lg border transition-colors ${isRecurring ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-zinc-900 text-zinc-500 border-zinc-800'}`}>
                  <Repeat className="w-3.5 h-3.5" />
                </div>
                <div>
                  <span className="text-xs font-semibold text-zinc-200 block group-hover:text-emerald-400 transition-colors">
                    Повторять каждый месяц
                  </span>
                  <span className="text-[10px] text-zinc-500 font-mono block">
                    {isRecurring ? 'Регулярная задача (автоматический перенос)' : 'Однократная задача без повторений'}
                  </span>
                </div>
              </div>
            </label>
          </div>

          {/* New Field 1: Parent Task (Subtask Hierarchy) */}
          <div className="pt-2 border-t border-zinc-900/60">
            <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <FolderMinus className="w-3.5 h-3.5 text-emerald-400" /> Привязать к родительской задаче (Субзадача)
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowParentDropdown(!showParentDropdown);
                  setShowAssigneeDropdown(false);
                  setShowPrivacyDropdown(false);
                }}
                className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 text-xs font-semibold text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer"
              >
                <span className="truncate">
                  {availableParentTasks.find(t => t.id === parentId)
                    ? `[${availableParentTasks.find(t => t.id === parentId)?.status.toUpperCase()}] ${availableParentTasks.find(t => t.id === parentId)?.title}`
                    : 'Сделать главной самостоятельной задачей'}
                </span>
                <svg className={`w-4 h-4 text-zinc-600 transition-transform ${showParentDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>

              {showParentDropdown && (
                <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setParentId('');
                      setShowParentDropdown(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                      parentId === '' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                    }`}
                  >
                    Сделать главной самостоятельной задачей
                  </button>
                  {availableParentTasks.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setParentId(t.id);
                        setShowParentDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                        parentId === t.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                      }`}
                    >
                      [{t.status.toUpperCase()}] {t.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* New Field 2: Google Doc URL & Privacy Access Restrictions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-900/60">
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-emerald-400" /> Ссылка на Google-документ
                </label>
                <button
                  type="button"
                  onClick={() => setShowGoogleDocCreateModal(true)}
                  className="px-2 py-0.5 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 rounded text-[9px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>Создать</span>
                </button>
              </div>
              <input
                id="task-gdoc-input"
                type="url"
                value={googleDocUrl}
                onChange={(e) => setGoogleDocUrl(e.target.value)}
                placeholder="https://docs.google.com/..."
                className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 placeholder-zinc-700 focus:outline-none transition-colors text-xs font-mono"
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-emerald-400" /> Права доступа к документу
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setShowPrivacyDropdown(!showPrivacyDropdown);
                    setShowAssigneeDropdown(false);
                    setShowParentDropdown(false);
                  }}
                  className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded-xl text-zinc-200 text-xs font-semibold text-left flex items-center justify-between hover:border-zinc-800 transition-all cursor-pointer"
                >
                  <span className="truncate">
                    {docAccessLevel === 'public' ? 'Общедоступный в организации' : 'Ограниченный доступ'}
                  </span>
                  <svg className={`w-4 h-4 text-zinc-600 transition-transform ${showPrivacyDropdown ? 'rotate-180' : ''}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="6 9 12 15 18 9" />
                  </svg>
                </button>

                {showPrivacyDropdown && (
                  <div className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setDocAccessLevel('public');
                        if (googleDocUrl.includes('restricted=true')) {
                          setGoogleDocUrl(prev => prev.replace(/[?&]restricted=true/, ''));
                        }
                        setShowPrivacyDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                        docAccessLevel === 'public' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                      }`}
                    >
                      Общедоступный в организации
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDocAccessLevel('restricted');
                        if (googleDocUrl && !googleDocUrl.includes('?restricted=true')) {
                          setGoogleDocUrl(prev => prev + (prev.includes('?') ? '&' : '?') + 'restricted=true');
                        }
                        setShowPrivacyDropdown(false);
                      }}
                      className={`w-full text-left px-3 py-1.5 rounded text-xs transition-all ${
                        docAccessLevel === 'restricted' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                      }`}
                    >
                      Ограниченный доступ
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Privacy Note Block explicitly addressing document safety remarks */}
          {docAccessLevel === 'restricted' && (
            <div className="p-3 bg-rose-950/20 border border-rose-500/10 rounded-2xl flex gap-2.5 items-start">
              <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="text-[10px] font-mono font-bold text-rose-400 uppercase tracking-wide">Ограниченный доступ к информации</p>
                <p className="text-[10px] text-zinc-500 mt-0.5 leading-relaxed">
                  Внимание: Участники организации, которые не назначены на данное поручение, не смогут просматривать вложенный документ. Права безопасности будут автоматически применены при верификации.
                </p>
              </div>
            </div>
          )}

          {/* File Attachments Upload Zone */}
          <div className="pt-2 border-t border-zinc-900/60">
            <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Paperclip className="w-3.5 h-3.5 text-emerald-400" /> Прикрепленные файлы
            </label>
            
            <div className="space-y-3">
              {/* Drag and drop block */}
              <div
                onDragEnter={handleDrag}
                onDragOver={handleDrag}
                onDragLeave={handleDrag}
                onDrop={handleDrop}
                className={`relative py-6 border border-dashed rounded-xl flex flex-col items-center justify-center text-center p-4 transition-all cursor-pointer ${
                  dragActive 
                    ? 'border-emerald-500 bg-emerald-500/5' 
                    : 'border-zinc-900 hover:border-zinc-800 bg-zinc-950/40'
                }`}
              >
                <input
                  id="task-file-upload"
                  type="file"
                  multiple
                  onChange={handleFileChange}
                  className="hidden"
                />
                <label 
                  htmlFor="task-file-upload" 
                  className="cursor-pointer flex flex-col items-center group w-full h-full"
                >
                  <UploadCloud className="w-8 h-8 text-zinc-600 group-hover:text-emerald-400 transition-colors mb-2" />
                  <span className="text-xs font-semibold text-zinc-300 group-hover:text-emerald-300 transition-colors">
                    Выберите файлы или перетащите их сюда
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500 uppercase mt-1">
                    Поддерживаются любые файлы до 50MB
                  </span>
                </label>
              </div>

              {/* Attachments List */}
              {attachments.length > 0 && (
                <div className="space-y-2 max-h-32 overflow-y-auto">
                  {attachments.map((attach, idx) => (
                    <div 
                      key={idx}
                      className="flex items-center justify-between p-2 bg-zinc-950 border border-zinc-900/60 rounded-xl"
                    >
                      <div className="flex items-center gap-2.5 truncate max-w-[70%]">
                        <FileText className="w-4 h-4 text-emerald-500 shrink-0" />
                        <div className="truncate">
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewFile({
                                name: attach.name,
                                url: attach.url,
                                size: attach.size,
                                content: (attach as any).content
                              });
                              setShowPreviewModal(true);
                            }}
                            className="text-xs font-semibold text-zinc-300 hover:text-emerald-400 truncate text-left cursor-pointer"
                          >
                            {attach.name}
                          </button>
                          {attach.size && <p className="text-[9px] font-mono text-zinc-500">{attach.size}</p>}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewFile({
                              name: attach.name,
                              url: attach.url,
                              size: attach.size,
                              content: (attach as any).content
                            });
                            setShowPreviewModal(true);
                          }}
                          className="px-2 py-1 bg-zinc-900 hover:bg-zinc-850 text-emerald-400 border border-zinc-800 rounded-lg text-[10px] font-mono flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Просмотр</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteAttachment(idx)}
                          className="p-1.5 hover:bg-zinc-900 text-rose-500 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-900 mt-6">
            <button
              id="cancel-task-btn"
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-zinc-950 hover:bg-zinc-900 border border-zinc-900 hover:border-zinc-800 text-zinc-400 hover:text-zinc-200 rounded-xl text-xs font-mono font-bold uppercase transition-all cursor-pointer"
            >
              Отмена
            </button>
            <button
              id="save-task-btn"
              type="submit"
              className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-black rounded-xl text-xs font-mono font-bold uppercase shadow-lg shadow-emerald-500/10 hover:shadow-emerald-500/20 transition-all flex items-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{editingTask ? 'Применить изменения' : 'Создать задачу'}</span>
            </button>
          </div>
        </form>

      </div>

      {/* File Preview Modal */}
      {previewFile && (
        <FilePreviewModal
          isOpen={showPreviewModal}
          onClose={() => {
            setShowPreviewModal(false);
            setPreviewFile(null);
          }}
          file={previewFile}
        />
      )}

      {/* Google Doc Create Modal */}
      <GoogleDocCreateModal
        isOpen={showGoogleDocCreateModal}
        onClose={() => setShowGoogleDocCreateModal(false)}
        taskTitle={title || 'Новая задача'}
        taskDescription={description}
        currentDocUrl={googleDocUrl}
        onSaveDocUrl={(url) => setGoogleDocUrl(url)}
      />
    </div>
  );
}
