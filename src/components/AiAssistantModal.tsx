import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X, Send, Sparkles, Bot, Volume2, VolumeX, Mic, CheckCircle2, LayoutGrid, Calendar, HelpCircle, PlusCircle, DollarSign, FolderPlus, Zap, Paperclip, FileText, Image as ImageIcon, Trash2, CalendarCheck } from 'lucide-react';
import { Task, Employee, Organization, Project, Expense, SupabaseConfig, Attachment, ProjectDocument, CalendarPlan } from '../types';
import { playTtsVoice } from '../lib/tts';
import { isRolePrivileged } from '../lib/db';

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: Task[];
  employees: Employee[];
  organizations: Organization[];
  projects?: Project[];
  expenses?: Expense[];
  dbConfig?: SupabaseConfig | null;
  currentOrgName: string;
  currentOrgId?: string;
  currentEmployeeId?: string;
  userRole?: string;
  onOpenVoiceRecord?: () => void;
  onAddTask?: (task: Omit<Task, 'id' | 'created_at'>) => void;
  onAddExpense?: (expense: Omit<Expense, 'id' | 'created_at'>) => void;
  onAddProject?: (project: Omit<Project, 'id' | 'created_at'>) => void;
  onAddMeeting?: (meeting: Omit<CalendarPlan, 'id' | 'created_at'>) => void;
}

interface AttachedFile {
  id: string;
  name: string;
  size: string;
  type: string;
  dataUrl: string;
}

interface Message {
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  attachments?: AttachedFile[];
  actionExecuted?: {
    type: 'task' | 'expense' | 'project' | 'meeting';
    title: string;
  };
}

export default function AiAssistantModal({
  isOpen,
  onClose,
  tasks,
  employees,
  organizations,
  projects = [],
  expenses = [],
  dbConfig,
  currentOrgName,
  currentOrgId,
  currentEmployeeId,
  userRole,
  onOpenVoiceRecord,
  onAddTask,
  onAddExpense,
  onAddProject,
  onAddMeeting
}: AiAssistantModalProps) {
  const isPrivileged = isRolePrivileged(userRole);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [activeVoiceMode, setActiveVoiceMode] = useState(false);
  const [voicePulse, setVoicePulse] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState<boolean>(() => {
    const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('charli_voice_enabled') : null;
    return saved !== null ? saved === 'true' : true;
  });
  const [attachedFiles, setAttachedFiles] = useState<AttachedFile[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastPasteTimeRef = useRef<number>(0);
  const isPastingRef = useRef(false);

  const n8nWebhookUrl = dbConfig?.n8n_webhook_url;
  const n8nApiKey = dbConfig?.n8n_api_key;

  const STUB_ERROR_MESSAGE = "⚠️ N8N вебхук не настроен или недоступен. Проверьте интеграцию в настройках.";

  // Initialize greeting
  useEffect(() => {
    if (isOpen) {
      setMessages([
        {
          role: 'assistant',
          text: `N8N ИИ-Терминал готов к работе. Отправьте текстовый запрос, голосовое сообщение или прикрепите файлы (чеки, накладные, ТЗ) для обработки сценарием N8N.`,
          timestamp: new Date()
        }
      ]);
      setActiveVoiceMode(false);
      setAttachedFiles([]);
    }
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  // Handle voice synthesis with customized voice settings or external TTS providers (ElevenLabs / OpenAI)
  const speakText = async (text: string) => {
    if (!isVoiceEnabled) return;
    try {
      setActiveVoiceMode(true);
      setVoicePulse(true);
      await playTtsVoice(
        text,
        () => {
          setActiveVoiceMode(true);
          setVoicePulse(true);
        },
        () => {
          setVoicePulse(false);
          setActiveVoiceMode(false);
        }
      );
    } catch (e) {
      console.warn("Speech synthesis error", e);
      setVoicePulse(false);
      setActiveVoiceMode(false);
    }
  };

  const handleFiles = (filesArr: File[]) => {
    if (!filesArr || filesArr.length === 0) return;

    filesArr.forEach(file => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = (e.target?.result as string) || '';
        const sizeStr = file.size > 1024 * 1024 
          ? `${(file.size / (1024 * 1024)).toFixed(1)} MB` 
          : `${Math.round(file.size / 1024)} KB`;

        const isImg = file.type?.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp)$/i.test(file.name);
        const nowStr = new Date().toLocaleTimeString('ru-RU').replace(/:/g, '-');
        const fileName = file.name && file.name !== 'image.png' && file.name !== 'blob'
          ? file.name 
          : `Скриншот_${nowStr}.png`;

        setAttachedFiles(prev => {
          // Strictly prevent duplicate attachments of the same image/file
          const alreadyExists = prev.some(existing => 
            (dataUrl && existing.dataUrl === dataUrl) || 
            (existing.name === fileName && existing.size === sizeStr)
          );
          if (alreadyExists) return prev;

          return [
            ...prev,
            {
              id: Math.random().toString(36).substring(2, 9),
              name: fileName,
              size: sizeStr,
              type: file.type || (isImg ? 'image/png' : 'application/octet-stream'),
              dataUrl
            }
          ];
        });
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileSelect = (filesList: FileList | null) => {
    if (!filesList || filesList.length === 0) return;
    handleFiles(Array.from(filesList));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePaste = (e: React.ClipboardEvent | ClipboardEvent) => {
    const now = Date.now();
    // Guard against duplicate paste triggers from multiple listeners/bubbling within 1500ms or active lock
    if (isPastingRef.current || now - lastPasteTimeRef.current < 1500) {
      if (typeof (e as any).preventDefault === 'function') (e as any).preventDefault();
      if (typeof (e as any).stopPropagation === 'function') (e as any).stopPropagation();
      return;
    }

    const clipboardData = (e as any).clipboardData || (window as any).clipboardData;
    const items = clipboardData?.items;
    const files = clipboardData?.files;

    const filesToUpload: File[] = [];

    if (items && items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type && item.type.indexOf('image') !== -1) {
          const file = item.getAsFile();
          if (file) {
            const nowStr = new Date().toLocaleTimeString('ru-RU').replace(/:/g, '-');
            const fileName = file.name && file.name !== 'image.png' && file.name !== 'blob'
              ? file.name 
              : `Скриншот_${nowStr}.png`;
            const namedFile = new File([file], fileName, { type: file.type || 'image/png' });
            filesToUpload.push(namedFile);
            // In clipboard, only take the first image stream for a screenshot
            break;
          }
        }
      }
    } else if (files && files.length > 0) {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.type && file.type.indexOf('image') !== -1) {
          filesToUpload.push(file);
          break;
        }
      }
    }

    if (filesToUpload.length > 0) {
      lastPasteTimeRef.current = now;
      isPastingRef.current = true;
      if (typeof (e as any).preventDefault === 'function') (e as any).preventDefault();
      if (typeof (e as any).stopPropagation === 'function') (e as any).stopPropagation();
      handleFiles(filesToUpload);
      setTimeout(() => {
        isPastingRef.current = false;
      }, 1500);
    }
  };

  // Global paste handler while modal is open
  useEffect(() => {
    if (!isOpen) return;

    const handleWindowPaste = (e: ClipboardEvent) => {
      // If the text input is active or target, its own onPaste handler already processed it
      const inputEl = document.getElementById('ai-assistant-text-input');
      if (document.activeElement === inputEl || e.target === inputEl) {
        return;
      }
      const modalEl = document.getElementById('ai-assistant-modal-content');
      if (modalEl && (modalEl.contains(document.activeElement) || (e.target && modalEl.contains(e.target as Node)))) {
        handlePaste(e);
      }
    };

    window.addEventListener('paste', handleWindowPaste);
    return () => window.removeEventListener('paste', handleWindowPaste);
  }, [isOpen]);

  const handleRemoveAttachedFile = (fileId: string) => {
    setAttachedFiles(prev => prev.filter(f => f.id !== fileId));
  };

  const handleSend = async (customMessage?: string) => {
    const textToSend = customMessage || input;
    if ((!textToSend.trim() && attachedFiles.length === 0) || isLoading) return;

    const currentFiles = [...attachedFiles];

    // Build task attachments array
    const taskAttachmentsList: Attachment[] = currentFiles.map(f => ({
      name: f.name,
      url: f.dataUrl,
      size: f.size,
      added_at: new Date().toISOString()
    }));

    // Build project documents array
    const projectDocumentsList: ProjectDocument[] = currentFiles.map(f => ({
      id: Math.random().toString(36).substring(2, 9),
      title: f.name,
      type: 'other',
      url: f.dataUrl,
      file_name: f.name,
      created_at: new Date().toISOString()
    }));

    // Add user message with attached files
    const userMsg: Message = {
      role: 'user',
      text: textToSend.trim() || (currentFiles.length > 0 ? `[Загружено файлов: ${currentFiles.length}]` : ''),
      timestamp: new Date(),
      attachments: currentFiles
    };

    setMessages(prev => [...prev, userMsg]);
    if (!customMessage) setInput('');
    setAttachedFiles([]);
    setIsLoading(true);

    // Standard N8N payload: { user_id, organization_id, text, audio_base64 }
    const n8nPayload = {
      user_id: currentEmployeeId || '',
      organization_id: currentOrgId || (organizations && organizations[0]?.id) || '',
      text: textToSend.trim(),
      audio_base64: null as string | null,
      attachments: currentFiles.length > 0 ? currentFiles : undefined
    };
    const targetWebhookUrl = n8nWebhookUrl || (typeof localStorage !== 'undefined' ? localStorage.getItem('n8n_webhook_url') : null);

    let replyText = '';
    let executedAction: { type: 'task' | 'expense' | 'project' | 'meeting'; title: string } | undefined = undefined;

    try {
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
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
              const audioBlob = await res.blob();
              if (isVoiceEnabled) {
                try {
                  const audioUrl = URL.createObjectURL(audioBlob);
                  const audio = new Audio(audioUrl);
                  await audio.play();
                } catch (e) {
                  console.warn('Audio playback error:', e);
                }
              }
              replyText = 'Голосовой ответ N8N получен.';
              n8nHandled = true;
            } else {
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

                // Handle actions if returned by N8N
                if (n8nData.action === 'create_task' && n8nData.task && onAddTask) {
                  onAddTask({
                    title: n8nData.task.title || 'Новая задача из N8N',
                    description: n8nData.task.description || '',
                    status: 'todo',
                    priority: n8nData.task.priority || 'medium',
                    assigned_to: '',
                    due_date: new Date().toISOString().split('T')[0],
                    attachments: taskAttachmentsList
                  });
                  executedAction = { type: 'task', title: n8nData.task.title };
                } else if (n8nData.action === 'create_expense' && n8nData.expense && onAddExpense) {
                  onAddExpense({
                    title: n8nData.expense.title || 'Новый расход',
                    amount: Number(n8nData.expense.amount) || 0,
                    category: n8nData.expense.category || 'other',
                    payment_type: 'company',
                    status: 'unallocated',
                    created_by: currentEmployeeId || '',
                    date: new Date().toISOString().split('T')[0],
                    notes: n8nData.expense.notes || '',
                    receipt_url: currentFiles[0]?.dataUrl || undefined,
                    receipt_name: currentFiles[0]?.name || undefined
                  });
                  executedAction = { type: 'expense', title: `${n8nData.expense.title} (${n8nData.expense.amount} ₽)` };
                } else if (n8nData.action === 'create_project' && n8nData.project && onAddProject) {
                  onAddProject({
                    name: n8nData.project.name || 'Новый проект',
                    description: n8nData.project.description || '',
                    budget: Number(n8nData.project.budget) || 0,
                    category: n8nData.project.category || 'general',
                    status: 'active',
                    documents: projectDocumentsList
                  });
                  executedAction = { type: 'project', title: n8nData.project.name };
                } else if (n8nData.action === 'create_meeting' && n8nData.meeting && onAddMeeting) {
                  const meetingDate = n8nData.meeting.date || new Date().toISOString().split('T')[0];
                  onAddMeeting({
                    title: n8nData.meeting.title || 'Встреча',
                    description: n8nData.meeting.description || '',
                    date: meetingDate,
                    linked_task_ids: [],
                    reminder_type: 'datetime',
                    reminder_datetime: n8nData.meeting.reminder_datetime || n8nData.meeting.time || '14:00',
                    reminder_location: n8nData.meeting.reminder_location || n8nData.meeting.location || 'Офис',
                    meeting_type: n8nData.meeting.meeting_type || 'offline',
                    meeting_link: n8nData.meeting.meeting_link || undefined,
                    created_by: currentEmployeeId,
                    participants: currentEmployeeId ? [{ employee_id: currentEmployeeId, status: 'accepted' }] : []
                  });
                  executedAction = { type: 'meeting', title: n8nData.meeting.title || 'Встреча' };
                }
              }
            }
          }
        } catch (err) {
          console.warn('Direct N8N call failed:', err);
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
            const contentType = proxyRes.headers.get('content-type') || '';
            if (contentType.includes('audio/') || contentType.includes('application/octet-stream')) {
              const audioBlob = await proxyRes.blob();
              if (isVoiceEnabled) {
                try {
                  const audioUrl = URL.createObjectURL(audioBlob);
                  const audio = new Audio(audioUrl);
                  await audio.play();
                } catch (e) {
                  console.warn('Audio playback error:', e);
                }
              }
              replyText = 'Голосовой ответ N8N получен.';
              n8nHandled = true;
            } else {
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

                if (n8nData.action === 'create_task' && n8nData.task && onAddTask) {
                  onAddTask({
                    title: n8nData.task.title || 'Новая задача из N8N',
                    description: n8nData.task.description || '',
                    status: 'todo',
                    priority: n8nData.task.priority || 'medium',
                    assigned_to: '',
                    due_date: new Date().toISOString().split('T')[0],
                    attachments: taskAttachmentsList
                  });
                  executedAction = { type: 'task', title: n8nData.task.title };
                } else if (n8nData.action === 'create_expense' && n8nData.expense && onAddExpense) {
                  onAddExpense({
                    title: n8nData.expense.title || 'Новый расход',
                    amount: Number(n8nData.expense.amount) || 0,
                    category: n8nData.expense.category || 'other',
                    payment_type: 'company',
                    status: 'unallocated',
                    created_by: currentEmployeeId || '',
                    date: new Date().toISOString().split('T')[0],
                    notes: n8nData.expense.notes || '',
                    receipt_url: currentFiles[0]?.dataUrl || undefined,
                    receipt_name: currentFiles[0]?.name || undefined
                  });
                  executedAction = { type: 'expense', title: `${n8nData.expense.title} (${n8nData.expense.amount} ₽)` };
                } else if (n8nData.action === 'create_project' && n8nData.project && onAddProject) {
                  onAddProject({
                    name: n8nData.project.name || 'Новый проект',
                    description: n8nData.project.description || '',
                    budget: Number(n8nData.project.budget) || 0,
                    category: n8nData.project.category || 'general',
                    status: 'active',
                    documents: projectDocumentsList
                  });
                  executedAction = { type: 'project', title: n8nData.project.name };
                } else if (n8nData.action === 'create_meeting' && n8nData.meeting && onAddMeeting) {
                  const meetingDate = n8nData.meeting.date || new Date().toISOString().split('T')[0];
                  onAddMeeting({
                    title: n8nData.meeting.title || 'Встреча',
                    description: n8nData.meeting.description || '',
                    date: meetingDate,
                    linked_task_ids: [],
                    reminder_type: 'datetime',
                    reminder_datetime: n8nData.meeting.reminder_datetime || n8nData.meeting.time || '14:00',
                    reminder_location: n8nData.meeting.reminder_location || n8nData.meeting.location || 'Офис',
                    meeting_type: n8nData.meeting.meeting_type || 'offline',
                    meeting_link: n8nData.meeting.meeting_link || undefined,
                    created_by: currentEmployeeId,
                    participants: currentEmployeeId ? [{ employee_id: currentEmployeeId, status: 'accepted' }] : []
                  });
                  executedAction = { type: 'meeting', title: n8nData.meeting.title || 'Встреча' };
                }
              }
            }
          }
        } catch (err) {
          console.warn('Server proxy call failed:', err);
        }
      }

      // If N8N webhook is missing or fails (500/404/timeout):
      // STRICT MANDATE: Output strictly the stub message
      if (!n8nHandled || !replyText || replyText.trim() === '') {
        replyText = STUB_ERROR_MESSAGE;
      }

      // 3. Parse reply for inline JSON triggers
      if (replyText) {
        // Parse Meeting JSON
        const meetingMatch = replyText.match(/\[CREATE_MEETING_JSON:\s*(\{.*?\})\]/s);
        if (meetingMatch) {
          try {
            const parsed = JSON.parse(meetingMatch[1]);
            replyText = replyText.replace(/\[CREATE_MEETING_JSON:\s*(\{.*?\})\]/s, '').trim();
            if (onAddMeeting && parsed.title) {
              const meetingDate = parsed.date || new Date().toISOString().split('T')[0];
              onAddMeeting({
                title: parsed.title,
                description: parsed.description || '',
                date: meetingDate,
                linked_task_ids: [],
                reminder_type: 'datetime',
                reminder_datetime: parsed.reminder_datetime || parsed.time || '14:00',
                reminder_location: parsed.reminder_location || parsed.location || 'Офис',
                meeting_type: parsed.meeting_type || (parsed.meeting_link ? 'online' : 'offline'),
                meeting_link: parsed.meeting_link || undefined,
                created_by: currentEmployeeId,
                participants: currentEmployeeId ? [{ employee_id: currentEmployeeId, status: 'accepted' }] : []
              });
              executedAction = { type: 'meeting', title: parsed.title };
            }
          } catch (e) {
            console.error("Failed to parse meeting JSON", e);
          }
        }

        // Parse Task JSON
        const taskMatch = replyText.match(/\[CREATE_TASK_JSON:\s*(\{.*?\})\]/s);
        if (taskMatch) {
          try {
            const parsed = JSON.parse(taskMatch[1]);
            replyText = replyText.replace(/\[CREATE_TASK_JSON:\s*(\{.*?\})\]/s, '').trim();
            if (onAddTask && parsed.title) {
              onAddTask({
                title: parsed.title,
                description: parsed.description || '',
                status: 'todo',
                priority: parsed.priority || 'medium',
                assigned_to: '',
                due_date: parsed.due_date || new Date().toISOString().split('T')[0],
                attachments: taskAttachmentsList
              });
              executedAction = { type: 'task', title: parsed.title };
            }
          } catch (e) {
            console.error("Failed to parse task JSON", e);
          }
        }

        // Parse Expense JSON
        const expenseMatch = replyText.match(/\[CREATE_EXPENSE_JSON:\s*(\{.*?\})\]/s);
        if (expenseMatch) {
          try {
            const parsed = JSON.parse(expenseMatch[1]);
            replyText = replyText.replace(/\[CREATE_EXPENSE_JSON:\s*(\{.*?\})\]/s, '').trim();
            if (onAddExpense && parsed.title) {
              onAddExpense({
                title: parsed.title,
                amount: Number(parsed.amount) || 0,
                category: parsed.category || 'materials',
                payment_type: 'company',
                status: 'unallocated',
                created_by: employees[0]?.id || '',
                linked_project_name: parsed.linked_project_name || '',
                date: new Date().toISOString().split('T')[0],
                notes: parsed.notes || 'Добавлено через ИИ-Агента',
                receipt_url: currentFiles[0]?.dataUrl || undefined,
                receipt_name: currentFiles[0]?.name || undefined
              });
              executedAction = { type: 'expense', title: `${parsed.title} (${parsed.amount || 0} ₽)` };
            }
          } catch (e) {
            console.error("Failed to parse expense JSON", e);
          }
        }

        // Parse Project JSON
        const projectMatch = replyText.match(/\[CREATE_PROJECT_JSON:\s*(\{.*?\})\]/s);
        if (projectMatch) {
          try {
            const parsed = JSON.parse(projectMatch[1]);
            replyText = replyText.replace(/\[CREATE_PROJECT_JSON:\s*(\{.*?\})\]/s, '').trim();
            if (onAddProject && parsed.name) {
              onAddProject({
                name: parsed.name,
                description: parsed.description || '',
                budget: Number(parsed.budget) || 0,
                category: parsed.category || 'general',
                status: 'active',
                documents: projectDocumentsList
              });
              executedAction = { type: 'project', title: parsed.name };
            }
          } catch (e) {
            console.error("Failed to parse project JSON", e);
          }
        }

        const botMsg: Message = {
          role: 'assistant',
          text: replyText,
          timestamp: new Date(),
          actionExecuted: executedAction
        };
        setMessages(prev => [...prev, botMsg]);
        speakText(replyText);
      }
    } catch (e) {
      setMessages(prev => [...prev, {
        role: 'assistant',
        text: STUB_ERROR_MESSAGE,
        timestamp: new Date()
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030303]/90 backdrop-blur-xl animate-fade-in">
      
      {/* Background radial glow */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,129,0.06)_0%,transparent_70%)] pointer-events-none" />

      {/* Main dialog box */}
      <div id="ai-assistant-modal-content" className="relative w-full max-w-2xl bg-zinc-950/85 border border-zinc-850 hover:border-emerald-500/10 rounded-3xl shadow-[0_0_50px_rgba(16,185,129,0.05)] overflow-hidden flex flex-col md:grid md:grid-cols-5 h-[85vh] md:h-[580px] max-h-[90vh] transition-all duration-300">
        
        {/* Dynamic top edge gradient */}
        <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-emerald-500 via-amber-400 to-orange-500 animate-pulse" />

        {/* Column 1: Cyber core / AI Visual Animation */}
        <div className="hidden md:flex bg-[#080808]/70 md:border-r border-zinc-900 p-6 flex-col items-center justify-center text-center space-y-4 md:col-span-2 relative">
          
          <div className="absolute top-4 left-4 flex items-center gap-1.5 text-[9px] font-mono font-bold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-full uppercase">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />
            <span>{n8nWebhookUrl ? 'N8N AGENT ONLINE' : 'AI CORE LIVE'}</span>
          </div>

          {/* Futuristic sci-fi AI animation */}
          <div className="relative w-36 h-36 flex items-center justify-center">
            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 15, ease: "linear" }}
              className="absolute inset-0 rounded-full border-2 border-dashed border-emerald-500/20 shadow-[0_0_20px_rgba(16,185,129,0.05)]"
            />
            
            <motion.div
              animate={{ rotate: -360 }}
              transition={{ repeat: Infinity, duration: 8, ease: "linear" }}
              className="absolute w-[80%] h-[80%] rounded-full border border-double border-emerald-400/30"
            />
            
            <motion.div
              animate={{ 
                scale: voicePulse ? [1, 1.15, 0.95, 1.1, 1] : [1, 1.05, 1],
                borderColor: voicePulse ? ['rgba(16,185,129,0.4)', 'rgba(245,158,11,0.5)', 'rgba(16,185,129,0.4)'] : 'rgba(16,185,129,0.3)'
              }}
              transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
              className="absolute w-[60%] h-[60%] rounded-full border-2 border-emerald-500/40 flex items-center justify-center bg-emerald-500/5 shadow-[0_0_30px_rgba(16,185,129,0.15)]"
            >
              {n8nWebhookUrl ? (
                <Zap className={`w-8 h-8 text-orange-400 ${voicePulse ? 'animate-bounce' : ''}`} />
              ) : (
                <Bot className={`w-8 h-8 text-emerald-400 ${voicePulse ? 'animate-bounce' : ''}`} />
              )}
            </motion.div>

            <motion.div
              animate={{ rotate: 360 }}
              transition={{ repeat: Infinity, duration: 4, ease: "linear" }}
              className="absolute w-full h-full pointer-events-none"
            >
              <div className="absolute top-0 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#10b981]" />
            </motion.div>
          </div>

          <div className="space-y-1">
            <h4 className="text-xs font-display font-bold text-zinc-100 uppercase tracking-wider">
              {n8nWebhookUrl ? 'ИИ-Агент N8N' : 'Голосовой Ассистент'}
            </h4>
            <p className="text-[10px] text-zinc-400 leading-relaxed max-w-[190px] mx-auto font-medium">
              Озвучивание ответов и автоматическое управление задачами, проектами, расходами, ВСТРЕЧАМИ и ПЛАНОМ НА ДЕНЬ.
            </p>
          </div>

          <button
            id="voice-synthesis-mute-toggle"
            type="button"
            onClick={() => {
              const nextState = !isVoiceEnabled;
              setIsVoiceEnabled(nextState);
              localStorage.setItem('charli_voice_enabled', String(nextState));
              if (!nextState) {
                try {
                  if (window.speechSynthesis) window.speechSynthesis.cancel();
                } catch {}
                setVoicePulse(false);
                setActiveVoiceMode(false);
              }
            }}
            className={`w-full px-4 py-2 rounded-xl border text-xs font-mono font-bold uppercase transition-all flex items-center justify-center gap-2 cursor-pointer shadow-sm ${
              isVoiceEnabled
                ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-400 hover:bg-emerald-950/60 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
                : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
            }`}
            title="Озвучивание ответов ассистента"
          >
            {isVoiceEnabled ? (
              <>
                <Volume2 className={`w-4 h-4 text-emerald-400 ${voicePulse ? 'animate-bounce' : ''}`} />
                <span>ОЗВУЧКА: ВКЛ</span>
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse ml-0.5" />
              </>
            ) : (
              <>
                <VolumeX className="w-4 h-4 text-zinc-500" />
                <span>ОЗВУЧКА: ВЫКЛ</span>
                <span className="w-2 h-2 rounded-full bg-zinc-600 ml-0.5" />
              </>
            )}
          </button>
        </div>

        {/* Column 2: Conversational Chat logs */}
        <div 
          className="flex-1 flex flex-col min-h-0 md:col-span-3"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer?.files?.length) {
              handleFiles(Array.from(e.dataTransfer.files));
            }
          }}
        >
          
          {/* Header */}
          <div className="px-5 py-4 border-b border-zinc-900 flex items-center justify-between bg-zinc-950/30">
            <div className="flex items-center gap-2">
              <div className="p-1.5 bg-emerald-500/10 text-emerald-400 rounded-lg border border-emerald-500/20">
                <Sparkles className="w-3.5 h-3.5" />
              </div>
              <div>
                <h3 className="text-xs font-display font-bold text-zinc-200 uppercase tracking-wide">
                  {n8nWebhookUrl ? 'Диалог с N8N ИИ-Агентом' : 'Диалог с Ассистентом'}
                </h3>
                <p className="text-[9px] font-mono text-zinc-500 uppercase">{currentOrgName}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-2">
              <button
                id="voice-toggle-mobile"
                type="button"
                onClick={() => {
                  const nextState = !isVoiceEnabled;
                  setIsVoiceEnabled(nextState);
                  localStorage.setItem('charli_voice_enabled', String(nextState));
                  if (!nextState) {
                    try {
                      if (window.speechSynthesis) window.speechSynthesis.cancel();
                    } catch {}
                    setVoicePulse(false);
                    setActiveVoiceMode(false);
                  }
                }}
                className={`md:hidden px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase flex items-center gap-1.5 transition-all ${
                  isVoiceEnabled
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-400'
                    : 'bg-zinc-900 border-zinc-800 text-zinc-500'
                }`}
                title="Озвучивание ответов ассистента"
              >
                {isVoiceEnabled ? <Volume2 className="w-3 h-3 text-emerald-400" /> : <VolumeX className="w-3 h-3 text-zinc-500" />}
                <span>{isVoiceEnabled ? 'ОЗВУЧКА: ВКЛ' : 'ВЫКЛ'}</span>
              </button>

              <button
                id="close-ai-assistant-btn"
                onClick={() => {
                  try {
                    if (window.speechSynthesis) window.speechSynthesis.cancel();
                  } catch {}
                  onClose();
                }}
                className="p-1.5 hover:bg-zinc-900 text-zinc-400 hover:text-zinc-100 rounded-xl border border-zinc-900 transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <AnimatePresence initial={false}>
              {messages.map((m, index) => (
                <motion.div
                  id={`ai-message-${index}`}
                  key={index}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`max-w-[85%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-emerald-600 text-black font-semibold rounded-tr-none'
                      : 'bg-zinc-900 text-zinc-200 rounded-tl-none border border-zinc-850'
                  }`}>
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-1.5 text-[9px] font-mono font-bold text-emerald-400 uppercase tracking-widest mb-1.5 pb-1 border-b border-zinc-800/50">
                        {n8nWebhookUrl ? <Zap className="w-3 h-3 text-orange-400" /> : <Bot className="w-3 h-3 text-emerald-400" />}
                        <span>{n8nWebhookUrl ? 'N8N AI AGENT' : 'CHARLI ASSISTANT'}</span>
                      </div>
                    )}
                    <p className="whitespace-pre-line leading-relaxed">{m.text}</p>

                    {/* Render message attachments */}
                    {m.attachments && m.attachments.length > 0 && (
                      <div className="mt-2 space-y-2 border-t border-black/10 pt-2">
                        {m.attachments.map((att) => {
                          const isImg = att.type?.startsWith('image/') || att.dataUrl?.startsWith('data:image') || /\.(png|jpe?g|webp|gif)$/i.test(att.name);
                          return (
                            <div key={att.id} className="space-y-1">
                              {isImg && att.dataUrl && (
                                <div className="rounded-xl overflow-hidden border border-black/15 bg-black/20 max-w-xs shadow-sm">
                                  <img 
                                    src={att.dataUrl} 
                                    alt={att.name} 
                                    className="max-h-56 w-auto rounded-lg object-contain cursor-pointer hover:opacity-95 transition-opacity"
                                    onClick={() => {
                                      const w = window.open('');
                                      if (w) {
                                        w.document.write(`<img src="${att.dataUrl}" style="max-width:100%;height:auto;margin:auto;display:block;" />`);
                                        w.document.body.style.background = '#0a0a0c';
                                      }
                                    }}
                                    title="Нажмите, чтобы открыть изображение"
                                  />
                                </div>
                              )}
                              <div
                                className={`flex items-center gap-1.5 p-1.5 rounded-lg text-[10px] font-mono ${
                                  m.role === 'user' ? 'bg-emerald-700/30 text-emerald-950 font-medium' : 'bg-zinc-800 text-zinc-300'
                                }`}
                              >
                                {isImg ? <ImageIcon className="w-3 h-3 shrink-0" /> : <Paperclip className="w-3 h-3 shrink-0" />}
                                <span className="truncate max-w-[170px]">{att.name}</span>
                                <span className="opacity-70 text-[9px]">({att.size})</span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Action Execution Badge */}
                    {m.actionExecuted && (
                      <div className="mt-2.5 p-2 bg-emerald-950/40 border border-emerald-500/30 rounded-xl flex items-center gap-2 text-[10px] font-mono font-bold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <span>
                          {m.actionExecuted.type === 'meeting' && `Запланирована встреча: "${m.actionExecuted.title}"`}
                          {m.actionExecuted.type === 'task' && `Создана задача: "${m.actionExecuted.title}"`}
                          {m.actionExecuted.type === 'expense' && `Внесен расход: "${m.actionExecuted.title}"`}
                          {m.actionExecuted.type === 'project' && `Создан проект: "${m.actionExecuted.title}"`}
                        </span>
                      </div>
                    )}

                    <span className={`text-[8px] font-mono block text-right mt-1.5 ${
                      m.role === 'user' ? 'text-emerald-950/70' : 'text-zinc-500'
                    }`}>
                      {m.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                </motion.div>
              ))}

              {isLoading && (
                <motion.div
                  id="ai-loading-indicator"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="flex justify-start"
                >
                  <div className="bg-zinc-900 border border-zinc-850 text-zinc-400 rounded-2xl rounded-tl-none p-3.5 text-xs flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" style={{ animationDelay: '300ms' }} />
                    <span className="font-mono text-[9px] uppercase tracking-wider text-zinc-500">
                      {n8nWebhookUrl ? 'Запрос к N8N ИИ-Агенту...' : 'Обработка запроса ИИ...'}
                    </span>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
            <div ref={messagesEndRef} />
          </div>

          {/* Attached Files Badges Preview before send */}
          {attachedFiles.length > 0 && (
            <div className="px-4 pt-2.5 flex flex-wrap gap-2 bg-zinc-950/80 border-t border-zinc-900/60">
              {attachedFiles.map((file) => (
                <div
                  key={file.id}
                  className="flex items-center gap-1.5 px-2.5 py-1 bg-zinc-900 border border-zinc-800 text-zinc-200 rounded-xl text-[10px] font-mono group"
                >
                  {file.type?.startsWith('image/') && file.dataUrl ? (
                    <img src={file.dataUrl} alt={file.name} className="w-5 h-5 rounded object-cover border border-zinc-700 shrink-0" />
                  ) : file.type?.startsWith('image/') ? (
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  ) : (
                    <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  )}
                  <span className="truncate max-w-[140px] font-semibold">{file.name}</span>
                  <span className="text-[9px] text-zinc-500">({file.size})</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachedFile(file.id)}
                    className="p-0.5 hover:text-rose-400 text-zinc-500 transition-colors ml-0.5 cursor-pointer"
                    title="Удалить прикрепленный файл"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Input field */}
          <div className="p-4 bg-zinc-950/80 border-t border-zinc-900 shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="file"
                ref={fileInputRef}
                onChange={(e) => handleFileSelect(e.target.files)}
                multiple
                accept="image/*,application/pdf,.doc,.docx,.txt,.xls,.xlsx"
                className="hidden"
              />

              <button
                id="ai-attach-file-btn"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="p-2.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-emerald-400 border border-zinc-850 hover:border-emerald-500/30 rounded-xl transition-all cursor-pointer relative group shrink-0"
                title="Прикрепить чеки, документы, ТЗ или скриншоты"
              >
                <Paperclip className="w-4 h-4" />
                {attachedFiles.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-emerald-500 text-black text-[9px] font-bold rounded-full flex items-center justify-center">
                    {attachedFiles.length}
                  </span>
                )}
              </button>

              <input
                id="ai-assistant-text-input"
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onPaste={(e) => {
                  const clip = e.clipboardData;
                  const hasImage = clip?.items && Array.from(clip.items).some(item => item.type && item.type.startsWith('image/'));
                  if (hasImage) {
                    e.preventDefault();
                    e.stopPropagation();
                    handlePaste(e);
                  }
                }}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                placeholder="Напишите команду или вставьте скриншот (Ctrl+V)..."
                className="flex-1 px-4 py-2.5 bg-zinc-900 border border-zinc-850 focus:border-emerald-500 rounded-xl text-zinc-100 placeholder-zinc-600 focus:outline-none transition-colors text-xs font-semibold"
              />

              {onOpenVoiceRecord && (
                <button
                  id="ai-assistant-voice-task-btn"
                  type="button"
                  onClick={onOpenVoiceRecord}
                  className="p-2.5 bg-orange-500/15 hover:bg-orange-500/25 text-orange-400 hover:text-orange-300 border border-orange-500/30 rounded-xl transition-all cursor-pointer shrink-0"
                  title="Записать задачу голосом в N8N (MediaRecorder)"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}

              <button
                id="ai-assistant-send-btn"
                type="submit"
                disabled={(!input.trim() && attachedFiles.length === 0) || isLoading}
                className="p-2.5 bg-emerald-600 hover:bg-emerald-500 text-black font-bold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>

        </div>

      </div>
    </div>
  );
}
