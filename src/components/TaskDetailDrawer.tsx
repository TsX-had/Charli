import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, 
  FileText, 
  Paperclip, 
  Eye, 
  Send, 
  Sparkles, 
  Plus, 
  Trash2, 
  ChevronLeft, 
  Link2, 
  Terminal, 
  Briefcase,
  User,
  Calendar,
  AlertTriangle,
  ArrowRight,
  Globe,
  CornerDownRight,
  UserCheck,
  CheckCircle,
  Circle,
  CheckCircle2,
  HelpCircle,
  FolderMinus,
  CheckSquare,
  ArrowRightLeft,
  UserPlus,
  Coins
} from 'lucide-react';
import { Task, Employee, TaskStatus, TaskPriority, Attachment, TaskWatcher, Organization, ChecklistItem, SupabaseConfig } from '../types';
import SubtaskTree from './SubtaskTree';
import FilePreviewModal from './FilePreviewModal';
import GoogleDocCreateModal from './GoogleDocCreateModal';
import { notifyTaskHandoff } from '../lib/telegramNotifications';
import { 
  fetchTaskWatchers, 
  addTaskWatcher, 
  deleteTaskWatcher, 
  addTaskToDB, 
  updateTaskInDB,
  createObserverReviewTasksForCompletedTask,
  showAppNotification
} from '../lib/db';

interface TaskDetailDrawerProps {
  isOpen: boolean;
  task: Task | null;
  employees: Employee[];
  organizations: Organization[];
  allTasks: Task[];
  onClose: () => void;
  onUpdateTask: (updatedTask: Task) => void;
  onSelectTask: (task: Task) => void;
  currentEmployeeId: string;
  config: SupabaseConfig | null;
}

export default function TaskDetailDrawer({
  isOpen,
  task,
  employees,
  organizations,
  allTasks,
  onClose,
  onUpdateTask,
  onSelectTask,
  currentEmployeeId,
  config
}: TaskDetailDrawerProps) {
  
  // Drawer Tab state for mobile: 'props' (Properties) | 'chat' (AI chat)
  const [activeMobileTab, setActiveMobileTab] = useState<'props' | 'chat'>('props');

  // Local Task Fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>('todo');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [assignedTo, setAssignedTo] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [orgId, setOrgId] = useState('');
  const [googleDocUrl, setGoogleDocUrl] = useState('');
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  
  // Category and Bill parameters
  const [category, setCategory] = useState<'work' | 'family'>('work');
  const [isBillPayment, setIsBillPayment] = useState(false);
  const [billAmount, setBillAmount] = useState('');
  
  // New taskType, amount, and providerName states
  const [taskType, setTaskType] = useState<'task' | 'bill_payment'>('task');
  const [amount, setAmount] = useState('');
  const [providerName, setProviderName] = useState('');
  const [price, setPrice] = useState('');

  // Checklist states
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [newChecklistItemTitle, setNewChecklistItemTitle] = useState('');

  // Dynamic Watchers state
  const [watchers, setWatchers] = useState<TaskWatcher[]>([]);
  
  // New subtask state
  const [showAddSubtask, setShowAddSubtask] = useState(false);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [newSubtaskDesc, setNewSubtaskDesc] = useState('');
  
  // New attachment state
  const [newAttachName, setNewAttachName] = useState('');
  const [newAttachUrl, setNewAttachUrl] = useState('');
  const [dragActive, setDragActive] = useState(false);

  // Dropdown overlay states for custom selectors
  const [showAssigneeDropdown, setShowAssigneeDropdown] = useState(false);
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [showPriorityDropdown, setShowPriorityDropdown] = useState(false);

  // File Preview and Google Doc Create Modal states
  const [showGoogleDocCreateModal, setShowGoogleDocCreateModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewFile, setPreviewFile] = useState<{ name: string; url: string; size?: string; content?: string } | null>(null);

  // Handoff / Pass Task Modal state
  const [isHandoffModalOpen, setIsHandoffModalOpen] = useState(false);
  const [handoffTargetEmpId, setHandoffTargetEmpId] = useState('');
  const [handoffType, setHandoffType] = useState<'check' | 'continue' | 'approval' | 'reassign'>('check');
  const [handoffNote, setHandoffNote] = useState('');

  // AI Chat state & Attached files for AI analysis
  const [chatInput, setChatInput] = useState('');
  const [chatMessages, setChatMessages] = useState<{ role: 'user' | 'assistant'; text: string; timestamp: Date }[]>([]);
  const [chatAttachedFiles, setChatAttachedFiles] = useState<{ name: string; size: string; content: string }[]>([]);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);

  // Load Task values when task changes
  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description);
      setStatus(task.status);
      setPriority(task.priority);
      setAssignedTo(task.assigned_to);
      setDueDate(task.due_date || '');
      setOrgId(task.organization_id || '');
      setGoogleDocUrl(task.google_doc_url || '');
      setAttachments(task.attachments || []);
      setChecklist(task.checklist || []);
      setCategory(task.category || 'work');
      
      const isBillType = task.type === 'bill_payment' || task.is_bill_payment || false;
      setIsBillPayment(isBillType);
      setTaskType(isBillType ? 'bill_payment' : 'task');
      
      const amtVal = task.amount ? String(task.amount) : task.bill_amount ? String(task.bill_amount) : '';
      setBillAmount(amtVal);
      setAmount(amtVal);
      setProviderName(task.provider_name || '');
      setPrice(task.price !== undefined && task.price !== null ? String(task.price) : '');
      
      // Load watchers
      const loadWatchers = async () => {
        const list = await fetchTaskWatchers(config, task.id);
        setWatchers(list);
      };
      loadWatchers();

      // Reset Chat for a new task
      setChatMessages([
        { 
          role: 'assistant', 
          text: `Привет! Я терминал N8N Агента по задаче «${task.title}». Напишите запрос, и я передам его в сценарий N8N.`, 
          timestamp: new Date() 
        }
      ]);
    }
  }, [task, isOpen]);

  // Scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  if (!isOpen || !task) return null;

  // Find Parent Task if it exists
  const parentTask = allTasks.find(t => t.id === task.parent_id);

  // Find Subtasks (Children)
  const subtasks = allTasks.filter(t => t.parent_id === task.id);

  // Access control check for documents/files (hidden by default except to watchers, executors, admins, creators)
  const currentEmp = employees.find(e => e.id === currentEmployeeId);
  const isAdmin = currentEmp?.role === 'admin';
  const isExecutor = task.assigned_to === currentEmployeeId;
  const isWatcher = watchers.some(w => w.profile_id === currentEmployeeId) || task.created_by === currentEmployeeId || task.assigned_to === currentEmployeeId;
  const isCreator = task.created_by === currentEmployeeId;
  const hasDocumentAccess = isAdmin || isExecutor || isWatcher || isCreator;

  // Save properties handler helper
  const handleUpdateProperty = async (fields: Partial<Task>) => {
    const updated = await updateTaskInDB(config, task.id, fields);
    if (updated) {
      onUpdateTask(updated);
      if (fields.status === 'done') {
        const reviewTasks = await createObserverReviewTasksForCompletedTask(config, updated, currentEmployeeId);
        for (const rt of reviewTasks) {
          onUpdateTask(rt);
        }
      }
    }
  };

  // Handoff task to another team member
  const handleConfirmHandoff = async () => {
    if (!task || !handoffTargetEmpId) return;

    const targetEmp = employees.find(e => e.id === handoffTargetEmpId);
    if (!targetEmp) return;

    const currentEmp = employees.find(e => e.id === currentEmployeeId) || { full_name: 'Сотрудник' } as Employee;

    const handoffLabels: Record<string, string> = {
      check: '🔍 На проверку руководителю / проверяющему',
      continue: '⏩ В дальнейшую работу (следующий этап)',
      approval: '📝 На согласование результатов',
      reassign: '🔀 Перепоручение задачи'
    };

    const label = handoffLabels[handoffType] || handoffType;

    // Update assignee in DB
    setAssignedTo(targetEmp.id);
    const updated = await updateTaskInDB(config, task.id, {
      assigned_to: targetEmp.id,
      status: status === 'done' ? 'in_progress' : status
    });

    if (updated) {
      onUpdateTask(updated);

      // Trigger Telegram Notification
      notifyTaskHandoff(updated, targetEmp, currentEmp, label, handoffNote.trim());

      // Add system note to chat timeline
      const systemMsg = `🔀 **Передача задачи**\n• Исполнитель переназначен: **${targetEmp.full_name}**\n• Тип: ${label}${handoffNote.trim() ? `\n• Заметка: "${handoffNote.trim()}"` : ''}`;
      
      setChatMessages(prev => [
        ...prev,
        {
          role: 'assistant',
          text: systemMsg,
          timestamp: new Date()
        }
      ]);
    }

    setIsHandoffModalOpen(false);
    setHandoffNote('');
  };

  // Add Watcher
  const handleAddWatcher = async (employeeId: string) => {
    const newWatcher = await addTaskWatcher(config, {
      task_id: task.id,
      profile_id: employeeId
    });
    setWatchers(prev => [...prev, newWatcher]);
  };

  // Remove Watcher
  const handleRemoveWatcher = async (employeeId: string) => {
    await deleteTaskWatcher(config, task.id, employeeId);
    setWatchers(prev => prev.filter(w => w.profile_id !== employeeId));
  };

  // Add Subtask immediately
  const handleAddSubtaskSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSubtaskTitle.trim()) return;

    const threeDaysLater = new Date();
    threeDaysLater.setDate(threeDaysLater.getDate() + 3);

    // Добавляем обязательные поля и вызов функции
    const createdSubtask = await addTaskToDB(config, {
      title: newSubtaskTitle.trim(),
      description: newSubtaskDesc.trim(),
      status: 'todo',
      priority: 'medium',
      assigned_to: task.assigned_to || '',
      organization_id: task.organization_id || '',
      parent_id: task.id,
      due_date: threeDaysLater.toISOString().split('T')[0],
      category: task.category || 'work',
      created_by: currentEmployeeId,
    });

    // Проверяем, что задача реально создалась в базе
    if (createdSubtask) {
      onUpdateTask(createdSubtask);
      setNewSubtaskTitle('');
      setNewSubtaskDesc('');
      setShowAddSubtask(false);
    } else {
      // Если база отклонила запрос, показываем ошибку (не закрываем форму)
      showAppNotification('error', 'Ошибка при сохранении подзадачи в базе данных. Проверьте консоль (F12).');
    }
  };

  // Add Link Attachment
  const handleAddLinkAttachment = () => {
    if (!newAttachName.trim() || !newAttachUrl.trim()) return;
    
    const newAttach: Attachment = {
      name: newAttachName.trim(),
      url: newAttachUrl.trim().startsWith('http') ? newAttachUrl.trim() : `https://${newAttachUrl.trim()}`,
      size: 'Ссылка',
      added_at: new Date().toISOString()
    };

    const updatedList = [...attachments, newAttach];
    setAttachments(updatedList);
    handleUpdateProperty({ attachments: updatedList });
    
    setNewAttachName('');
    setNewAttachUrl('');
  };

  // Delete Attachment
  const handleDeleteAttachment = (idx: number) => {
    const updatedList = attachments.filter((_, i) => i !== idx);
    setAttachments(updatedList);
    handleUpdateProperty({ attachments: updatedList });
  };

  // Checklist Actions
  const handleAddChecklistItem = async () => {
    if (!newChecklistItemTitle.trim()) return;
    const newItem: ChecklistItem = {
      id: `item_${Date.now()}`,
      title: newChecklistItemTitle.trim(),
      is_completed: false
    };
    const updatedChecklist = [...checklist, newItem];
    setChecklist(updatedChecklist);
    await handleUpdateProperty({ checklist: updatedChecklist });
    setNewChecklistItemTitle('');
  };

  const handleToggleChecklistItem = async (itemId: string) => {
    const updatedChecklist = checklist.map(item => 
      item.id === itemId ? { ...item, is_completed: !item.is_completed } : item
    );
    setChecklist(updatedChecklist);
    await handleUpdateProperty({ checklist: updatedChecklist });
  };

  const handleDeleteChecklistItem = async (itemId: string) => {
    const updatedChecklist = checklist.filter(item => item.id !== itemId);
    setChecklist(updatedChecklist);
    await handleUpdateProperty({ checklist: updatedChecklist });
  };

  // Drag and Drop simulation for local file uploads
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
      const newAttachments: Attachment[] = [];
      let pendingReads = filesArray.length;

      filesArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = (ev.target?.result as string) || '#';
          const isImg = file.type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(file.name);

          if (!isImg && file.size < 500000) {
            const textReader = new FileReader();
            textReader.onload = (tEv) => {
              const content = (tEv.target?.result as string) || '';
              newAttachments.push({
                name: file.name,
                url: dataUrl,
                size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
                added_at: new Date().toISOString(),
                content,
                file_type: 'doc'
              });
              pendingReads--;
              if (pendingReads === 0) {
                const updatedList = [...attachments, ...newAttachments];
                setAttachments(updatedList);
                handleUpdateProperty({ attachments: updatedList });
              }
            };
            textReader.readAsText(file);
          } else {
            newAttachments.push({
              name: file.name,
              url: dataUrl,
              size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
              added_at: new Date().toISOString(),
              file_type: isImg ? 'image' : 'doc'
            });
            pendingReads--;
            if (pendingReads === 0) {
              const updatedList = [...attachments, ...newAttachments];
              setAttachments(updatedList);
              handleUpdateProperty({ attachments: updatedList });
            }
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      const newAttachments: Attachment[] = [];
      let pendingReads = filesArray.length;

      filesArray.forEach(file => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const dataUrl = (ev.target?.result as string) || '#';
          const isImg = file.type.startsWith('image/') || /\.(jpg|jpeg|png|gif|webp|svg|bmp)$/i.test(file.name);

          if (!isImg && file.size < 500000) {
            const textReader = new FileReader();
            textReader.onload = (tEv) => {
              const content = (tEv.target?.result as string) || '';
              if (content && content.length < 50000) {
                setChatAttachedFiles(prev => [...prev, {
                  name: file.name,
                  size: `${(file.size / 1024).toFixed(1)} KB`,
                  content
                }]);
              }
              newAttachments.push({
                name: file.name,
                url: dataUrl,
                size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
                added_at: new Date().toISOString(),
                content,
                file_type: 'doc'
              });
              pendingReads--;
              if (pendingReads === 0) {
                const updatedList = [...attachments, ...newAttachments];
                setAttachments(updatedList);
                handleUpdateProperty({ attachments: updatedList });
              }
            };
            textReader.readAsText(file);
          } else {
            newAttachments.push({
              name: file.name,
              url: dataUrl,
              size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
              added_at: new Date().toISOString(),
              file_type: isImg ? 'image' : 'doc'
            });
            pendingReads--;
            if (pendingReads === 0) {
              const updatedList = [...attachments, ...newAttachments];
              setAttachments(updatedList);
              handleUpdateProperty({ attachments: updatedList });
            }
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  // Upload file specifically to AI Chat for analysis
  const handleChatFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      for (let i = 0; i < e.target.files.length; i++) {
        const file = e.target.files[i];
        const reader = new FileReader();
        reader.onload = (ev) => {
          const content = (ev.target?.result as string) || '';
          setChatAttachedFiles(prev => [
            ...prev,
            { name: file.name, size: `${(file.size / 1024).toFixed(1)} KB`, content }
          ]);
        };
        reader.readAsText(file);
      }
    }
  };

  // Attach existing task attachment to AI Chat
  const handleAttachTaskFileToChat = (attach: Attachment) => {
    const isAlreadyAttached = chatAttachedFiles.some(f => f.name === attach.name);
    if (!isAlreadyAttached) {
      setChatAttachedFiles(prev => [
        ...prev,
        {
          name: attach.name,
          size: attach.size || 'Файл задачи',
          content: `Ссылка/Файл задачи: ${attach.name} (${attach.url})`
        }
      ]);
    }
  };

  // Save AI response directly as attachment file to task
  const handleSaveAiResponseAsAttachment = (text: string) => {
    const newAttach: Attachment = {
      name: `Ответ ИИ - ${new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}.txt`,
      url: '#',
      size: `${(text.length / 1024).toFixed(1)} KB`,
      added_at: new Date().toISOString()
    };
    const updated = [...attachments, newAttach];
    setAttachments(updated);
    handleUpdateProperty({ attachments: updated });
  };

  // Open File Preview Helper
  const handleOpenPreview = (fileName: string, fileUrl: string, size?: string, content?: string) => {
    setPreviewFile({
      name: fileName,
      url: fileUrl,
      size,
      content
    });
    setShowPreviewModal(true);
  };

  // AI Chat send prompt - pure N8N terminal dispatch
  const handleSendChatMessage = async (promptText?: string) => {
    const messageToSend = promptText || chatInput;
    if (!messageToSend.trim() && chatAttachedFiles.length === 0) return;

    const fullMessage = messageToSend.trim() || `Анализ прикрепленных файлов (${chatAttachedFiles.map(f => f.name).join(', ')})`;

    // Add user message
    const userMsg = { role: 'user' as const, text: fullMessage, timestamp: new Date() };
    setChatMessages(prev => [...prev, userMsg]);
    if (!promptText) setChatInput('');
    setIsAiLoading(true);

    const STUB_ERROR_MESSAGE = '⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках.';
    let replyText = '';

    try {
      const targetOrgId = task.organization_id || orgId || (organizations && organizations[0]?.id) || '';
      const targetWebhookUrl = (typeof localStorage !== 'undefined' ? localStorage.getItem('n8n_webhook_url') : null);
      const n8nApiKey = (typeof localStorage !== 'undefined' ? localStorage.getItem('n8n_api_key') : null);

      const n8nPayload = {
        user_id: currentEmployeeId || '',
        organization_id: targetOrgId,
        text: `[Задача: "${task.title}"] ${fullMessage}`,
        audio_base64: null as string | null,
        attachments: chatAttachedFiles.length > 0 ? chatAttachedFiles : undefined
      };

      let n8nHandled = false;

      // 1. Direct fetch to N8N Webhook if configured in client
      if (targetWebhookUrl && targetWebhookUrl.trim()) {
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (n8nApiKey && n8nApiKey.trim()) {
            headers['Authorization'] = `Bearer ${n8nApiKey.trim()}`;
          }

          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 25000);

          const res = await fetch(targetWebhookUrl.trim(), {
            method: 'POST',
            headers,
            body: JSON.stringify(n8nPayload),
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          if (res.ok) {
            const responseText = await res.text();
            let n8nData: any;
            try {
              n8nData = JSON.parse(responseText);
              if (Array.isArray(n8nData)) n8nData = n8nData[0];
            } catch {
              replyText = responseText;
              n8nHandled = true;
            }

            if (n8nData) {
              replyText = n8nData.output || n8nData.text || n8nData.message || (typeof n8nData === 'string' ? n8nData : JSON.stringify(n8nData));
              n8nHandled = true;
            }
          }
        } catch (err) {
          console.warn('Direct N8N call from task drawer failed:', err);
        }
      }

      // 2. Server proxy fallback if direct client request didn't succeed
      if (!n8nHandled) {
        try {
          const controller = new AbortController();
          const timeoutId = setTimeout(() => controller.abort(), 25000);

          const proxyRes = await fetch('/api/n8n-message', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(n8nPayload),
            signal: controller.signal
          });
          clearTimeout(timeoutId);

          if (proxyRes.ok) {
            const responseText = await proxyRes.text();
            let n8nData: any;
            try {
              n8nData = JSON.parse(responseText);
              if (Array.isArray(n8nData)) n8nData = n8nData[0];
            } catch {
              replyText = responseText;
              n8nHandled = true;
            }

            if (n8nData) {
              replyText = n8nData.output || n8nData.text || n8nData.message || (typeof n8nData === 'string' ? n8nData : JSON.stringify(n8nData));
              n8nHandled = true;
            }
          }
        } catch (err) {
          console.warn('Proxy N8N call from task drawer failed:', err);
        }
      }

      if (!n8nHandled || !replyText || replyText.trim() === '') {
        replyText = STUB_ERROR_MESSAGE;
      }

      setChatMessages(prev => [...prev, {
        role: 'assistant',
        text: replyText,
        timestamp: new Date()
      }]);
      setChatAttachedFiles([]);
    } catch (e: any) {
      setChatMessages(prev => [...prev, {
        role: 'assistant',
        text: STUB_ERROR_MESSAGE,
        timestamp: new Date()
      }]);
    } finally {
      setIsAiLoading(false);
    }
  };

  // Pre-made quick actions for AI
  const handleQuickAction = (type: 'outline' | 'subtasks' | 'gdoc' | 'desc') => {
    let prompt = '';
    if (type === 'outline') {
      prompt = 'Сделай краткую выжимку требований по этой задаче и сформулируй 3 основных шага для завершения.';
    } else if (type === 'subtasks') {
      prompt = 'Проанализируй описание этой задачи и предложи список возможных технических подзадач, структурированных в виде JSON или простого списка.';
    } else if (type === 'gdoc') {
      prompt = `Что ты думаешь о прикрепленном Google документе: ${googleDocUrl || 'не указан'}? Если документа нет, предложи идеальную структуру разделов под эту задачу.`;
    } else if (type === 'desc') {
      prompt = 'Перепиши описание этой задачи, сделав его более профессиональным, структурированным и понятным для исполнителя.';
    }
    handleSendChatMessage(prompt);
  };

  return (
    <div id="drawer-overlay" className="fixed inset-0 z-50 flex justify-end bg-black/85 backdrop-blur-sm animate-fade-in">
      <motion.div
        id="task-drawer-container"
        initial={{ x: '100%' }}
        animate={{ x: 0 }}
        exit={{ x: '100%' }}
        transition={{ type: 'spring', damping: 25, stiffness: 220 }}
        className="w-[95%] lg:w-[90%] h-[100dvh] max-h-screen bg-[#050505] border-l border-zinc-800 text-zinc-100 flex flex-col shadow-2xl relative"
      >
        
        {/* Neon green cyber accent line at the left side of drawer */}
        <div className="absolute top-0 bottom-0 left-0 w-[1.5px] bg-emerald-500 shadow-[0_0_8px_#10b981]" />

        {/* Drawer Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-zinc-800 flex flex-col gap-3 bg-zinc-950/60 shrink-0">
          
          {/* Top Row: Navigation and Main Info */}
          <div className="flex items-center justify-between gap-3 w-full">
            <div className="flex items-center gap-2.5 min-w-0">
              <button 
                id="drawer-back-btn"
                onClick={onClose}
                className="p-1.5 hover:bg-zinc-900 border border-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-100 transition-all flex items-center gap-1 text-[10px] sm:text-xs font-mono shrink-0"
              >
                <ChevronLeft className="w-3.5 h-3.5 text-emerald-400" />
                <span className="hidden xs:inline">ESC</span>
              </button>
              <div className="h-4 w-[1px] bg-zinc-800 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[9px] bg-zinc-900 border border-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded font-mono font-bold uppercase tracking-widest shadow-[0_0_6px_rgba(16,185,129,0.15)] block w-fit">
                    Карточка задачи
                  </span>
                  {parentTask && (
                    <button
                      id="parent-task-link-desktop"
                      onClick={() => onSelectTask(parentTask)}
                      className="text-[10px] text-zinc-400 hover:text-emerald-400 transition-colors flex items-center gap-1 font-semibold max-w-[220px] truncate bg-zinc-900/80 px-2 py-0.5 rounded border border-zinc-800"
                      title={`Перейти к родительской задаче: ${parentTask.title}`}
                    >
                      <CornerDownRight className="w-3 h-3 text-emerald-400 shrink-0" />
                      <span className="truncate">Родительская: {parentTask.title}</span>
                    </button>
                  )}
                </div>
                <h2 className="text-xs sm:text-sm font-display font-bold text-zinc-200 mt-0.5 truncate max-w-[140px] xs:max-w-[180px] sm:max-w-[320px] md:max-w-[400px]">
                  {task.title}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {status !== 'done' ? (
                <button
                  type="button"
                  id="drawer-complete-btn-header"
                  onClick={() => {
                    setStatus('done');
                    handleUpdateProperty({ status: 'done' });
                  }}
                  className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black text-[10px] sm:text-[11px] font-mono font-bold uppercase rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-[0_0_8px_rgba(16,185,129,0.2)] active:scale-95 shrink-0"
                  title="Завершить задачу"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Завершить</span>
                </button>
              ) : (
                <button
                  type="button"
                  id="drawer-reopen-btn-header"
                  onClick={() => {
                    setStatus('todo');
                    handleUpdateProperty({ status: 'todo' });
                  }}
                  className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 text-[10px] sm:text-[11px] font-mono font-bold uppercase rounded-lg transition-all border border-zinc-800 hover:text-zinc-200 flex items-center gap-1 cursor-pointer active:scale-95 shrink-0"
                  title="Вернуть в работу"
                >
                  <ArrowRight className="w-3.5 h-3.5 rotate-180 text-zinc-500" />
                  <span className="hidden sm:inline">Вернуть</span>
                </button>
              )}

              <button 
                id="drawer-close-btn"
                onClick={onClose}
                className="p-1.5 hover:bg-zinc-900 text-zinc-500 hover:text-zinc-100 rounded-lg transition-colors shrink-0"
              >
                <X className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Bottom Row: Parent task details and Mobile tab triggers */}
          <div className="flex items-center justify-between gap-2 border-t border-zinc-900/40 pt-2 lg:hidden w-full min-w-0">
            {parentTask ? (
              <button 
                id="parent-task-link"
                onClick={() => onSelectTask(parentTask)}
                className="text-[9px] text-zinc-400 hover:text-emerald-400 transition-colors flex items-center gap-1 font-semibold max-w-[50%] truncate shrink"
              >
                <CornerDownRight className="w-3 h-3 text-emerald-400 shrink-0" />
                <span className="truncate">Родительская: {parentTask.title}</span>
              </button>
            ) : (
              <div className="text-[9px] text-zinc-650 font-mono">ID: {task.id.slice(0, 8)}</div>
            )}
            
            {/* Mobile Tab Swapper */}
            <div className="flex border border-zinc-850 p-0.5 rounded-lg bg-zinc-950/80 shrink-0 ml-auto">
              <button
                id="mobile-tab-props"
                onClick={() => setActiveMobileTab('props')}
                className={`px-2.5 py-1 text-[10px] font-semibold rounded-md transition-all ${
                  activeMobileTab === 'props' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-500'
                }`}
              >
                Параметры
              </button>
              <button
                id="mobile-tab-chat"
                onClick={() => setActiveMobileTab('chat')}
                className={`px-2.5 py-1 text-[10px] font-semibold rounded-md transition-all flex items-center gap-1 ${
                  activeMobileTab === 'chat' ? 'bg-zinc-800 text-emerald-400' : 'text-zinc-500'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>ИИ Ассистент</span>
              </button>
            </div>
          </div>
        </div>

        {/* Drawer Body Grid - 2 Column Split on Desktop, Tabbed on Mobile */}
        <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          
          {/* COLUMN 1: PROPERTIES (Lg: Col-span-7) */}
          <div className={`lg:col-span-7 h-full overflow-y-auto p-4 sm:p-6 space-y-6 border-r border-zinc-900 bg-zinc-950/20 ${
            activeMobileTab === 'props' ? 'block' : 'hidden lg:block'
          }`}>
            
            {/* Fast Completion Banner */}
            <div className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row items-center justify-between gap-3 ${
              status === 'done' 
                ? 'bg-emerald-950/10 border-emerald-500/20 text-emerald-400' 
                : 'bg-zinc-950/80 border-zinc-800/80 text-zinc-300'
            }`}>
              <div className="flex items-center gap-3">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                  status === 'done' ? 'bg-emerald-950/40 text-emerald-400' : 'bg-zinc-900 text-zinc-500'
                }`}>
                  {status === 'done' ? (
                    <CheckCircle2 className="w-5 h-5 animate-pulse" />
                  ) : (
                    <Circle className="w-5 h-5" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold font-display leading-tight">
                    {status === 'done' ? 'Задача успешно завершена!' : 'Задача находится в работе'}
                  </p>
                  <p className="text-[10px] text-zinc-500 mt-0.5 font-mono uppercase">
                    Текущий статус: {status === 'todo' ? 'В планах' : status === 'in_progress' ? 'В работе' : 'Выполнено'}
                  </p>
                </div>
              </div>
              
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  id="drawer-handoff-btn-body"
                  onClick={() => {
                    setHandoffTargetEmpId(employees.find(e => e.id !== assignedTo)?.id || '');
                    setIsHandoffModalOpen(true);
                  }}
                  className="px-3.5 py-2 bg-purple-950/50 hover:bg-purple-900/60 text-purple-300 hover:text-purple-100 border border-purple-500/30 text-[11px] font-mono font-bold uppercase rounded-xl transition-all flex items-center justify-center gap-1.5 active:scale-[0.98] cursor-pointer"
                >
                  <ArrowRightLeft className="w-3.5 h-3.5 text-purple-400" />
                  <span>Передать / На проверку</span>
                </button>

                {status !== 'done' ? (
                  <button
                    type="button"
                    id="drawer-complete-btn-body"
                    onClick={() => {
                      setStatus('done');
                      handleUpdateProperty({ status: 'done' });
                    }}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-black text-[11px] font-mono font-bold uppercase rounded-xl transition-all font-semibold active:scale-[0.98] cursor-pointer shrink-0 shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                  >
                    Завершить
                  </button>
                ) : (
                  <button
                    type="button"
                    id="drawer-reopen-btn-body"
                    onClick={() => {
                      setStatus('todo');
                      handleUpdateProperty({ status: 'todo' });
                    }}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 text-[11px] font-mono font-bold uppercase rounded-xl transition-all border border-zinc-800 hover:text-zinc-200 active:scale-[0.98] cursor-pointer shrink-0"
                  >
                    Вернуть в работу
                  </button>
                )}
              </div>
            </div>

            {/* Task Info Edit Form */}
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block mb-1.5">
                  Название задачи
                </label>
                <input
                  id="drawer-task-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  onBlur={() => handleUpdateProperty({ title: title })}
                  className="w-full bg-transparent border-b border-zinc-800 hover:border-zinc-700 focus:border-emerald-500 focus:outline-none py-1.5 text-zinc-100 text-base font-bold transition-all"
                />
              </div>

              <div>
                <label className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block mb-1.5">
                  Описание и требования
                </label>
                <textarea
                  id="drawer-task-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  onBlur={() => handleUpdateProperty({ description: description })}
                  rows={4}
                  placeholder="Опишите подробности задачи..."
                  className="w-full bg-zinc-950 border border-zinc-800/80 hover:border-zinc-800 rounded-xl p-3 text-zinc-300 text-xs focus:outline-none focus:border-emerald-500 transition-colors resize-none leading-relaxed"
                />
              </div>
            </div>

            {/* Grid attributes: Assignee, Due Date, Organization, Status, Priority */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-y border-zinc-900 py-5">
              
              <div className="space-y-1.5 relative">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1">
                  <UserCheck className="w-3.5 h-3.5" /> Исполнитель
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowAssigneeDropdown(!showAssigneeDropdown);
                      setShowOrgDropdown(false);
                      setShowStatusDropdown(false);
                      setShowPriorityDropdown(false);
                    }}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-700 transition-all cursor-pointer font-semibold"
                  >
                    <span className="truncate">
                      {employees.find(e => e.id === assignedTo)?.full_name || 'Не назначена'}
                    </span>
                    <ChevronLeft className={`w-3.5 h-3.5 text-zinc-650 transition-transform ${showAssigneeDropdown ? 'rotate-90' : '-rotate-90'}`} />
                  </button>

                  {showAssigneeDropdown && (
                    <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAssignedTo('');
                          handleUpdateProperty({ assigned_to: '' });
                          setShowAssigneeDropdown(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                          assignedTo === '' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                        }`}
                      >
                        Не назначена
                      </button>
                      {employees.filter(e => e.role !== 'pending').map(emp => (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => {
                            setAssignedTo(emp.id);
                            handleUpdateProperty({ assigned_to: emp.id });
                            setShowAssigneeDropdown(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                            assignedTo === emp.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                          }`}
                        >
                          {emp.full_name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-emerald-400" /> Срок сдачи
                  </span>
                  <span className="text-[9px] font-mono text-emerald-400/80 bg-emerald-500/10 border border-emerald-500/20 px-1.5 py-0.5 rounded">
                    Исполнитель может изменять
                  </span>
                </div>
                <input
                  id="drawer-task-duedate"
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    handleUpdateProperty({ due_date: e.target.value });
                  }}
                  className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs focus:outline-none focus:border-emerald-500 cursor-pointer font-semibold"
                />
                <div className="flex flex-wrap items-center gap-1 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      const val = d.toISOString().split('T')[0];
                      setDueDate(val);
                      handleUpdateProperty({ due_date: val });
                    }}
                    className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded border border-zinc-850 transition-all cursor-pointer"
                  >
                    +1 д
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 3);
                      const val = d.toISOString().split('T')[0];
                      setDueDate(val);
                      handleUpdateProperty({ due_date: val });
                    }}
                    className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded border border-zinc-850 transition-all cursor-pointer"
                  >
                    +3 д
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 7);
                      const val = d.toISOString().split('T')[0];
                      setDueDate(val);
                      handleUpdateProperty({ due_date: val });
                    }}
                    className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded border border-zinc-850 transition-all cursor-pointer"
                  >
                    +7 д
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0);
                      const val = lastDay.toISOString().split('T')[0];
                      setDueDate(val);
                      handleUpdateProperty({ due_date: val });
                    }}
                    className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded border border-zinc-850 transition-all cursor-pointer ml-auto"
                  >
                    Конец месяца
                  </button>
                </div>
              </div>

              <div className="space-y-1.5 relative">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5" /> Организация
                </span>
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => {
                      setShowOrgDropdown(!showOrgDropdown);
                      setShowAssigneeDropdown(false);
                      setShowStatusDropdown(false);
                      setShowPriorityDropdown(false);
                    }}
                    className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-700 transition-all cursor-pointer font-semibold"
                  >
                    <span className="truncate">
                      {organizations.find(org => org.id === orgId)?.name || 'Без организации'}
                    </span>
                    <ChevronLeft className={`w-3.5 h-3.5 text-zinc-650 transition-transform ${showOrgDropdown ? 'rotate-90' : '-rotate-90'}`} />
                  </button>

                  {showOrgDropdown && (
                    <div className="absolute left-0 right-0 mt-1.5 max-h-48 overflow-y-auto bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setOrgId('');
                          handleUpdateProperty({ organization_id: '' });
                          setShowOrgDropdown(false);
                        }}
                        className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                          orgId === '' ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-500 hover:bg-zinc-950'
                        }`}
                      >
                        Без организации
                      </button>
                      {organizations.map(org => (
                        <button
                          key={org.id}
                          type="button"
                          onClick={() => {
                            setOrgId(org.id);
                            handleUpdateProperty({ organization_id: org.id });
                            setShowOrgDropdown(false);
                          }}
                          className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                            orgId === org.id ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-300 hover:bg-zinc-950'
                          }`}
                        >
                          {org.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5 relative">
                  <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Статус</span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setShowStatusDropdown(!showStatusDropdown);
                        setShowAssigneeDropdown(false);
                        setShowOrgDropdown(false);
                        setShowPriorityDropdown(false);
                      }}
                      className="w-full px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-700 transition-all cursor-pointer font-semibold"
                    >
                      <span>
                        {status === 'todo' ? 'В планах' : status === 'in_progress' ? 'В работе' : 'Выполнено'}
                      </span>
                      <ChevronLeft className={`w-3.5 h-3.5 text-zinc-650 transition-transform ${showStatusDropdown ? 'rotate-90' : '-rotate-90'}`} />
                    </button>

                    {showStatusDropdown && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                        {[
                          { value: 'todo', label: 'В планах' },
                          { value: 'in_progress', label: 'В работе' },
                          { value: 'done', label: 'Выполнено' }
                        ].map(s => (
                          <button
                            key={s.value}
                            type="button"
                            onClick={() => {
                              setStatus(s.value as TaskStatus);
                              handleUpdateProperty({ status: s.value as TaskStatus });
                              setShowStatusDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              status === s.value ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                            }`}
                          >
                            {s.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-1.5 relative">
                  <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Приоритет</span>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPriorityDropdown(!showPriorityDropdown);
                        setShowAssigneeDropdown(false);
                        setShowOrgDropdown(false);
                        setShowStatusDropdown(false);
                      }}
                      className="w-full px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-zinc-200 text-xs text-left flex items-center justify-between hover:border-zinc-700 transition-all cursor-pointer font-semibold"
                    >
                      <span>
                        {priority === 'low' ? 'Низкий' : priority === 'medium' ? 'Средний' : 'Высокий'}
                      </span>
                      <ChevronLeft className={`w-3.5 h-3.5 text-zinc-650 transition-transform ${showPriorityDropdown ? 'rotate-90' : '-rotate-90'}`} />
                    </button>

                    {showPriorityDropdown && (
                      <div className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-lg shadow-2xl p-1 z-50 space-y-0.5">
                        {[
                          { value: 'low', label: 'Низкий' },
                          { value: 'medium', label: 'Средний' },
                          { value: 'high', label: 'Высокий' }
                        ].map(p => (
                          <button
                            key={p.value}
                            type="button"
                            onClick={() => {
                              setPriority(p.value as TaskPriority);
                              handleUpdateProperty({ priority: p.value as TaskPriority });
                              setShowPriorityDropdown(false);
                            }}
                            className={`w-full text-left px-2.5 py-1.5 rounded text-xs transition-all ${
                              priority === p.value ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-950'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

            </div>

            {/* Category & Bill Payment Section */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-b border-zinc-900 pb-5">
              <div className="space-y-1.5">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Категория дела</span>
                <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('work');
                      handleUpdateProperty({ category: 'work' });
                    }}
                    className={`py-1.5 rounded text-[10px] font-mono font-bold uppercase transition-all cursor-pointer ${
                      category === 'work'
                        ? 'bg-zinc-900 text-emerald-400 border border-zinc-800 font-bold'
                        : 'text-zinc-500 hover:text-zinc-350'
                    }`}
                  >
                    Работа
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory('family');
                      handleUpdateProperty({ category: 'family' });
                    }}
                    className={`py-1.5 rounded text-[10px] font-mono font-bold uppercase transition-all cursor-pointer ${
                      category === 'family'
                        ? 'bg-zinc-900 text-emerald-400 border border-zinc-800 font-bold'
                        : 'text-zinc-500 hover:text-zinc-350'
                    }`}
                  >
                    Семейное
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest block">Тип дела</span>
                <div className="grid grid-cols-2 gap-1 bg-zinc-950 p-1 border border-zinc-900 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setTaskType('task');
                      setIsBillPayment(false);
                      handleUpdateProperty({ 
                        type: 'task',
                        is_bill_payment: false 
                      });
                    }}
                    className={`py-1.5 rounded text-[10px] font-mono font-bold uppercase transition-all cursor-pointer ${
                      taskType === 'task'
                        ? 'bg-zinc-900 text-emerald-400 border border-zinc-800 font-bold'
                        : 'text-zinc-500 hover:text-zinc-350'
                    }`}
                  >
                    Обычное
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTaskType('bill_payment');
                      setIsBillPayment(true);
                      handleUpdateProperty({ 
                        type: 'bill_payment',
                        is_bill_payment: true,
                        amount: Number(amount) || Number(billAmount) || 0,
                        bill_amount: Number(amount) || Number(billAmount) || 0
                      });
                    }}
                    className={`py-1.5 rounded text-[10px] font-mono font-bold uppercase transition-all cursor-pointer ${
                      taskType === 'bill_payment'
                        ? 'bg-zinc-900 text-emerald-400 border border-zinc-800 font-bold'
                        : 'text-zinc-500 hover:text-zinc-350'
                    }`}
                  >
                    Оплата счета
                  </button>
                </div>
              </div>
            </div>

            {(taskType === 'bill_payment' || isBillPayment) && (
              <div className="p-3.5 bg-emerald-950/5 border border-emerald-500/10 rounded-2xl space-y-3 border-dashed animate-fade-in">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-wide">Параметры и уплата счета</span>
                  <span className={`px-2.5 py-0.5 rounded text-[8px] font-mono font-bold uppercase ${
                    status === 'done' ? 'bg-emerald-950/40 text-emerald-400 border border-emerald-500/10' : 'bg-amber-950/40 text-amber-400 border border-amber-500/10'
                  }`}>
                    {status === 'done' ? 'Оплачен' : 'Не оплачен'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[8px] font-mono font-bold text-zinc-500 uppercase mb-1">Сумма к оплате (₽)</label>
                    <input
                      id="drawer-bill-amount-input"
                      type="number"
                      value={amount || billAmount}
                      onChange={(e) => {
                        setAmount(e.target.value);
                        setBillAmount(e.target.value);
                      }}
                      onBlur={() => {
                        handleUpdateProperty({ 
                          amount: Number(amount) || Number(billAmount) || undefined,
                          bill_amount: Number(amount) || Number(billAmount) || undefined
                        });
                      }}
                      placeholder="Например, 5000"
                      className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded text-zinc-250 placeholder-zinc-800 text-xs focus:outline-none font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[8px] font-mono font-bold text-zinc-500 uppercase mb-1">Поставщик услуг</label>
                    <input
                      id="drawer-bill-provider-input"
                      type="text"
                      value={providerName}
                      onChange={(e) => setProviderName(e.target.value)}
                      onBlur={() => {
                        handleUpdateProperty({ provider_name: providerName.trim() || undefined });
                      }}
                      placeholder="Например, Мосэнергосбыт"
                      className="w-full px-2.5 py-1.5 bg-zinc-950 border border-zinc-900 focus:border-emerald-500 rounded text-zinc-250 placeholder-zinc-800 text-xs focus:outline-none font-semibold"
                    />
                  </div>
                </div>
                <div className="flex justify-end pt-1">
                  {status !== 'done' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setStatus('done');
                        handleUpdateProperty({ status: 'done' });
                      }}
                      className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-black text-[10px] font-mono font-bold uppercase rounded-xl transition-all font-semibold active:scale-[0.98] cursor-pointer"
                    >
                      Отметить оплаченным
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setStatus('todo');
                        handleUpdateProperty({ status: 'todo' });
                      }}
                      className="w-full py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 text-[10px] font-mono font-bold uppercase rounded-xl transition-all border border-zinc-800 hover:text-zinc-200 active:scale-[0.98] cursor-pointer"
                    >
                      Вернуть в неоплаченные
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Unit Economics / Task Price */}
            <div className="p-3 bg-zinc-950/80 border border-zinc-900 rounded-2xl flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wide flex items-center gap-1.5">
                  <Coins className="w-3.5 h-3.5 text-amber-400" /> Стоимость / Оценка (BYN)
                </span>
                <span className="text-[9px] font-mono text-amber-400/90 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded">
                  Юнит-экономика
                </span>
              </div>
              <div className="relative">
                <input
                  id="drawer-task-price-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  onBlur={() => {
                    handleUpdateProperty({
                      price: price.trim() !== '' && !isNaN(Number(price)) ? Number(price) : null as any
                    });
                  }}
                  placeholder="0.00"
                  className="w-full pl-3 pr-14 py-2 bg-zinc-900/80 border border-zinc-800 focus:border-amber-500/70 rounded-xl text-zinc-100 placeholder-zinc-700 text-xs focus:outline-none font-mono font-semibold transition-colors"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-mono font-bold text-zinc-500 pointer-events-none">
                  BYN
                </span>
              </div>
              <p className="text-[9px] text-zinc-500 leading-tight">
                Оценка стоимости работы. Учитывается в смете и расчете финансового остатка проекта.
              </p>
            </div>

            {/* Google Doc URL integration */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-400" /> Интеграция документов Google Docs
                </span>
                <button
                  type="button"
                  onClick={() => setShowGoogleDocCreateModal(true)}
                  className="px-2.5 py-1 bg-blue-600/20 hover:bg-blue-600/30 text-blue-400 border border-blue-500/30 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Создать Google Doc</span>
                </button>
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <input
                    id="drawer-gdoc-input"
                    type="text"
                    value={googleDocUrl}
                    onChange={(e) => setGoogleDocUrl(e.target.value)}
                    onBlur={() => handleUpdateProperty({ google_doc_url: googleDocUrl })}
                    placeholder="https://docs.google.com/document/d/.../edit"
                    className="w-full pl-8 pr-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-zinc-200 placeholder-zinc-700 text-xs focus:outline-none focus:border-emerald-500 transition-colors"
                  />
                  <Link2 className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-3" />
                </div>
                {googleDocUrl && (
                  <a
                    id="open-gdoc-btn"
                    href={googleDocUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-850 text-emerald-400 border border-zinc-800 hover:border-emerald-500/30 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 transition-all"
                  >
                    <span>Открыть</span>
                  </a>
                )}
              </div>
            </div>

            {/* Interactive Checklist Section */}
            <div className="space-y-3.5 border-t border-zinc-900 pt-5" id="task-checklist-section">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                  <CheckSquare className="w-3.5 h-3.5 text-emerald-400" /> Чек-лист выполнения ({checklist.filter(c => c.is_completed).length}/{checklist.length})
                </span>
                {checklist.length > 0 && (
                  <span className="text-xs font-mono font-bold text-emerald-400">
                    {Math.round((checklist.filter(c => c.is_completed).length / checklist.length) * 100)}%
                  </span>
                )}
              </div>

              {/* Progress bar */}
              {checklist.length > 0 && (
                <div className="w-full h-1.5 bg-zinc-950 rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-emerald-500 rounded-full shadow-[0_0_8px_#10b981] transition-all duration-300" 
                    style={{ width: `${(checklist.filter(c => c.is_completed).length / checklist.length) * 100}%` }}
                  />
                </div>
              )}

              {/* Add checklist item */}
              <div className="flex gap-2 bg-zinc-950 p-2 rounded-xl border border-zinc-900">
                <input
                  id="new-checklist-item-title"
                  type="text"
                  value={newChecklistItemTitle}
                  onChange={(e) => setNewChecklistItemTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddChecklistItem();
                    }
                  }}
                  placeholder="Добавить пункт в список..."
                  className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-xs text-zinc-200 focus:outline-none focus:border-emerald-500 placeholder-zinc-700"
                />
                <button
                  id="add-checklist-item-btn"
                  type="button"
                  onClick={handleAddChecklistItem}
                  className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-750 text-emerald-400 rounded-lg border border-zinc-750 text-xs font-bold font-mono"
                >
                  +
                </button>
              </div>

              {/* Checklist list */}
              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {checklist.map(item => (
                  <div
                    id={`checklist-item-${item.id}`}
                    key={item.id}
                    className="flex items-center justify-between p-2.5 bg-zinc-950/40 border border-zinc-900/60 rounded-xl hover:border-zinc-800 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 max-w-[85%]">
                      <button
                        id={`toggle-checklist-item-${item.id}`}
                        type="button"
                        onClick={() => handleToggleChecklistItem(item.id)}
                        className={`p-0.5 rounded border transition-all shrink-0 ${
                          item.is_completed 
                            ? 'bg-emerald-500/15 border-emerald-500 text-emerald-400' 
                            : 'border-zinc-700 text-zinc-600 hover:border-zinc-500'
                        }`}
                      >
                        {item.is_completed ? <CheckSquare className="w-3.5 h-3.5" /> : <div className="w-3.5 h-3.5" />}
                      </button>
                      <span 
                        onClick={() => handleToggleChecklistItem(item.id)}
                        className={`text-xs cursor-pointer select-none truncate ${
                          item.is_completed ? 'line-through text-zinc-500 font-medium' : 'text-zinc-350'
                        }`}
                      >
                        {item.title}
                      </span>
                    </div>
                    <button
                      id={`delete-checklist-item-${item.id}`}
                      type="button"
                      onClick={() => handleDeleteChecklistItem(item.id)}
                      className="p-1.5 bg-zinc-950 hover:bg-rose-950/40 border border-zinc-850 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 rounded-xl transition-colors cursor-pointer"
                      title="Удалить пункт"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                {checklist.length === 0 && (
                  <p className="text-[11px] text-zinc-650 italic">Список пунктов пуст. Добавьте первый пункт выше.</p>
                )}
              </div>
            </div>

            {/* Subtasks Hierarchy section */}
            <div className="border-t border-zinc-900 pt-5">
              <SubtaskTree
                rootTask={task}
                allTasks={allTasks}
                config={config}
                employees={employees}
                currentEmployeeId={currentEmployeeId}
                onUpdateTask={onUpdateTask}
                onSelectTask={onSelectTask}
              />
            </div>

            {/* Task Watchers section */}
            <div className="space-y-3 border-t border-zinc-900 pt-5">
              <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-purple-400" /> Наблюдатели задачи ({watchers.length})
              </span>
              <p className="text-[10px] text-zinc-500">Наблюдатели получают Telegram-уведомления обо всех изменениях в карточке.</p>
              
              <div className="flex flex-wrap gap-2">
                {employees.filter(e => e.role !== 'pending').map(emp => {
                  const isCreator = emp.id === task.created_by;
                  const isAssignee = emp.id === task.assigned_to;
                  const isWatcherRow = watchers.some(w => w.profile_id === emp.id);
                  const isWatching = isWatcherRow || isCreator || isAssignee;
                  
                  return (
                    <button
                      id={`watcher-pill-${emp.id}`}
                      key={emp.id}
                      disabled={isCreator || isAssignee}
                      onClick={() => isWatching ? handleRemoveWatcher(emp.id) : handleAddWatcher(emp.id)}
                      className={`px-3 py-1.5 rounded-full border text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                        isWatching 
                          ? 'bg-purple-950/20 border-purple-500 text-purple-400 font-bold' 
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900'
                      } ${(isCreator || isAssignee) ? 'cursor-default opacity-85' : 'cursor-pointer'}`}
                      title={isCreator ? 'Автор задачи (наблюдатель по умолчанию)' : isAssignee ? 'Исполнитель задачи (наблюдатель по умолчанию)' : 'Нажмите для переключения роли наблюдателя'}
                    >
                      <User className="w-3 h-3" />
                      <span>{emp.full_name}</span>
                      {isCreator && <span className="text-[9px] text-purple-400/80 font-mono font-normal">(Автор)</span>}
                      {isAssignee && <span className="text-[9px] text-purple-400/80 font-mono font-normal">(Исп.)</span>}
                      {isWatching && !isCreator && !isAssignee && <span className="text-[9px] text-purple-400">✓</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* File Attachments with simulated drag-and-drop */}
            <div className="space-y-3.5 border-t border-zinc-900 pt-5">
              <span className="text-[10px] font-mono font-bold text-zinc-500 uppercase tracking-widest flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-emerald-400" /> Прикрепленные файлы и ссылки ({attachments.length})
              </span>
              
              {hasDocumentAccess ? (
                <>
                  {/* Hidden file input for manual file choice */}
                  <input
                    type="file"
                    ref={fileInputRef}
                    onChange={handleFileChange}
                    className="hidden"
                    multiple
                  />

                  {/* Drag and drop zone */}
                  <div 
                    id="file-drop-zone"
                    onDragEnter={handleDrag}
                    onDragOver={handleDrag}
                    onDragLeave={handleDrag}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-5 flex flex-col items-center justify-center text-center transition-all cursor-pointer ${
                      dragActive 
                        ? 'border-emerald-500 bg-emerald-950/10 text-emerald-300 scale-[0.99]' 
                        : 'border-zinc-800 bg-zinc-950/40 text-zinc-500 hover:border-zinc-700 hover:bg-zinc-950/60'
                    }`}
                  >
                    <Paperclip className={`w-6 h-6 mb-2 ${dragActive ? 'text-emerald-400 animate-bounce' : 'text-zinc-600'}`} />
                    <p className="text-[11px] font-medium">Перетащите сюда файлы или <span className="text-emerald-400 underline">выберите с устройства</span></p>
                    <p className="text-[9px] text-zinc-600 mt-0.5">Доступны форматы PDF, DOCX, XLSX, JSON, PNG, ZIP и др.</p>
                  </div>

                  {/* Attach a manual link */}
                  <div className="grid grid-cols-1 xs:grid-cols-2 gap-2 bg-zinc-950 p-3 rounded-2xl border border-zinc-900">
                    <input
                      id="attach-name-input"
                      type="text"
                      value={newAttachName}
                      onChange={(e) => setNewAttachName(e.target.value)}
                      placeholder="Имя ссылки (например, Спецификация)..."
                      className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-zinc-200 focus:outline-none focus:border-emerald-500 placeholder-zinc-700"
                    />
                    <div className="flex gap-1">
                      <input
                        id="attach-url-input"
                        type="text"
                        value={newAttachUrl}
                        onChange={(e) => setNewAttachUrl(e.target.value)}
                        placeholder="URL ссылки..."
                        className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-zinc-200 focus:outline-none focus:border-emerald-500 placeholder-zinc-700"
                      />
                      <button
                        id="add-attach-btn"
                        type="button"
                        onClick={handleAddLinkAttachment}
                        className="p-1.5 bg-zinc-800 hover:bg-zinc-750 text-emerald-400 rounded-lg border border-zinc-750 shrink-0"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Attachments List */}
                  <div className="space-y-2">
                    {attachments.map((attach, idx) => (
                      <div
                        id={`attachment-item-${idx}`}
                        key={idx}
                        className="flex items-center justify-between p-3 bg-zinc-950 border border-zinc-900 rounded-xl hover:border-zinc-800 transition-all"
                      >
                        <div className="flex items-center gap-2 max-w-[65%] min-w-0">
                          <FileText className="w-4 h-4 text-emerald-400 shrink-0" />
                          <div className="truncate">
                            <button
                              type="button"
                              onClick={() => handleOpenPreview(attach.name, attach.url, attach.size, (attach as any).content)}
                              className="text-xs font-semibold text-zinc-200 hover:text-emerald-400 hover:underline transition-colors block truncate text-left cursor-pointer"
                            >
                              {attach.name}
                            </button>
                            <span className="text-[9px] text-zinc-600 block">{attach.size || 'Файл'} • {new Date(attach.added_at).toLocaleDateString('ru-RU')}</span>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(attach.name, attach.url, attach.size, (attach as any).content)}
                            className="px-2 py-1 bg-zinc-900 hover:bg-zinc-850 text-emerald-400 border border-zinc-800 rounded-lg text-[10px] font-mono flex items-center gap-1 transition-all cursor-pointer"
                            title="Просмотреть документ"
                          >
                            <Eye className="w-3 h-3" />
                            <span className="hidden sm:inline">Просмотр</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleAttachTaskFileToChat(attach)}
                            className="p-1.5 bg-purple-950/30 hover:bg-purple-900/50 text-purple-300 border border-purple-500/30 rounded-lg text-[10px] transition-all cursor-pointer"
                            title="Отправить ассистенту для анализа"
                          >
                            <Sparkles className="w-3 h-3" />
                          </button>

                          <button
                            id={`delete-attachment-btn-${idx}`}
                            type="button"
                            onClick={() => handleDeleteAttachment(idx)}
                            className="p-1.5 bg-zinc-950 hover:bg-rose-950/40 border border-zinc-850 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                            title="Удалить вложение"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <div className="p-6 bg-zinc-950/80 border border-red-900/15 text-zinc-400 rounded-2xl flex flex-col items-center justify-center text-center">
                  <Eye className="w-6 h-6 text-rose-500/80 mb-2 shrink-0" />
                  <p className="text-[11px] font-bold text-zinc-300 uppercase tracking-wider">ДОКУМЕНТЫ СКРЫТЫ ПО УМОЛЧАНИЮ</p>
                  <p className="text-[10px] text-zinc-500 mt-1.5 max-w-[280px]">
                    Доступ к документации и загрузке файлов имеют только назначенный Исполнитель, Наблюдатели задачи и Администрация.
                  </p>
                </div>
              )}
            </div>

          </div>

          {/* COLUMN 2: AI COMPANION (Lg: Col-span-5) */}
          <div className={`lg:col-span-5 h-full min-h-0 flex flex-col bg-[#080808] border-l border-zinc-900 ${
            activeMobileTab === 'chat' ? 'flex' : 'hidden lg:flex'
          }`}>
            
            {/* Companion terminal status bar */}
            <div className="px-5 py-3 border-b border-zinc-900 bg-zinc-950/60 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-emerald-400 animate-pulse" />
                <span className="text-[10px] font-mono font-bold tracking-widest text-zinc-400 uppercase">
                  CYBER-CORE AI COMPANION
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="text-[9px] font-mono text-emerald-400 uppercase font-bold">ONLINE</span>
              </div>
            </div>

            {/* Quick Actions Panel */}
            <div className="p-4 bg-zinc-950/40 border-b border-zinc-900/60 shrink-0">
              <span className="text-[9px] font-mono font-bold text-zinc-600 uppercase tracking-wider block mb-2">
                Быстрые команды анализа
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  id="qa-outline-btn"
                  onClick={() => handleQuickAction('outline')}
                  className="px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 hover:border-emerald-500/20 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono font-semibold rounded-lg text-left transition-all truncate"
                >
                  Краткая выжимка
                </button>
                <button
                  id="qa-subtasks-btn"
                  onClick={() => handleQuickAction('subtasks')}
                  className="px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 hover:border-emerald-500/20 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono font-semibold rounded-lg text-left transition-all truncate"
                >
                  План подзадач
                </button>
                <button
                  id="qa-desc-btn"
                  onClick={() => handleQuickAction('desc')}
                  className="px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 hover:border-emerald-500/20 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono font-semibold rounded-lg text-left transition-all truncate"
                >
                  Оформить ТЗ
                </button>
                <button
                  id="qa-gdoc-btn"
                  onClick={() => handleQuickAction('gdoc')}
                  className="px-2.5 py-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-850 hover:border-emerald-500/20 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono font-semibold rounded-lg text-left transition-all truncate"
                >
                  Анализ Google Doc
                </button>
              </div>
            </div>

            {/* Chat message panel */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {chatMessages.map((msg, idx) => (
                <div
                  id={`chat-msg-${idx}`}
                  key={idx}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                    msg.role === 'user'
                      ? 'bg-zinc-900 text-zinc-100 border border-zinc-800 rounded-tr-none'
                      : 'bg-zinc-950 text-zinc-300 border border-zinc-900 rounded-tl-none font-sans font-medium'
                  }`}>
                    {/* Render helper: newline rendering */}
                    <div className="whitespace-pre-wrap select-text">{msg.text}</div>
                    
                    <span className="text-[8px] text-zinc-600 block text-right mt-1.5 font-mono">
                      {msg.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  {/* AI Response Actions */}
                  {msg.role === 'assistant' && idx > 0 && (
                    <div className="flex items-center gap-1.5 mt-1.5 ml-1">
                      <button
                        type="button"
                        onClick={() => handleSaveAiResponseAsAttachment(msg.text)}
                        className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-emerald-400 border border-zinc-800 rounded text-[9px] font-mono flex items-center gap-1 transition-all cursor-pointer"
                        title="Прикрепить этот ответ к задаче как текстовый файл"
                      >
                        <Paperclip className="w-2.5 h-2.5" />
                        <span>Прикрепить как файл</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDescription(msg.text);
                          handleUpdateProperty({ description: msg.text });
                        }}
                        className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-emerald-400 border border-zinc-800 rounded text-[9px] font-mono flex items-center gap-1 transition-all cursor-pointer"
                        title="Заменить описание задачи текстом ответа"
                      >
                        <FileText className="w-2.5 h-2.5" />
                        <span>В описание</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}

              {isAiLoading && (
                <div className="flex justify-start">
                  <div className="bg-zinc-950 text-zinc-500 border border-zinc-900 rounded-2xl rounded-tl-none p-4 text-xs flex items-center gap-2 font-mono">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                    </span>
                    <span>CYBER-CORE анализирует документы...</span>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Attached files bar for AI Chat */}
            {chatAttachedFiles.length > 0 && (
              <div className="px-4 py-2 bg-purple-950/20 border-t border-purple-500/20 flex items-center gap-2 overflow-x-auto">
                <span className="text-[9px] font-mono text-purple-400 shrink-0 font-bold">Прикреплено ({chatAttachedFiles.length}):</span>
                {chatAttachedFiles.map((file, i) => (
                  <div key={i} className="flex items-center gap-1 bg-purple-900/40 border border-purple-500/30 px-2 py-0.5 rounded text-[10px] text-purple-200 shrink-0">
                    <FileText className="w-3 h-3 text-purple-300" />
                    <span className="truncate max-w-[120px]">{file.name}</span>
                    <button
                      type="button"
                      onClick={() => setChatAttachedFiles(prev => prev.filter((_, idx) => idx !== i))}
                      className="hover:text-rose-400 text-zinc-400 ml-1"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Message input field */}
            <div className="p-4 border-t border-zinc-900 bg-zinc-950 shrink-0">
              <input
                type="file"
                ref={chatFileInputRef}
                onChange={handleChatFileUpload}
                className="hidden"
                multiple
              />
              <div className="flex gap-2 bg-zinc-900 border border-zinc-800 focus-within:border-emerald-500/50 p-1.5 rounded-xl transition-all items-center">
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  className="p-1.5 hover:bg-zinc-800 text-zinc-400 hover:text-purple-400 rounded-lg transition-colors cursor-pointer shrink-0"
                  title="Загрузить документ для анализа ИИ"
                >
                  <Paperclip className="w-4 h-4" />
                </button>
                <input
                  id="chat-input"
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleSendChatMessage();
                  }}
                  placeholder="Задайте вопрос ИИ или прикрепите документ..."
                  className="flex-1 bg-transparent py-1.5 px-2 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
                />
                <button
                  id="send-chat-btn"
                  onClick={() => handleSendChatMessage()}
                  disabled={isAiLoading || (!chatInput.trim() && chatAttachedFiles.length === 0)}
                  className="p-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-zinc-800 text-black disabled:text-zinc-600 rounded-lg transition-colors flex items-center justify-center shadow-[0_0_8px_rgba(16,185,129,0.15)] shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

          </div>

        </div>

      </motion.div>

      {/* File Preview Modal */}
      {previewFile && (
        <FilePreviewModal
          isOpen={showPreviewModal}
          onClose={() => {
            setShowPreviewModal(false);
            setPreviewFile(null);
          }}
          file={previewFile}
          onSendToAi={(fileName, text) => {
            setShowPreviewModal(false);
            handleSendChatMessage(`Проанализируй документ "${fileName}":\n\n${text}`);
          }}
        />
      )}

      {/* Google Doc Create Modal */}
      <GoogleDocCreateModal
        isOpen={showGoogleDocCreateModal}
        onClose={() => setShowGoogleDocCreateModal(false)}
        taskTitle={title || 'Без названия'}
        taskDescription={description}
        currentDocUrl={googleDocUrl}
        onSaveDocUrl={(url) => {
          setGoogleDocUrl(url);
          handleUpdateProperty({ google_doc_url: url });
        }}
      />

      {/* Task Handoff / Pass Task Modal */}
      {isHandoffModalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 text-left">
            
            <div className="flex items-start justify-between border-b border-zinc-850 pb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center text-purple-400 shrink-0">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">Передать задачу / Направить на проверку</h3>
                  <p className="text-xs text-zinc-400">Назначьте следующего ответственного сотрудника</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsHandoffModalOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
                  Кому передать задачу *
                </label>
                <select
                  value={handoffTargetEmpId}
                  onChange={(e) => setHandoffTargetEmpId(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 focus:border-purple-500 rounded-xl text-zinc-200 text-xs font-semibold focus:outline-none transition-colors cursor-pointer"
                >
                  <option value="">Выберите сотрудника / руководителя...</option>
                  {employees.filter(e => e.role !== 'pending').map(emp => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} {emp.id === assignedTo ? '(Текущий)' : ''} {emp.role === 'admin' ? '👑 Админ' : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
                  Цель передачи
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { id: 'check', label: '🔍 На проверку', desc: 'Руководителю или технадзору' },
                    { id: 'continue', label: '⏩ В работу дальше', desc: 'На следующий этап / смежнику' },
                    { id: 'approval', label: '📝 На согласование', desc: 'Согласование документов/сметы' },
                    { id: 'reassign', label: '🔀 Перепоручение', desc: 'Смена исполнителя' },
                  ].map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setHandoffType(item.id as any)}
                      className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                        handoffType === item.id 
                          ? 'bg-purple-950/40 border-purple-500/60 text-purple-200' 
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <div className="text-xs font-bold">{item.label}</div>
                      <div className="text-[10px] text-zinc-500 mt-0.5">{item.desc}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-wider mb-2">
                  Заметка / Пояснение к передаче
                </label>
                <textarea
                  value={handoffNote}
                  onChange={(e) => setHandoffNote(e.target.value)}
                  rows={3}
                  placeholder="Опишите, что сделано и что нужно сделать следующему исполнителю..."
                  className="w-full p-3 bg-zinc-950 border border-zinc-800 focus:border-purple-500 rounded-xl text-zinc-200 text-xs focus:outline-none transition-colors resize-none leading-relaxed"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-850">
              <button
                type="button"
                onClick={() => setIsHandoffModalOpen(false)}
                className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 text-xs font-mono font-bold uppercase rounded-xl transition-colors cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleConfirmHandoff}
                disabled={!handoffTargetEmpId}
                className="px-5 py-2 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white text-xs font-mono font-bold uppercase rounded-xl transition-all shadow-[0_0_15px_rgba(168,85,247,0.3)] cursor-pointer flex items-center gap-2"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Передать и уведомить</span>
              </button>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
