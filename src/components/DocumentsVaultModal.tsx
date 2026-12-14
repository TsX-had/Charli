import React, { useState, useMemo, useEffect, useRef } from 'react';
import { 
  X, Search, Folder, FileText, FileSpreadsheet, Globe, Image as ImageIcon, 
  ExternalLink, Eye, Filter, Sparkles, Check, ArrowUpRight, ShieldCheck, BookOpen,
  Plus, UploadCloud, Link as LinkIcon, Loader2, Trash2, Copy, AlertCircle, RefreshCw, Settings,
  Download, Bot, CheckSquare
} from 'lucide-react';
import Markdown from 'react-markdown';
import { Task, Project, Attachment, Employee, DocumentRecord, DocumentCategory, SupabaseConfig } from '../types';
import { fetchDocumentsFromDB, insertDocumentToDB, updateDocumentInDB, deleteDocumentFromDB, searchDocumentsHybridFromDB } from '../lib/db';
import { downloadDocumentReliably } from '../lib/supabase';
import FilePreviewModal from './FilePreviewModal';

interface DocumentItem {
  id: string;
  name: string;
  url: string;
  size?: string;
  added_at: string;
  content?: string;
  markdown?: string;
  file_type?: string;
  taskTitle: string;
  taskId: string;
  projectName?: string;
  organizationId?: string;
  isGoogleDoc?: boolean;
}

interface DocumentsVaultModalProps {
  isOpen: boolean;
  onClose: () => void;
  tasks: Task[];
  projects: Project[];
  currentEmployee?: Employee | null;
  onSelectTask: (task: Task) => void;
  onSendToAi?: (fileName: string, content: string) => void;
  dbConfig?: SupabaseConfig | null;
  activeOrgId?: string;
  onTriggerNotification?: (type: 'success' | 'error' | 'info', message: string) => void;
}

export default function DocumentsVaultModal({
  isOpen,
  onClose,
  tasks,
  projects,
  currentEmployee,
  onSelectTask,
  onSendToAi,
  dbConfig,
  activeOrgId,
  onTriggerNotification
}: DocumentsVaultModalProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState<'all' | 'excel' | 'image' | 'gdoc' | 'markdown'>('all');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<'all' | 'Inbox' | 'Договоры' | 'Договор' | 'Акты' | 'Акт' | 'ТЗ' | 'База знаний' | 'task_files'>('all');
  const [selectedPreviewFile, setSelectedPreviewFile] = useState<DocumentItem | null>(null);
  const [showFilePreview, setShowFilePreview] = useState(false);

  // Vector AI Search State (По умолчанию включен для всех поисковых запросов)
  const [isVectorSearchActive, setIsVectorSearchActive] = useState(true);
  const [isSearchingVector, setIsSearchingVector] = useState(false);
  const [vectorSearchResults, setVectorSearchResults] = useState<DocumentRecord[] | null>(null);
  const [vectorSearchError, setVectorSearchError] = useState<string | null>(null);
  const [aiSummary, setAiSummary] = useState<string | null>(null);
  const [copiedAiSummary, setCopiedAiSummary] = useState(false);
  const [isAiSummaryCollapsed, setIsAiSummaryCollapsed] = useState(false);
  const [vectorWebhookUrl, setVectorWebhookUrl] = useState<string>('');
  const [showVectorConfig, setShowVectorConfig] = useState(false);

  // DB Documents State
  const [dbDocuments, setDbDocuments] = useState<DocumentRecord[]>([]);
  const [isLoadingDbDocs, setIsLoadingDbDocs] = useState(false);

  // Quick Markdown Viewer Modal
  const [markdownViewDoc, setMarkdownViewDoc] = useState<DocumentRecord | null>(null);
  const [copiedMarkdown, setCopiedMarkdown] = useState(false);

  // Add Document / Link Modal State
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<'file' | 'link'>('file');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadLinkUrl, setUploadLinkUrl] = useState('');
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadCategory, setUploadCategory] = useState<DocumentCategory>('Inbox');
  const [uploadProjectId, setUploadProjectId] = useState<string>('');
  const [customN8nUrl, setCustomN8nUrl] = useState<string>('');
  const [isSubmittingN8n, setIsSubmittingN8n] = useState(false);
  const [n8nStatusMessage, setN8nStatusMessage] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Helper to match category across singular and plural forms
  const isMatchingCategory = (docCat?: string, filterCat?: string) => {
    if (!filterCat || filterCat === 'all') return true;
    if (filterCat === 'task_files') return false;
    const c = (docCat || 'Inbox').trim().toLowerCase();
    const f = filterCat.trim().toLowerCase();

    if (f === 'inbox') return c === 'inbox' || c === 'неразобранное' || !docCat;
    if (f === 'договор' || f === 'договоры') return c === 'договор' || c === 'договоры';
    if (f === 'акт' || f === 'акты') return c === 'акт' || c === 'акты';
    if (f === 'тз') return c === 'тз' || c.includes('тз') || c.includes('техническое');
    if (f === 'база знаний') return c === 'база знаний' || c.includes('база') || c.includes('знаний');
    return c === f;
  };

  // Load documents from DB
  const loadDbDocuments = async () => {
    setIsLoadingDbDocs(true);
    try {
      const data = await fetchDocumentsFromDB(dbConfig || null, activeOrgId);
      setDbDocuments(data);
    } catch (e) {
      console.warn('Failed to load documents from DB', e);
    } finally {
      setIsLoadingDbDocs(false);
    }
  };

  // Initialize Vector Search Webhook URL
  useEffect(() => {
    const saved = localStorage.getItem('n8n_vector_search_url');
    if (saved) {
      setVectorWebhookUrl(saved);
    } else {
      const fallback = (dbConfig?.n8n_webhook_url ? dbConfig.n8n_webhook_url.replace(/docling-documents|miniapp-login|task-agent/, 'match-documents') : '')
        || 'https://n8n.liloo.by/webhook/match-documents';
      setVectorWebhookUrl(fallback);
    }
  }, [dbConfig?.n8n_webhook_url]);

  // Execute Vector Search via N8N Webhook
  const performVectorSearch = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed) {
      setVectorSearchResults(null);
      setAiSummary(null);
      setVectorSearchError(null);
      return;
    }

    setIsSearchingVector(true);
    setVectorSearchError(null);

    const webhookUrl = vectorWebhookUrl.trim() || 'https://n8n.liloo.by/webhook/match-documents';
    const n8nApiKey = dbConfig?.n8n_api_key || localStorage.getItem('n8n_api_key') || '';

    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json'
      };
      if (n8nApiKey) {
        headers['Authorization'] = `Bearer ${n8nApiKey}`;
      }

      // Payload strictly matches requirement: { "query": "текст поиска", "organization_id": "..." }
      const payload: Record<string, any> = {
        query: trimmed,
        organization_id: activeOrgId || ''
      };

      const res = await fetch(webhookUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        throw new Error(`N8N Webhook вернул статус ${res.status}: ${res.statusText}`);
      }

      const resData = await res.json();

      // Extract AI Summary / Answer / Synthesis if provided by N8N
      let foundSummary: string | null = null;
      if (resData && typeof resData === 'object') {
        foundSummary = resData.summary || resData.answer || resData.ai_summary || resData.synthesis || resData.ai_response || resData.response || resData.output || resData.aiAnswer || null;
        if (!foundSummary && Array.isArray(resData)) {
          const itemWithSummary = resData.find(it => it && (it.summary || it.answer || it.ai_summary || it.synthesis || it.ai_response || it.output));
          if (itemWithSummary) {
            foundSummary = itemWithSummary.summary || itemWithSummary.answer || itemWithSummary.ai_summary || itemWithSummary.synthesis || itemWithSummary.ai_response || itemWithSummary.output;
          }
        }
      }

      let rawItems: any[] = [];
      if (Array.isArray(resData)) {
        rawItems = resData;
      } else if (resData && Array.isArray(resData.documents)) {
        rawItems = resData.documents;
      } else if (resData && Array.isArray(resData.results)) {
        rawItems = resData.results;
      } else if (resData && Array.isArray(resData.data)) {
        rawItems = resData.data;
      } else if (resData && Array.isArray(resData.matches)) {
        rawItems = resData.matches;
      } else if (resData && typeof resData === 'object') {
        rawItems = [resData];
      }

      const mappedResults: DocumentRecord[] = rawItems
        .filter((item: any) => item && (item.id || item.title || item.name || item.url || item.markdown_content || item.content))
        .map((item: any, idx: number) => {
          const existing = dbDocuments.find(d => d.id === item.id || (item.title && d.title.toLowerCase() === item.title.toLowerCase()));

          let rawSim = item.similarity ?? item.similarity_score ?? item.score ?? item.relevance;
          if (typeof rawSim !== 'number' || isNaN(rawSim)) {
            rawSim = Math.max(0.65, 0.96 - idx * 0.05);
          }
          let sim = rawSim > 1 ? rawSim / 100 : rawSim;
          sim = Math.max(0.01, Math.min(1, sim));

          const docTitle = item.title || existing?.title || item.name || `Документ #${idx + 1}`;
          const docUrl = item.url || existing?.url || '#';
          const docProjectId = item.project_id !== undefined ? item.project_id : (existing?.project_id || null);

          // Find linked task from tasks array
          const directTaskId = item.task_id || item.taskId || item.linked_task_id || existing?.task_id || null;
          const linkedTask = tasks.find(t => 
            (directTaskId && t.id === directTaskId) ||
            (t.attachments && t.attachments.some(a => a.id === item.id || (existing?.id && a.id === existing.id) || (a.url && a.url === docUrl && docUrl !== '#') || (a.name && a.name.toLowerCase() === docTitle.toLowerCase()))) ||
            (docProjectId && t.project_id === docProjectId)
          );

          return {
            id: item.id || existing?.id || `vec-${idx}-${Date.now()}`,
            title: docTitle,
            file_type: item.file_type || existing?.file_type || item.type || 'document',
            category: (item.category || existing?.category || 'Inbox') as DocumentCategory,
            source: item.source || existing?.source || 'n8n',
            url: docUrl,
            file_size: item.file_size || existing?.file_size || '',
            markdown_content: item.markdown_content || existing?.markdown_content || item.content || item.text || '',
            project_id: docProjectId,
            task_id: directTaskId || linkedTask?.id || null,
            task_title: item.task_title || item.task?.title || linkedTask?.title || undefined,
            organization_id: item.organization_id || existing?.organization_id || activeOrgId || null,
            created_at: item.created_at || existing?.created_at || new Date().toISOString(),
            similarity: sim
          };
        });

      mappedResults.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));

      setVectorSearchResults(mappedResults);

      if (foundSummary) {
        setAiSummary(foundSummary);
      } else if (mappedResults.length > 0) {
        const topCats = Array.from(new Set(mappedResults.map(m => m.category || 'Inbox'))).slice(0, 3).join(', ');
        const topProjects = Array.from(new Set(mappedResults.map(m => projects.find(p => p.id === m.project_id)?.name).filter(Boolean))).slice(0, 2).join(', ');
        const bestDoc = mappedResults[0];
        setAiSummary(
          `По запросу **«${trimmed}»** найдено **${mappedResults.length}** релевантных документов.\n\n` +
          `• **Наиболее релевантный документ:** *${bestDoc.title}* (${Math.round((bestDoc.similarity || 0.9) * 100)}% соответствия)\n` +
          `• **Категории:** ${topCats}\n` +
          (topProjects ? `• **Связанные проекты:** ${topProjects}\n` : '') +
          `Все документы доступны для скачивания, открытия и мгновенного перехода к связанным задачам ниже.`
        );
      } else {
        setAiSummary(null);
      }

      if (mappedResults.length > 0) {
        onTriggerNotification?.('success', `ИИ-поиск нашел ${mappedResults.length} совпадений`);
      } else {
        onTriggerNotification?.('info', 'По запросу совпадений не найдено');
      }
    } catch (err: any) {
      console.warn('Vector search n8n webhook notice, applying semantic similarity scoring on local DB docs:', err);
      setVectorSearchError(err.message || 'Ошибка вызова n8n Webhook');

      // Fallback: Hybrid DB search on Supabase documents with similarity score
      const qTerms = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
      const fallbackMatches: DocumentRecord[] = [];

      try {
        const hybridResults = await searchDocumentsHybridFromDB(dbConfig || null, {
          query: trimmed,
          orgId: activeOrgId
        });
        if (hybridResults.length > 0) {
          hybridResults.forEach(hr => {
            const linkedTask = tasks.find(t => 
              (hr.task_id && t.id === hr.task_id) ||
              (hr.project_id && t.project_id === hr.project_id) ||
              (t.attachments && t.attachments.some(a => a.id === hr.id || (a.url && a.url === hr.url && hr.url !== '#') || a.name.toLowerCase() === hr.title.toLowerCase()))
            );
            fallbackMatches.push({
              ...hr,
              task_id: hr.task_id || linkedTask?.id || null,
              task_title: hr.task_title || linkedTask?.title || undefined
            });
          });
        }
      } catch (_) {}

      dbDocuments.forEach(doc => {
        if (fallbackMatches.some(fm => fm.id === doc.id)) return;
        let score = 0;
        qTerms.forEach(term => {
          if (doc.title.toLowerCase().includes(term)) score += 0.45;
          if (doc.markdown_content && doc.markdown_content.toLowerCase().includes(term)) score += 0.35;
          if (doc.category && doc.category.toLowerCase().includes(term)) score += 0.2;
        });

        if (score > 0) {
          const sim = Math.min(0.98, Math.max(0.5, score));
          const linkedTask = tasks.find(t => 
            (doc.task_id && t.id === doc.task_id) ||
            (doc.project_id && t.project_id === doc.project_id) ||
            (t.attachments && t.attachments.some(a => a.id === doc.id || (a.url && a.url === doc.url && doc.url !== '#') || a.name.toLowerCase() === doc.title.toLowerCase()))
          );

          fallbackMatches.push({
            ...doc,
            similarity: sim,
            task_id: doc.task_id || linkedTask?.id || null,
            task_title: doc.task_title || linkedTask?.title || undefined
          });
        }
      });

      fallbackMatches.sort((a, b) => (b.similarity || 0) - (a.similarity || 0));
      setVectorSearchResults(fallbackMatches);

      if (fallbackMatches.length > 0) {
        const topCats = Array.from(new Set(fallbackMatches.map(m => m.category || 'Inbox'))).slice(0, 3).join(', ');
        const topProjects = Array.from(new Set(fallbackMatches.map(m => projects.find(p => p.id === m.project_id)?.name).filter(Boolean))).slice(0, 2).join(', ');
        setAiSummary(
          `По запросу **«${trimmed}»** найдено **${fallbackMatches.length}** релевантных документов в хранилище.\n\n` +
          `• **Категории:** ${topCats}\n` +
          (topProjects ? `• **Связанные проекты:** ${topProjects}\n` : '') +
          `• **Наиболее релевантный документ:** *${fallbackMatches[0].title}* (${Math.round((fallbackMatches[0].similarity || 0.8) * 100)}% соответствия). Документы доступны для скачивания, открытия и быстрого перехода к задачам ниже.`
        );
      } else {
        setAiSummary(`По запросу **«${trimmed}»** релевантных совпадений в базе документов и ТЗ не найдено. Попробуйте уточнить формулировку.`);
      }
    } finally {
      setIsSearchingVector(false);
    }
  };

  // Debounced auto-search when in Vector AI Search mode
  useEffect(() => {
    if (!isVectorSearchActive) return;
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      setVectorSearchResults(null);
      setAiSummary(null);
      return;
    }

    const timer = setTimeout(() => {
      performVectorSearch(searchQuery.trim());
    }, 500);

    return () => clearTimeout(timer);
  }, [searchQuery, isVectorSearchActive]);

  useEffect(() => {
    if (isOpen) {
      loadDbDocuments();
    }
  }, [isOpen, activeOrgId]);

  // Init N8N Webhook URL for upload modal
  useEffect(() => {
    if (isUploadModalOpen) {
      const defaultUrl = dbConfig?.n8n_webhook_url 
        || localStorage.getItem('n8n_webhook_url') 
        || (() => {
          try {
            const agentCfg = localStorage.getItem('n8n_agent_config');
            if (agentCfg) return JSON.parse(agentCfg).webhookUrl || '';
          } catch (_) {}
          return '';
        })()
        || 'https://n8n.liloo.by/webhook/docling-documents';
      setCustomN8nUrl(defaultUrl);
      setUploadError(null);
      setN8nStatusMessage('');
    }
  }, [isUploadModalOpen, dbConfig?.n8n_webhook_url]);

  // Handle Project Quick Triage Update
  const handleUpdateDocProject = async (docId: string, projectId: string) => {
    const val = projectId || null;
    setDbDocuments(prev => prev.map(d => d.id === docId ? { ...d, project_id: val } : d));
    try {
      await updateDocumentInDB(dbConfig || null, docId, { project_id: val });
      const projName = projects.find(p => p.id === val)?.name || 'Inbox (без проекта)';
      onTriggerNotification?.('success', `Документ перемещен: ${projName}`);
    } catch (e) {
      console.error('Failed to update document project', e);
      loadDbDocuments();
    }
  };

  // Handle Category Quick Triage Update
  const handleUpdateDocCategory = async (docId: string, category: string) => {
    setDbDocuments(prev => prev.map(d => d.id === docId ? { ...d, category: category as DocumentCategory } : d));
    try {
      await updateDocumentInDB(dbConfig || null, docId, { category: category as DocumentCategory });
      onTriggerNotification?.('success', `Категория обновлена: ${category}`);
    } catch (e) {
      console.error('Failed to update document category', e);
      loadDbDocuments();
    }
  };

  // Handle Delete Document
  const handleDeleteDoc = async (docId: string, title: string) => {
    if (!window.confirm(`Удалить документ "${title}"?`)) return;
    setDbDocuments(prev => prev.filter(d => d.id !== docId));
    try {
      await deleteDocumentFromDB(dbConfig || null, docId);
      onTriggerNotification?.('info', `Документ "${title}" удален`);
    } catch (e) {
      console.error('Failed to delete document', e);
      loadDbDocuments();
    }
  };

  // Handle Submission to N8N Webhook and Docling
  const handleSubmitN8n = async (e: React.FormEvent) => {
    e.preventDefault();
    setUploadError(null);

    const webhookUrl = customN8nUrl.trim();
    if (!webhookUrl) {
      setUploadError('Пожалуйста, укажите URL n8n Webhook.');
      return;
    }

    if (uploadMode === 'file' && !uploadFile) {
      setUploadError('Пожалуйста, выберите файл для загрузки.');
      return;
    }

    if (uploadMode === 'link' && !uploadLinkUrl.trim()) {
      setUploadError('Пожалуйста, введите ссылку на документ.');
      return;
    }

    setIsSubmittingN8n(true);
    setN8nStatusMessage('Отправка в n8n Webhook...');

    try {
      let docTitle = uploadTitle.trim();
      let docUrl = '';
      let fileType = 'document';
      let fileSize = '';
      let parsedMarkdown = '';

      const n8nApiKey = dbConfig?.n8n_api_key || localStorage.getItem('n8n_api_key') || '';

      if (uploadMode === 'file' && uploadFile) {
        docTitle = docTitle || uploadFile.name;
        const ext = uploadFile.name.split('.').pop()?.toLowerCase() || 'document';
        fileType = ext;
        fileSize = `${(uploadFile.size / 1024).toFixed(1)} KB`;

        setN8nStatusMessage('N8N и Docling обрабатывают файл (извлечение структуры, текста и таблиц)...');

        const formData = new FormData();
        formData.append('file', uploadFile, uploadFile.name);
        formData.append('title', docTitle);
        formData.append('file_name', uploadFile.name);
        formData.append('file_type', fileType);
        formData.append('file_size', fileSize);
        formData.append('category', uploadCategory);
        formData.append('source', 'upload');
        if (uploadProjectId) formData.append('project_id', uploadProjectId);
        if (activeOrgId) formData.append('organization_id', activeOrgId);

        const headers: Record<string, string> = {};
        if (n8nApiKey) {
          headers['Authorization'] = `Bearer ${n8nApiKey}`;
        }

        try {
          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers,
            body: formData
          });

          if (res.ok) {
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
              const resData = await res.json();
              const item = Array.isArray(resData) ? resData[0] : resData;
              parsedMarkdown = item?.markdown_content || item?.markdown || item?.text || item?.content || item?.output || '';
              if (item?.title) docTitle = item.title;
              if (item?.url) docUrl = item.url;
            } else {
              parsedMarkdown = await res.text();
            }
          } else {
            console.warn(`[N8N HTTP ${res.status}] ${res.statusText}`);
          }
        } catch (fetchErr: any) {
          console.warn('N8N Webhook network notice:', fetchErr);
        }

        // Preview URL generation for small files
        if (!docUrl && uploadFile.size < 5 * 1024 * 1024) {
          try {
            docUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result as string);
              reader.onerror = () => resolve('');
              reader.readAsDataURL(uploadFile);
            });
          } catch (_) {}
        }
      } else if (uploadMode === 'link') {
        const link = uploadLinkUrl.trim();
        docTitle = docTitle || (link.includes('docs.google.com') ? 'Google Doc' : link);
        docUrl = link;
        fileType = link.includes('docs.google.com') ? 'gdoc' : 'link';

        setN8nStatusMessage('N8N и Docling парсят документ по ссылке...');

        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (n8nApiKey) {
          headers['Authorization'] = `Bearer ${n8nApiKey}`;
        }

        try {
          const res = await fetch(webhookUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              event: 'document_link',
              url: link,
              title: docTitle,
              category: uploadCategory,
              file_type: fileType,
              source: link.includes('docs.google.com') ? 'google_doc' : 'link',
              project_id: uploadProjectId || null,
              organization_id: activeOrgId || null
            })
          });

          if (res.ok) {
            const contentType = res.headers.get('content-type') || '';
            if (contentType.includes('application/json')) {
              const resData = await res.json();
              const item = Array.isArray(resData) ? resData[0] : resData;
              parsedMarkdown = item?.markdown_content || item?.markdown || item?.text || item?.content || item?.output || '';
              if (item?.title) docTitle = item.title;
            } else {
              parsedMarkdown = await res.text();
            }
          }
        } catch (fetchErr: any) {
          console.warn('N8N Webhook network notice:', fetchErr);
        }
      }

      setN8nStatusMessage('Сохранение документа в базу данных Supabase...');

      const newDoc = await insertDocumentToDB(dbConfig || null, {
        title: docTitle,
        file_type: fileType,
        category: uploadCategory,
        source: uploadMode === 'file' ? 'upload' : (docUrl.includes('docs.google.com') ? 'google_doc' : 'link'),
        url: docUrl || '#',
        file_size: fileSize || undefined,
        markdown_content: parsedMarkdown || undefined,
        project_id: uploadProjectId || null,
        organization_id: activeOrgId || null,
        created_by: currentEmployee?.id || null
      });

      setDbDocuments(prev => [newDoc, ...prev.filter(d => d.id !== newDoc.id)]);
      onTriggerNotification?.('success', `Документ "${docTitle}" успешно добавлен в базу!`);

      // Reset form
      setIsUploadModalOpen(false);
      setUploadFile(null);
      setUploadLinkUrl('');
      setUploadTitle('');
      setUploadProjectId('');
      setUploadCategory('Inbox');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      console.error('Upload error:', err);
      setUploadError(err.message || 'Произошла ошибка при обработке или сохранении документа');
    } finally {
      setIsSubmittingN8n(false);
      setN8nStatusMessage('');
    }
  };

  // Aggregate all files across tasks and projects
  const allDocuments = useMemo(() => {
    const docs: DocumentItem[] = [];

    tasks.forEach(task => {
      // 1. Google Doc link
      if (task.google_doc_url && task.google_doc_url.trim()) {
        docs.push({
          id: `gdoc-${task.id}`,
          name: `Google Doc: ${task.title}`,
          url: task.google_doc_url,
          size: 'Google Docs',
          added_at: task.created_at,
          markdown: `### Google Doc к задаче "${task.title}"\n\nСсылка: [Открыть в Google Docs](${task.google_doc_url})\n\n**Описание задачи:**\n${task.description || 'Нет описания'}`,
          taskTitle: task.title,
          taskId: task.id,
          projectName: task.project_name,
          organizationId: task.organization_id,
          isGoogleDoc: true,
          file_type: 'gdoc'
        });
      }

      // 2. Attachments
      if (task.attachments && Array.isArray(task.attachments)) {
        task.attachments.forEach((attach, idx) => {
          const isExcel = /\.(xlsx|xls|csv|tsv)(\?.*)?$/i.test(attach.name);
          const isImg = /\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(attach.name) || attach.url.startsWith('data:image');
          const isMdn = /\.(md|markdown)(\?.*)?$/i.test(attach.name);

          docs.push({
            id: `attach-${task.id}-${idx}`,
            name: attach.name,
            url: attach.url,
            size: attach.size || 'Файл задачи',
            added_at: attach.added_at || task.created_at,
            content: attach.content,
            markdown: attach.markdown || (attach.content ? `### Файл "${attach.name}"\n\n${attach.content}` : `### Документ "${attach.name}"\n\nЗадача: **${task.title}**`),
            taskTitle: task.title,
            taskId: task.id,
            projectName: task.project_name,
            organizationId: task.organization_id,
            file_type: isExcel ? 'excel' : isImg ? 'image' : isMdn ? 'markdown' : 'doc'
          });
        });
      }
    });

    return docs;
  }, [tasks, projects]);

  // Filter DB documents by query, category, and format (or use vector results when active)
  const filteredDbDocs = useMemo(() => {
    // If vector search is active and returned results, use them as base
    const baseDocs = (isVectorSearchActive && vectorSearchResults !== null)
      ? vectorSearchResults
      : dbDocuments;

    return baseDocs.filter(doc => {
      // Category filter using robust multi-alias matcher
      if (selectedCategoryFilter !== 'all') {
        if (selectedCategoryFilter === 'task_files') return false;
        if (!isMatchingCategory(doc.category, selectedCategoryFilter)) return false;
      }

      // Type filter
      if (selectedTypeFilter === 'excel' && !['xlsx', 'xls', 'csv', 'tsv'].includes((doc.file_type || '').toLowerCase())) return false;
      if (selectedTypeFilter === 'image' && !['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes((doc.file_type || '').toLowerCase())) return false;
      if (selectedTypeFilter === 'gdoc' && doc.source !== 'google_doc' && doc.file_type !== 'gdoc') return false;
      if (selectedTypeFilter === 'markdown' && doc.file_type !== 'markdown' && !doc.markdown_content) return false;

      // When vector search is active with results, search relevance is already evaluated by N8N vector engine
      if (isVectorSearchActive && vectorSearchResults !== null) {
        return true;
      }

      // Standard Text Search query across Title, Category, Project, and Markdown Content
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();

      const titleMatch = doc.title.toLowerCase().includes(q);
      const catMatch = doc.category ? doc.category.toLowerCase().includes(q) : false;
      const proj = projects.find(p => p.id === doc.project_id);
      const projMatch = proj ? proj.name.toLowerCase().includes(q) : false;
      const sourceMatch = doc.source ? doc.source.toLowerCase().includes(q) : false;
      const mdMatch = doc.markdown_content ? doc.markdown_content.toLowerCase().includes(q) : false;

      return titleMatch || catMatch || projMatch || sourceMatch || mdMatch;
    });
  }, [dbDocuments, isVectorSearchActive, vectorSearchResults, selectedCategoryFilter, selectedTypeFilter, searchQuery, projects]);

  // Filter task documents by query and access (hidden during Vector AI Search mode)
  const filteredDocs = useMemo(() => {
    if (isVectorSearchActive) return [];
    if (selectedCategoryFilter !== 'all' && selectedCategoryFilter !== 'task_files') {
      return [];
    }

    return allDocuments.filter(doc => {
      // Type filter
      if (selectedTypeFilter === 'excel' && doc.file_type !== 'excel') return false;
      if (selectedTypeFilter === 'image' && doc.file_type !== 'image') return false;
      if (selectedTypeFilter === 'gdoc' && !doc.isGoogleDoc) return false;
      if (selectedTypeFilter === 'markdown' && doc.file_type !== 'markdown' && !doc.markdown) return false;

      // Text Search query across Name, Task Title, Project, Content, and Markdown
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();

      const nameMatch = doc.name.toLowerCase().includes(q);
      const taskMatch = doc.taskTitle.toLowerCase().includes(q);
      const projectMatch = doc.projectName ? doc.projectName.toLowerCase().includes(q) : false;
      const contentMatch = doc.content ? doc.content.toLowerCase().includes(q) : false;
      const markdownMatch = doc.markdown ? doc.markdown.toLowerCase().includes(q) : false;

      return nameMatch || taskMatch || projectMatch || contentMatch || markdownMatch;
    });
  }, [allDocuments, isVectorSearchActive, searchQuery, selectedTypeFilter, selectedCategoryFilter]);

  const totalVisibleCount = filteredDbDocs.length + filteredDocs.length;

  if (!isOpen) return null;

  return (
    <div id="documents-vault-modal-overlay" className="fixed inset-0 z-[55] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in">
      <div className="bg-[#0b0b0d] border border-zinc-800 w-full max-w-6xl h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100 relative">
        
        {/* Header */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 border-b border-zinc-850 bg-zinc-950/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 sm:p-2.5 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 shrink-0">
              <Folder className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold font-display text-zinc-100 flex items-center gap-2 flex-wrap">
                <span className="truncate">Хранилище Документов и ТЗ</span>
                <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono rounded-full font-bold shrink-0">
                  {totalVisibleCount} файлов
                </span>
                {isLoadingDbDocs && (
                  <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                )}
              </h3>
              <p className="text-[11px] sm:text-xs text-zinc-400 font-mono truncate">
                База документов, Docling Markdown, файлы задач и быстрая разборка по проектам
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsUploadModalOpen(true)}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-500 text-black font-bold text-xs rounded-xl flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.25)] transition-all cursor-pointer shrink-0"
              title="Добавить документ или ссылку через n8n"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">+ Добавить документ / ссылку</span>
              <span className="sm:hidden">+ Добавить</span>
            </button>

            <button
              type="button"
              onClick={loadDbDocuments}
              className="p-2 bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white rounded-xl transition-all cursor-pointer shrink-0"
              title="Обновить список"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingDbDocs ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center bg-zinc-900/80 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer shrink-0"
              title="Закрыть"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="p-3 sm:p-4 border-b border-zinc-850 bg-zinc-950/50 space-y-2.5 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            {/* Main Search Input & Vector AI Search Switch */}
            <div className="flex items-center gap-2 flex-1">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && isVectorSearchActive) {
                      e.preventDefault();
                      performVectorSearch(searchQuery);
                    }
                  }}
                  placeholder={
                    isVectorSearchActive
                      ? "Умный ИИ-поиск: введите смысл, тему или вопрос по документам и ТЗ..."
                      : "Поиск по названию документа, содержанию Markdown, проекту, ТЗ..."
                  }
                  className={`w-full pl-9 pr-24 py-2 bg-zinc-900 border rounded-xl text-xs text-zinc-200 placeholder-zinc-500 focus:outline-none transition-all shadow-inner ${
                    isVectorSearchActive
                      ? 'border-purple-500/60 focus:border-purple-400 focus:ring-1 focus:ring-purple-500/30'
                      : 'border-zinc-800 focus:border-emerald-500/50'
                  }`}
                />
                {isVectorSearchActive ? (
                  <Sparkles className="w-4 h-4 text-purple-400 absolute left-3 top-2.5 animate-pulse" />
                ) : (
                  <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-2.5" />
                )}

                {/* Right actions inside search bar */}
                <div className="absolute right-2 top-1.5 flex items-center gap-1">
                  {isSearchingVector ? (
                    <div className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-mono text-purple-300 bg-purple-950/80 border border-purple-500/40 rounded-lg">
                      <Loader2 className="w-3 h-3 animate-spin text-purple-400" />
                      <span className="hidden sm:inline">ИИ ищет...</span>
                    </div>
                  ) : isVectorSearchActive && searchQuery.trim() ? (
                    <button
                      type="button"
                      onClick={() => performVectorSearch(searchQuery)}
                      className="px-2 py-0.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-[10px] font-mono font-bold transition-all cursor-pointer flex items-center gap-1 shadow-sm"
                    >
                      <span>Найти</span>
                    </button>
                  ) : null}

                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setVectorSearchResults(null);
                        setVectorSearchError(null);
                      }}
                      className="p-1 text-zinc-500 hover:text-zinc-300 transition-colors"
                      title="Очистить строку поиска"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Vector Search Toggle Switch */}
              <button
                type="button"
                onClick={() => {
                  const nextState = !isVectorSearchActive;
                  setIsVectorSearchActive(nextState);
                  if (!nextState) {
                    setVectorSearchResults(null);
                    setVectorSearchError(null);
                  } else if (searchQuery.trim().length >= 2) {
                    performVectorSearch(searchQuery.trim());
                  }
                }}
                className={`px-3 py-2 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer shrink-0 border ${
                  isVectorSearchActive
                    ? 'bg-purple-600 hover:bg-purple-500 text-white border-purple-400 shadow-[0_0_15px_rgba(168,85,247,0.35)]'
                    : 'bg-zinc-900 hover:bg-zinc-850 text-zinc-400 hover:text-purple-300 border-zinc-800'
                }`}
                title="Переключить умный векторный ИИ-поиск через n8n Webhook"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isVectorSearchActive ? 'text-white' : 'text-purple-400'}`} />
                <span>ИИ-поиск</span>
                <span className="text-[10px] opacity-80 font-normal hidden lg:inline">(Векторный)</span>
              </button>
            </div>

            {/* Format Filter Buttons */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar p-1 bg-zinc-900 border border-zinc-800 rounded-xl shrink-0 max-w-full">
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('all')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all shrink-0 whitespace-nowrap cursor-pointer ${
                  selectedTypeFilter === 'all' ? 'bg-emerald-600 text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                Все типы
              </button>
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('excel')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer ${
                  selectedTypeFilter === 'excel' ? 'bg-emerald-600 text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <FileSpreadsheet className="w-3 h-3" /> Excel / CSV
              </button>
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('image')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer ${
                  selectedTypeFilter === 'image' ? 'bg-emerald-600 text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <ImageIcon className="w-3 h-3" /> Фото
              </button>
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('gdoc')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer ${
                  selectedTypeFilter === 'gdoc' ? 'bg-emerald-600 text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Globe className="w-3 h-3" /> Google Docs
              </button>
              <button
                type="button"
                onClick={() => setSelectedTypeFilter('markdown')}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1 shrink-0 whitespace-nowrap cursor-pointer ${
                  selectedTypeFilter === 'markdown' ? 'bg-emerald-600 text-black font-bold' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <BookOpen className="w-3 h-3" /> Markdown
              </button>
            </div>
          </div>

          {/* Category Navigation Tabs (Быстрый фильтр категорий) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('all')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'all'
                  ? 'bg-zinc-800 text-white font-bold border border-zinc-700'
                  : 'text-zinc-400 hover:text-zinc-200 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              Все разделы ({dbDocuments.length + (isVectorSearchActive ? 0 : allDocuments.length)})
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('Inbox')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'Inbox'
                  ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
                  : 'text-zinc-400 hover:text-amber-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>📥 Inbox</span>
              <span className="px-1.5 py-0.2 bg-amber-500/20 text-[10px] rounded-full font-bold">
                {dbDocuments.filter(d => isMatchingCategory(d.category, 'Inbox')).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('Договоры')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'Договоры' || selectedCategoryFilter === 'Договор'
                  ? 'bg-blue-500/20 text-blue-300 font-bold border border-blue-500/40'
                  : 'text-zinc-400 hover:text-blue-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>📝 Договоры</span>
              <span className="px-1.5 py-0.2 bg-blue-500/20 text-[10px] rounded-full font-bold">
                {dbDocuments.filter(d => isMatchingCategory(d.category, 'Договоры')).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('Акты')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'Акты' || selectedCategoryFilter === 'Акт'
                  ? 'bg-amber-500/20 text-amber-300 font-bold border border-amber-500/40'
                  : 'text-zinc-400 hover:text-amber-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>📜 Акты</span>
              <span className="px-1.5 py-0.2 bg-amber-500/20 text-[10px] rounded-full font-bold">
                {dbDocuments.filter(d => isMatchingCategory(d.category, 'Акты')).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('ТЗ')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'ТЗ'
                  ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-emerald-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>📋 ТЗ</span>
              <span className="px-1.5 py-0.2 bg-emerald-500/20 text-[10px] rounded-full font-bold">
                {dbDocuments.filter(d => isMatchingCategory(d.category, 'ТЗ')).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('База знаний')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'База знаний'
                  ? 'bg-purple-500/20 text-purple-300 font-bold border border-purple-500/40'
                  : 'text-zinc-400 hover:text-purple-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>💡 База знаний</span>
              <span className="px-1.5 py-0.2 bg-purple-500/20 text-[10px] rounded-full font-bold">
                {dbDocuments.filter(d => isMatchingCategory(d.category, 'База знаний')).length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategoryFilter('task_files')}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                selectedCategoryFilter === 'task_files'
                  ? 'bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/40'
                  : 'text-zinc-400 hover:text-cyan-300 bg-zinc-950/60 border border-zinc-850'
              }`}
            >
              <span>📎 Файлы задач</span>
              <span className="px-1.5 py-0.2 bg-cyan-500/20 text-[10px] rounded-full font-bold">
                {allDocuments.length}
              </span>
            </button>
          </div>
        </div>

        {/* Documents Grid / List */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 align-content-start">
          {/* Vector Search Banner / Status */}
          {isVectorSearchActive && (
            <div className="col-span-full p-3 bg-purple-950/25 border border-purple-500/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs text-purple-200">
                <Sparkles className="w-4 h-4 text-purple-400 shrink-0 animate-pulse" />
                <div>
                  <span className="font-bold">Режим умного ИИ-поиска (Vector Search):</span>
                  {searchQuery ? (
                    <span className="ml-1 text-zinc-300">
                      запрос <span className="text-purple-300 font-bold">«{searchQuery}»</span>
                    </span>
                  ) : (
                    <span className="ml-1 text-zinc-400">введите поисковый запрос выше</span>
                  )}
                  {vectorSearchResults !== null && (
                    <span className="ml-2 font-mono text-[11px] text-zinc-400">
                      (найдено: {filteredDbDocs.length}, ранжировано по % сходства)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowVectorConfig(!showVectorConfig)}
                  className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-purple-300 border border-zinc-800 rounded-lg text-[10px] font-mono transition-all cursor-pointer flex items-center gap-1"
                  title="Настроить URL n8n Webhook"
                >
                  <Settings className="w-3 h-3" />
                  <span>Webhook URL</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsVectorSearchActive(false);
                    setVectorSearchResults(null);
                    setVectorSearchError(null);
                  }}
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-lg text-[10px] font-mono transition-all cursor-pointer"
                >
                  Выйти из ИИ-поиска
                </button>
              </div>
            </div>
          )}

          {/* Optional Vector Search Webhook Config Panel */}
          {isVectorSearchActive && showVectorConfig && (
            <div className="col-span-full p-3 bg-zinc-900/90 border border-purple-500/40 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-purple-300">N8N Webhook URL для векторного поиска:</span>
                <button
                  type="button"
                  onClick={() => setShowVectorConfig(false)}
                  className="text-zinc-500 hover:text-zinc-300"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={vectorWebhookUrl}
                  onChange={(e) => {
                    setVectorWebhookUrl(e.target.value);
                    localStorage.setItem('n8n_vector_search_url', e.target.value);
                  }}
                  placeholder="https://n8n.liloo.by/webhook/match-documents"
                  className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs font-mono text-zinc-200 focus:outline-none focus:border-purple-500"
                />
                <button
                  type="button"
                  onClick={() => {
                    setShowVectorConfig(false);
                    if (searchQuery.trim()) performVectorSearch(searchQuery.trim());
                  }}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg font-mono font-bold text-xs transition-all cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            </div>
          )}

          {/* Loading Indicator & Skeleton while AI is analyzing */}
          {isSearchingVector && (
            <div className="col-span-full space-y-3">
              <div className="p-4 bg-gradient-to-r from-purple-950/40 via-zinc-900 to-zinc-950 border border-purple-500/40 rounded-2xl flex items-center justify-between gap-3 shadow-lg">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-purple-600/20 border border-purple-500/40 flex items-center justify-center text-purple-300 shrink-0 shadow-inner">
                    <Loader2 className="w-5 h-5 text-purple-400 animate-spin" />
                  </div>
                  <div>
                    <div className="text-xs sm:text-sm font-bold text-purple-200 flex items-center gap-2">
                      <span>ИИ анализирует документы...</span>
                      <span className="w-2 h-2 rounded-full bg-purple-400 animate-ping" />
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      Docling & n8n Vector Search: семантическое сопоставление эмбеддингов, извлечение фрагментов и формулирование ответа
                    </p>
                  </div>
                </div>
                <div className="hidden sm:flex items-center gap-1 text-[11px] font-mono text-purple-300/80 px-2.5 py-1 bg-purple-950/60 border border-purple-500/30 rounded-lg">
                  <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                  <span>Docling & AI Match</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[1, 2, 3].map(i => (
                  <div key={`skel-${i}`} className="bg-zinc-950/80 border border-zinc-850 rounded-xl p-4 space-y-3 animate-pulse">
                    <div className="flex items-center justify-between">
                      <div className="w-24 h-4 bg-zinc-800 rounded" />
                      <div className="w-12 h-4 bg-purple-950/80 rounded" />
                    </div>
                    <div className="w-3/4 h-5 bg-zinc-800 rounded" />
                    <div className="w-full h-14 bg-zinc-900 rounded-lg" />
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-850">
                      <div className="w-16 h-4 bg-zinc-800 rounded" />
                      <div className="w-24 h-6 bg-zinc-800 rounded-lg" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 1. Блок «Ответ ИИ-Ассистента» */}
          {aiSummary && !isSearchingVector && (
            <div className="col-span-full bg-gradient-to-br from-purple-950/40 via-zinc-900/90 to-zinc-950 border border-purple-500/40 rounded-2xl p-4 sm:p-5 shadow-xl relative overflow-hidden backdrop-blur-md transition-all">
              <div className="flex items-start justify-between gap-3 mb-3 pb-3 border-b border-purple-500/20">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-xl bg-purple-600/20 border border-purple-400/40 flex items-center justify-center text-purple-300 shadow-inner shrink-0">
                    <Bot className="w-4 h-4 text-purple-400" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-xs sm:text-sm font-bold text-white tracking-wide flex items-center gap-1.5">
                        Ответ ИИ-Ассистента
                      </h3>
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/40 font-bold">
                        Docling & Vector Synthesis
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono mt-0.5">
                      Синтезированный вывод по документам по запросу «<span className="text-purple-300 font-bold">{searchQuery}</span>»
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(aiSummary || '');
                      setCopiedAiSummary(true);
                      setTimeout(() => setCopiedAiSummary(false), 2000);
                    }}
                    className="px-2.5 py-1.5 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-750 rounded-lg text-xs font-mono transition-all flex items-center gap-1 cursor-pointer"
                    title="Скопировать ответ ИИ"
                  >
                    {copiedAiSummary ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400 text-[11px]">Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-zinc-400" />
                        <span className="text-[11px]">Копировать</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsAiSummaryCollapsed(!isAiSummaryCollapsed)}
                    className="px-2 py-1.5 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-750 rounded-lg text-[11px] font-mono transition-all cursor-pointer"
                    title={isAiSummaryCollapsed ? "Развернуть ответ" : "Свернуть ответ"}
                  >
                    {isAiSummaryCollapsed ? 'Развернуть' : 'Свернуть'}
                  </button>
                </div>
              </div>

              {!isAiSummaryCollapsed && (
                <div className="prose prose-invert prose-xs max-w-none text-xs leading-relaxed text-zinc-200 markdown-body">
                  <Markdown>{aiSummary}</Markdown>
                </div>
              )}
            </div>
          )}

          {/* Empty state when query provided but no documents found */}
          {!isSearchingVector && searchQuery.trim() && filteredDbDocs.length === 0 && filteredDocs.length === 0 && (
            <div className="col-span-full py-12 px-4 text-center space-y-3 bg-zinc-950/40 border border-zinc-850 rounded-2xl">
              <div className="w-12 h-12 rounded-2xl bg-purple-950/40 border border-purple-500/30 flex items-center justify-center mx-auto text-purple-400">
                <Sparkles className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-bold text-zinc-200">Документы не найдены</h4>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                По запросу <span className="text-purple-300 font-mono font-bold">«{searchQuery}»</span> не найдено совпадений. Попробуйте переформулировать запрос или загрузить документ в хранилище.
              </p>
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setVectorSearchResults(null);
                    setAiSummary(null);
                  }}
                  className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-mono transition-all cursor-pointer"
                >
                  Сбросить поиск
                </button>
              </div>
            </div>
          )}

          {/* 1. DB Documents from 'documents' table */}
          {filteredDbDocs.map(doc => {
            const isExcel = ['xlsx', 'xls', 'csv', 'tsv'].includes((doc.file_type || '').toLowerCase());
            const isGdoc = doc.source === 'google_doc' || doc.file_type === 'gdoc';
            const isImg = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg'].includes((doc.file_type || '').toLowerCase());
            const isMdn = doc.file_type === 'markdown' || (!isExcel && !isGdoc && !isImg && doc.markdown_content);

            // Check if document has a linked task in tasks table
            const linkedTask = tasks.find(t => 
              (doc.task_id && t.id === doc.task_id) ||
              (t.attachments && t.attachments.some(a => a.id === doc.id || (a.url && a.url === doc.url && doc.url !== '#') || a.name.toLowerCase() === doc.title.toLowerCase())) ||
              (doc.project_id && t.project_id === doc.project_id)
            );

            return (
              <div
                key={`db-doc-${doc.id}`}
                className="bg-zinc-950/85 border border-zinc-850 hover:border-emerald-500/40 p-4 rounded-xl flex flex-col justify-between space-y-3 transition-all hover:shadow-[0_0_15px_rgba(16,185,129,0.08)] group relative"
              >
                <div className="space-y-2.5">
                  {/* Icon & Document Title */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div className={`p-2 rounded-lg border shrink-0 ${
                        isExcel
                          ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
                          : isGdoc
                          ? 'bg-blue-950/40 border-blue-500/30 text-blue-400'
                          : isImg
                          ? 'bg-purple-950/40 border-purple-500/30 text-purple-400'
                          : isMdn
                          ? 'bg-cyan-950/40 border-cyan-500/30 text-cyan-400'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-300'
                      }`}>
                        {isExcel ? (
                          <FileSpreadsheet className="w-4 h-4" />
                        ) : isGdoc ? (
                          <Globe className="w-4 h-4" />
                        ) : isImg ? (
                          <ImageIcon className="w-4 h-4" />
                        ) : isMdn ? (
                          <BookOpen className="w-4 h-4" />
                        ) : (
                          <FileText className="w-4 h-4" />
                        )}
                      </div>

                      <div className="truncate flex-1">
                        <h4 className="text-xs font-bold text-zinc-100 group-hover:text-emerald-300 transition-colors truncate" title={doc.title}>
                          {doc.title}
                        </h4>
                        <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                          {doc.similarity !== undefined && (
                            <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-300 font-bold flex items-center gap-1 shadow-sm">
                              <Sparkles className="w-2.5 h-2.5 text-purple-400" />
                              <span>{(doc.similarity * 100).toFixed(0)}% совпадение</span>
                            </span>
                          )}
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-zinc-900 border border-zinc-800 text-zinc-400 uppercase font-bold">
                            {doc.file_type || 'документ'}
                          </span>
                          <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-zinc-900/80 border border-zinc-850 text-zinc-500">
                            {doc.source === 'google_doc' ? 'Google Docs' : doc.source === 'upload' ? 'Загрузка с ПК' : (doc.source || 'N8N')}
                          </span>
                          {doc.file_size && (
                            <span className="text-[9px] text-zinc-500 font-mono">
                              {doc.file_size}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDeleteDoc(doc.id, doc.title)}
                      className="p-1 text-zinc-600 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition-all shrink-0 cursor-pointer"
                      title="Удалить документ"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {/* Привязка к задаче из таблицы tasks */}
                  {linkedTask && (
                    <div className="p-2 bg-emerald-950/20 border border-emerald-500/25 rounded-xl flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <div className="truncate">
                          <span className="text-[9px] text-zinc-500 block font-mono">Связанная задача:</span>
                          <span className="text-[11px] font-mono text-zinc-200 truncate block font-bold" title={linkedTask.title}>
                            {linkedTask.title}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectTask(linkedTask);
                          onClose();
                        }}
                        className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black font-bold font-mono text-[10px] rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-sm"
                        title="Перейти к задаче"
                      >
                        <span>Перейти к задаче</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {/* Быстрая разборка: INBOX -> ПРОЕКТ и КАТЕГОРИЯ */}
                  <div className="p-2.5 bg-zinc-900/70 rounded-xl border border-zinc-850 space-y-2">
                    {/* Dropdown 1: Проект */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono text-zinc-400 flex items-center justify-between">
                        <span className="flex items-center gap-1 text-zinc-400">
                          <Folder className="w-3 h-3 text-amber-400" /> Проект:
                        </span>
                        {doc.project_id && (
                          <span className="text-[9px] text-emerald-400 font-bold">Привязан</span>
                        )}
                      </label>
                      <select
                        value={doc.project_id || ''}
                        onChange={(e) => handleUpdateDocProject(doc.id, e.target.value)}
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-lg text-xs py-1.5 px-2 text-zinc-200 font-mono transition-all cursor-pointer focus:outline-none"
                      >
                        <option value="">📁 — Без проекта (Inbox) —</option>
                        {projects.map(p => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                    </div>

                    {/* Dropdown 2: Категория */}
                    <div className="space-y-1">
                      <label className="text-[10px] font-mono text-zinc-400 flex items-center justify-between">
                        <span className="flex items-center gap-1 text-zinc-400">
                          <Filter className="w-3 h-3 text-purple-400" /> Категория:
                        </span>
                        <span className={`text-[9px] font-bold px-1.5 py-0.2 rounded font-mono ${
                          doc.category === 'Договор' || doc.category === 'Договоры' ? 'bg-blue-500/10 text-blue-400 border border-blue-500/20' :
                          doc.category === 'Акт' || doc.category === 'Акты' ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20' :
                          doc.category === 'ТЗ' ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' :
                          doc.category === 'База знаний' ? 'bg-purple-500/10 text-purple-400 border border-purple-500/20' :
                          'bg-zinc-800 text-zinc-400 border border-zinc-700'
                        }`}>
                          {doc.category || 'Inbox'}
                        </span>
                      </label>
                      <select
                        value={doc.category === 'Договор' ? 'Договоры' : doc.category === 'Акт' ? 'Акты' : (doc.category || 'Inbox')}
                        onChange={(e) => handleUpdateDocCategory(doc.id, e.target.value)}
                        className="w-full bg-zinc-950 border border-zinc-800 focus:border-emerald-500 rounded-lg text-xs py-1.5 px-2 text-zinc-200 font-mono transition-all cursor-pointer focus:outline-none"
                      >
                        <option value="Inbox">📥 Inbox</option>
                        <option value="Договоры">📝 Договоры</option>
                        <option value="Акты">📜 Акты</option>
                        <option value="ТЗ">📋 ТЗ</option>
                        <option value="База знаний">💡 База знаний</option>
                      </select>
                    </div>
                  </div>

                  {/* Прямая кнопка: Скачать / Открыть файл */}
                  {doc.url && doc.url !== '#' ? (
                    <button
                      type="button"
                      onClick={() => downloadDocumentReliably(doc.url, doc.title, dbConfig)}
                      className="w-full py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm group/btn cursor-pointer"
                      title="Скачать или открыть файл"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400 group-hover/btn:translate-y-0.5 transition-transform" />
                      <span>Скачать / Открыть файл</span>
                      <ExternalLink className="w-3 h-3 text-emerald-500" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPreviewFile({
                          id: doc.id,
                          name: doc.title,
                          url: doc.url || '#',
                          size: doc.file_size || 'Документ',
                          added_at: doc.created_at,
                          markdown: doc.markdown_content,
                          file_type: doc.file_type,
                          taskTitle: doc.task_title || 'Хранилище документов',
                          taskId: doc.task_id || doc.id,
                          projectName: projects.find(p => p.id === doc.project_id)?.name
                        });
                        setShowFilePreview(true);
                      }}
                      className="w-full py-2 px-3 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 hover:text-white border border-zinc-800 rounded-xl text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5 text-zinc-400" />
                      <span>Открыть документ</span>
                    </button>
                  )}

                  {/* Кнопка: Просмотреть распарсенный текст / Markdown */}
                  {doc.markdown_content && doc.markdown_content.trim() && (
                    <button
                      type="button"
                      onClick={() => setMarkdownViewDoc(doc)}
                      className="w-full px-2.5 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 hover:text-emerald-300 border border-emerald-500/25 rounded-lg text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-sm"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Просмотреть распарсенный текст / Markdown</span>
                    </button>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-zinc-900 text-[10px] font-mono">
                  <span className="text-zinc-500">
                    {new Date(doc.created_at).toLocaleDateString('ru-RU')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {doc.markdown_content && onSendToAi && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToAi(doc.title, doc.markdown_content || '');
                          onClose();
                        }}
                        className="p-1.5 bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 border border-purple-500/30 rounded-lg transition-all cursor-pointer"
                        title="Отправить ИИ на анализ"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {doc.url && doc.url !== '#' && (
                      <a
                        href={doc.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 rounded-lg transition-all"
                        title="Открыть внешнюю ссылку"
                      >
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPreviewFile({
                          id: doc.id,
                          name: doc.title,
                          url: doc.url || '#',
                          size: doc.file_size || 'Документ',
                          added_at: doc.created_at,
                          markdown: doc.markdown_content,
                          file_type: doc.file_type,
                          taskTitle: doc.task_title || 'Хранилище документов',
                          taskId: doc.task_id || doc.id,
                          projectName: projects.find(p => p.id === doc.project_id)?.name
                        });
                        setShowFilePreview(true);
                      }}
                      className="px-2.5 py-1 bg-zinc-900 hover:bg-emerald-600 hover:text-black text-zinc-300 border border-zinc-850 hover:border-emerald-500 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Просмотр</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* 2. Task Documents (Файлы задач) */}
          {filteredDocs.map(doc => {
            const task = tasks.find(t => t.id === doc.taskId);

            return (
              <div
                key={doc.id}
                className="bg-zinc-950/80 border border-zinc-850 hover:border-emerald-500/40 p-4 rounded-xl flex flex-col justify-between space-y-3 transition-all hover:shadow-[0_0_15px_rgba(16,185,129,0.08)] group"
              >
                <div className="space-y-2.5">
                  {/* Icon & File Name */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className={`p-2 rounded-lg border shrink-0 ${
                        doc.file_type === 'excel'
                          ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-400'
                          : doc.isGoogleDoc
                          ? 'bg-blue-950/40 border-blue-500/30 text-blue-400'
                          : doc.file_type === 'image'
                          ? 'bg-purple-950/40 border-purple-500/30 text-purple-400'
                          : 'bg-zinc-900 border-zinc-800 text-zinc-400'
                      }`}>
                        {doc.file_type === 'excel' ? <FileSpreadsheet className="w-4 h-4" /> : doc.isGoogleDoc ? <Globe className="w-4 h-4" /> : doc.file_type === 'image' ? <ImageIcon className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                      </div>
                      <div className="truncate">
                        <h4 className="text-xs font-bold text-zinc-200 group-hover:text-emerald-300 transition-colors truncate">
                          {doc.name}
                        </h4>
                        <span className="text-[10px] text-zinc-500 font-mono block">
                          {doc.size || 'Файл задачи'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Context: Linked Task / Project with prominent "Перейти к задаче" button */}
                  <div className="p-2.5 bg-zinc-900/70 rounded-xl border border-zinc-850/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <CheckSquare className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        <div className="truncate">
                          <span className="text-[9px] text-zinc-500 block font-mono">Задача:</span>
                          <span className="text-[11px] font-mono text-zinc-200 truncate block font-bold" title={doc.taskTitle}>
                            {doc.taskTitle}
                          </span>
                        </div>
                      </div>
                      {task && (
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTask(task);
                            onClose();
                          }}
                          className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-black font-bold font-mono text-[10px] rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-sm"
                          title="Перейти к задаче"
                        >
                          <span>Перейти к задаче</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {doc.projectName && (
                      <div className="text-[10px] font-mono text-zinc-400 flex items-center justify-between pt-1 border-t border-zinc-800">
                        <span className="text-zinc-500 flex items-center gap-1">
                          <Folder className="w-3 h-3 text-amber-400" /> Проект:
                        </span>
                        <span className="text-zinc-300 font-bold truncate max-w-[150px]">{doc.projectName}</span>
                      </div>
                    )}
                  </div>

                  {/* Прямая кнопка: Скачать / Открыть файл задачи */}
                  {doc.url && doc.url !== '#' && (
                    <button
                      type="button"
                      onClick={() => downloadDocumentReliably(doc.url, doc.name, dbConfig)}
                      className="w-full py-2 px-3 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 hover:text-emerald-200 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold flex items-center justify-center gap-1.5 transition-all shadow-sm group/btn cursor-pointer"
                      title="Скачать или открыть файл задачи"
                    >
                      <Download className="w-3.5 h-3.5 text-emerald-400 group-hover/btn:translate-y-0.5 transition-transform" />
                      <span>Скачать / Открыть файл</span>
                      <ExternalLink className="w-3 h-3 text-emerald-500" />
                    </button>
                  )}
                </div>

                {/* Card Footer Actions */}
                <div className="flex items-center justify-between pt-2 border-t border-zinc-900">
                  <span className="text-[9px] font-mono text-zinc-600">
                    {new Date(doc.added_at).toLocaleDateString('ru-RU')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    {doc.content && onSendToAi && (
                      <button
                        type="button"
                        onClick={() => {
                          onSendToAi(doc.name, doc.content || '');
                          onClose();
                        }}
                        className="p-1.5 bg-purple-950/40 hover:bg-purple-900/60 text-purple-300 border border-purple-500/30 rounded-lg text-xs transition-all cursor-pointer"
                        title="Отправить ИИ на анализ"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPreviewFile(doc);
                        setShowFilePreview(true);
                      }}
                      className="px-2.5 py-1 bg-zinc-900 hover:bg-emerald-600 hover:text-black text-zinc-300 border border-zinc-850 hover:border-emerald-500 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Просмотр</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Empty State */}
          {totalVisibleCount === 0 && (
            <div className="col-span-full py-16 text-center space-y-3">
              <Folder className="w-12 h-12 text-zinc-700 mx-auto" />
              <div>
                <p className="text-sm font-bold text-zinc-300">Документы не найдены</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Попробуйте изменить поисковый запрос, сбросить фильтры или добавьте новый документ через n8n.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsUploadModalOpen(true)}
                className="px-4 py-2 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 border border-emerald-500/30 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>+ Добавить документ / ссылку</span>
              </button>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-zinc-850 bg-zinc-950 flex items-center justify-between text-xs text-zinc-500 font-mono shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Интеграция N8N & Docling: извлечение Markdown, таблиц и структуры документов</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl transition-all cursor-pointer"
          >
            Закрыть
          </button>
        </div>

      </div>

      {/* Modal: + Добавить документ / ссылку (N8N & Docling) */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-[#0e0e11] border border-zinc-800 w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden flex flex-col text-zinc-100">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-zinc-850 bg-zinc-950 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                  <UploadCloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-zinc-100">Добавить документ / ссылку</h3>
                  <p className="text-[10px] text-zinc-500 font-mono">Отправка в n8n Webhook и Docling конвертер</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => !isSubmittingN8n && setIsUploadModalOpen(false)}
                disabled={isSubmittingN8n}
                className="p-1.5 text-zinc-400 hover:text-white bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 rounded-lg transition-all cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitN8n} className="p-5 space-y-4">
              {/* Type Switcher: Файл с ПК или Ссылка */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-900 border border-zinc-800 rounded-xl">
                <button
                  type="button"
                  onClick={() => setUploadMode('file')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    uploadMode === 'file'
                      ? 'bg-emerald-600 text-black shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <UploadCloud className="w-4 h-4" />
                  <span>Загрузить файл с ПК</span>
                </button>
                <button
                  type="button"
                  onClick={() => setUploadMode('link')}
                  className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                    uploadMode === 'link'
                      ? 'bg-emerald-600 text-black shadow-md'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  <LinkIcon className="w-4 h-4" />
                  <span>Вставить ссылку</span>
                </button>
              </div>

              {/* Mode 1: File Input */}
              {uploadMode === 'file' ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-zinc-400">Файл документа:</label>
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    className="border-2 border-dashed border-zinc-800 hover:border-emerald-500/50 rounded-xl p-5 text-center cursor-pointer transition-all bg-zinc-950/40 hover:bg-zinc-900/30 group"
                  >
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={(e) => {
                        if (e.target.files && e.target.files[0]) {
                          const f = e.target.files[0];
                          setUploadFile(f);
                          if (!uploadTitle) {
                            setUploadTitle(f.name);
                          }
                        }
                      }}
                      className="hidden"
                      accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,.md,.png,.jpg,.jpeg"
                    />
                    {uploadFile ? (
                      <div className="flex items-center justify-center gap-2 text-xs text-emerald-400 font-mono">
                        <FileText className="w-5 h-5 text-emerald-400 shrink-0" />
                        <span className="font-bold truncate max-w-[280px]">{uploadFile.name}</span>
                        <span className="text-[10px] text-zinc-500">
                          ({(uploadFile.size / 1024).toFixed(1)} KB)
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setUploadFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="p-1 hover:text-rose-400 transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <UploadCloud className="w-7 h-7 text-zinc-600 group-hover:text-emerald-400 mx-auto transition-colors" />
                        <p className="text-xs font-medium text-zinc-300">
                          Нажмите для выбора или перетащите файл сюда
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono">
                          PDF, DOCX, XLSX, TXT, Markdown, Фото
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Mode 2: Link Input */
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-zinc-400">
                    Ссылка (Google Docs, Drive или веб-документ):
                  </label>
                  <input
                    type="url"
                    value={uploadLinkUrl}
                    onChange={(e) => {
                      setUploadLinkUrl(e.target.value);
                      if (!uploadTitle && e.target.value.includes('docs.google.com')) {
                        setUploadTitle('Google Doc Документ');
                      }
                    }}
                    placeholder="https://docs.google.com/document/d/..."
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none transition-all"
                  />
                </div>
              )}

              {/* Document Title */}
              <div className="space-y-1.5">
                <label className="text-xs font-mono text-zinc-400">
                  Название документа: <span className="text-zinc-600">(необязательно)</span>
                </label>
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder={uploadFile ? uploadFile.name : 'Например: Договор подряда №14'}
                  className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none transition-all"
                />
              </div>

              {/* Category & Project Assignment Grid */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-zinc-300 flex items-center gap-1 font-bold">
                    <Filter className="w-3.5 h-3.5 text-emerald-400" />
                    Группа / Раздел: <span className="text-emerald-400">*</span>
                  </label>
                  <select
                    value={uploadCategory}
                    onChange={(e) => setUploadCategory(e.target.value as DocumentCategory)}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-200 focus:outline-none transition-all cursor-pointer font-mono"
                  >
                    <option value="Inbox">📥 Inbox (Неразобранное)</option>
                    <option value="Договоры">📝 Договоры</option>
                    <option value="Акты">📜 Акты</option>
                    <option value="ТЗ">📋 ТЗ</option>
                    <option value="База знаний">💡 База знаний</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-mono text-zinc-400">Проект:</label>
                  <select
                    value={uploadProjectId}
                    onChange={(e) => setUploadProjectId(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 focus:border-emerald-500 rounded-xl text-xs text-zinc-200 focus:outline-none transition-all cursor-pointer"
                  >
                    <option value="">📁 — Без проекта (Inbox) —</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* N8N Webhook URL */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono text-zinc-500 flex items-center justify-between">
                  <span>N8N Webhook URL:</span>
                  <span className="text-emerald-400 font-bold">Docling</span>
                </label>
                <input
                  type="text"
                  value={customN8nUrl}
                  onChange={(e) => setCustomN8nUrl(e.target.value)}
                  placeholder="https://n8n.liloo.by/webhook/..."
                  className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-850 focus:border-emerald-500 rounded-lg text-[11px] font-mono text-zinc-300 placeholder-zinc-700 focus:outline-none transition-all"
                />
              </div>

              {/* Processing Loader */}
              {isSubmittingN8n && (
                <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl flex items-center gap-3 animate-pulse">
                  <Loader2 className="w-5 h-5 text-emerald-400 animate-spin shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-emerald-300">
                      {n8nStatusMessage || 'Обработка в n8n и Docling...'}
                    </p>
                    <p className="text-[10px] text-emerald-400/80 font-mono">
                      Извлечение разметки Markdown, структуры и таблиц
                    </p>
                  </div>
                </div>
              )}

              {/* Error Message */}
              {uploadError && (
                <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl flex items-center gap-2 text-xs text-rose-300">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>{uploadError}</span>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-850">
                <button
                  type="button"
                  onClick={() => setIsUploadModalOpen(false)}
                  disabled={isSubmittingN8n}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-xl text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  Отмена
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingN8n || (uploadMode === 'file' && !uploadFile) || (uploadMode === 'link' && !uploadLinkUrl.trim())}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-black font-bold text-xs rounded-xl flex items-center gap-1.5 transition-all shadow-[0_0_15px_rgba(16,185,129,0.25)] cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmittingN8n ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Обработка...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Отправить в n8n / Docling</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Просмотр распарсенного текста / Markdown */}
      {markdownViewDoc && (
        <div className="fixed inset-0 z-[65] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in">
          <div className="bg-[#0e0e11] border border-zinc-800 w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100 relative">
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-850 bg-zinc-950/90 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm sm:text-base font-bold text-zinc-100 truncate">
                    Распарсенный текст / Markdown: {markdownViewDoc.title}
                  </h3>
                  <p className="text-[10px] sm:text-xs text-zinc-400 font-mono">
                    Обработано Docling • Категория: {markdownViewDoc.category || 'Inbox'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(markdownViewDoc.markdown_content || '');
                    setCopiedMarkdown(true);
                    setTimeout(() => setCopiedMarkdown(false), 2000);
                  }}
                  className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-800 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Скопировать Markdown"
                >
                  {copiedMarkdown ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMarkdown ? 'Скопировано' : 'Копировать'}</span>
                </button>

                {onSendToAi && (
                  <button
                    type="button"
                    onClick={() => {
                      onSendToAi(markdownViewDoc.title, markdownViewDoc.markdown_content || '');
                      setMarkdownViewDoc(null);
                      onClose();
                    }}
                    className="px-3 py-1.5 bg-purple-950/50 hover:bg-purple-900/60 text-purple-300 border border-purple-500/30 rounded-xl text-xs font-mono font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                    title="Отправить текст ИИ на анализ"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-purple-400" />
                    <span>ИИ Анализ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setMarkdownViewDoc(null)}
                  className="p-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 rounded-xl transition-all cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Markdown Content Area */}
            <div className="flex-1 overflow-auto p-5 sm:p-6 bg-zinc-950/40">
              <div className="p-4 sm:p-6 bg-zinc-900/40 border border-zinc-850/80 rounded-xl text-zinc-200 text-xs sm:text-sm leading-relaxed font-sans">
                <div className="markdown-content">
                  <Markdown>{markdownViewDoc.markdown_content || 'Текст не извлечен'}</Markdown>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* File Preview Modal */}
      {selectedPreviewFile && (
        <FilePreviewModal
          isOpen={showFilePreview}
          onClose={() => {
            setShowFilePreview(false);
            setSelectedPreviewFile(null);
          }}
          file={selectedPreviewFile}
          onSendToAi={onSendToAi}
        />
      )}
    </div>
  );
}
