import React, { useState, useRef, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FolderKanban, Plus, Search, Building2, Calendar, FileText, Phone, Send, Mail, 
  ExternalLink, Trash2, Edit3, X, CheckCircle2, AlertCircle, Clock, ChevronDown, 
  DollarSign, FileSpreadsheet, ShieldAlert, User, Briefcase, PlusCircle, Paperclip,
  UploadCloud, FileUp, Download, Link as LinkIcon, Sparkles, Tag, Check, Users, FolderOpen, Coins, Loader2, Eye
} from 'lucide-react';
import { 
  Project, ProjectDocument, ProjectContact, Task, Expense, Organization, Employee, SupabaseConfig, 
  ExpenseSplit, ProjectIncome, Contractor, DocumentRecord, ProjectIncomeType,
  getRoleLabel, getProjectOwnerId 
} from '../types';
import { getSupabaseClient, downloadDocumentReliably } from '../lib/supabase';
import { searchDocumentsHybridFromDB, insertDocumentToDB, addProjectIncome, deleteProjectIncome, showAppNotification } from '../lib/db';
import { ProjectMembersSection } from './ProjectMembersSection';
import { DocumentViewerModal } from './DocumentViewerModal';

interface ProjectsPanelProps {
  projects: Project[];
  tasks: Task[];
  expenses: Expense[];
  organizations: Organization[];
  employees: Employee[];
  currentEmployeeId: string;
  config: SupabaseConfig | null;
  selectedOrgId: string;
  expenseSplits?: ExpenseSplit[];
  projectIncomes?: ProjectIncome[];
  contractors?: Contractor[];
  onAddProject: (project: Omit<Project, 'id' | 'created_at'>) => void;
  onUpdateProject: (id: string, updates: Partial<Project>) => void;
  onDeleteProject: (id: string) => void;
  onRefreshProjects?: () => void;
  onOpenTaskDrawer?: (task: Task) => void;
}

const COLOR_OPTIONS = [
  { hex: '#3b82f6', label: 'Синий (IT/Разработка)' },
  { hex: '#10b981', label: 'Изумрудный (Финансы/Экология)' },
  { hex: '#f59e0b', label: 'Янтарный (Строительство)' },
  { hex: '#ef4444', label: 'Красный (Критичный/Ремонт)' },
  { hex: '#8b5cf6', label: 'Фиолетовый (Продукт/Дизайн)' },
  { hex: '#ec4899', label: 'Розовый (Маркетинг/Бренд)' },
  { hex: '#06b6d4', label: 'Бирюзовый (Инфраструктура)' },
  { hex: '#6366f1', label: 'Индиго (Сервис/Поддержка)' },
];

const DEFAULT_CATEGORIES = [
  { key: 'construction', label: 'Строительство', icon: '🏗️', colorClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  { key: 'it', label: 'IT & Софт', icon: '💻', colorClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  { key: 'general', label: 'Общий', icon: '📁', colorClass: 'bg-zinc-800 text-zinc-300 border-zinc-700' },
];

const DOC_TYPE_MAP: Record<string, { label: string; icon: string; color: string }> = {
  smeta: { label: 'Смета (КС-2/КС-3)', icon: '📊', color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20' },
  tz: { label: 'Техническое задание (ТЗ)', icon: '📝', color: 'text-blue-400 bg-blue-500/10 border-blue-500/20' },
  contract: { label: 'Договор подряда', icon: '📜', color: 'text-amber-400 bg-amber-500/10 border-amber-500/20' },
  design: { label: 'Проект / Чертеж', icon: '📐', color: 'text-purple-400 bg-purple-500/10 border-purple-500/20' },
  link: { label: 'Ссылка на документ', icon: '🔗', color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/20' },
  other: { label: 'Загруженный файл', icon: '📁', color: 'text-zinc-400 bg-zinc-800 border-zinc-700' },
};

const STATUS_MAP: Record<string, { label: string; badgeClass: string }> = {
  active: { label: 'В работе', badgeClass: 'bg-blue-500/10 text-blue-400 border-blue-500/20' },
  on_hold: { label: 'На паузе', badgeClass: 'bg-amber-500/10 text-amber-400 border-amber-500/20' },
  completed: { label: 'Завершен', badgeClass: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20' },
  planning: { label: 'Планирование', badgeClass: 'bg-purple-500/10 text-purple-400 border-purple-500/20' },
};

export default function ProjectsPanel({
  projects,
  tasks,
  expenses,
  organizations,
  employees,
  currentEmployeeId,
  config,
  selectedOrgId,
  expenseSplits = [],
  projectIncomes = [],
  contractors = [],
  onAddProject,
  onUpdateProject,
  onDeleteProject,
  onRefreshProjects,
  onOpenTaskDrawer,
}: ProjectsPanelProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [expandedProjectId, setExpandedProjectId] = useState<string | null>(null);

  // Custom Category State
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [isAddingNewCategory, setIsAddingNewCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Dropdown Open States (Styled identical to Organization selector)
  const [showOrgDropdown, setShowOrgDropdown] = useState(false);
  const [showCategoryDropdown, setShowCategoryDropdown] = useState(false);
  const [showStatusDropdown, setShowStatusDropdown] = useState(false);
  const [showDocTypeDropdown, setShowDocTypeDropdown] = useState(false);

  // Modal State for New/Edit Project
  const [isProjectModalOpen, setIsProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formOrgId, setFormOrgId] = useState('');
  const [formCategory, setFormCategory] = useState<string>('construction');
  const [formBudget, setFormBudget] = useState('');
  const [formStatus, setFormStatus] = useState<'active' | 'completed' | 'on_hold' | 'planning'>('active');
  const [formColor, setFormColor] = useState('#3b82f6');
  const [formStartDate, setFormStartDate] = useState('');
  const [formTargetDate, setFormTargetDate] = useState('');
  const [formMemberIds, setFormMemberIds] = useState<string[]>([]);

  // Modal State for Add Document
  const [activeDocProjectId, setActiveDocProjectId] = useState<string | null>(null);
  const [docUploadMode, setDocUploadMode] = useState<'file' | 'url' | 'archive'>('file');
  const [docTitle, setDocTitle] = useState('');
  const [docType, setDocType] = useState<string>('smeta');
  const [docUrl, setDocUrl] = useState('');
  const [docNotes, setDocNotes] = useState('');
  const [archiveSearchQuery, setArchiveSearchQuery] = useState('');
  const [archiveDbDocs, setArchiveDbDocs] = useState<DocumentRecord[]>([]);
  const [isSearchingArchive, setIsSearchingArchive] = useState(false);
  const [viewerDoc, setViewerDoc] = useState<{ url: string; fileType: string; title: string } | null>(null);
  
  // Uploaded File state
  const [uploadedFileData, setUploadedFileData] = useState<string | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);
  const [uploadedFileSize, setUploadedFileSize] = useState<number | null>(null);
  const [uploadedFileMime, setUploadedFileMime] = useState<string | null>(null);
  const [isFileUploading, setIsFileUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Modal State for Add Contact
  const [activeContactProjectId, setActiveContactProjectId] = useState<string | null>(null);
  const [cntName, setCntName] = useState('');
  const [cntRole, setCntRole] = useState('');
  const [cntPhone, setCntPhone] = useState('');
  const [cntTelegram, setCntTelegram] = useState('');
  const [cntEmail, setCntEmail] = useState('');
  const [cntNotes, setCntNotes] = useState('');

  // Modal State for Add / Record Project Income
  const [activeIncomeProjectId, setActiveIncomeProjectId] = useState<string | null>(null);
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeType, setIncomeType] = useState<string>('аванс');
  const [incomeDate, setIncomeDate] = useState(new Date().toISOString().split('T')[0]);
  const [incomeDescription, setIncomeDescription] = useState('');
  const [incomeContractorId, setIncomeContractorId] = useState('');
  const [isSavingIncome, setIsSavingIncome] = useState(false);
  const [incomeError, setIncomeError] = useState<string | null>(null);

  // Check Current Employee Role & Permissions
  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isCurrentUserAdmin = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  // Current project for document modal and target organization ID
  const activeDocProject = projects.find(p => p.id === activeDocProjectId);
  const targetDocOrgId = activeDocProject?.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : null);

  // Confirmation state for detaching/deleting a document from project
  const [docToDetach, setDocToDetach] = useState<{
    projectId: string;
    doc: ProjectDocument;
  } | null>(null);
  const [isDetachingDoc, setIsDetachingDoc] = useState(false);

  // Download handler for document cards with pure Data-URL / Blob trigger & Supabase signed URLs
  const forceDownloadDocument = (url: string, title: string) => {
    if (!url) return;
    downloadDocumentReliably(url, title || 'document', config);
  };

  // Check if a document from the archive is already attached to the active project
  const isDocAlreadyAttached = (item: {
    id: string;
    db_id?: string;
    name: string;
    url?: string;
    file_data?: string;
  }) => {
    if (!activeDocProject) return false;
    const projectDocs = activeDocProject.documents || [];

    // 1. Direct ID or db_id match
    if (item.db_id && projectDocs.some(d => d.id === item.db_id || d.db_id === item.db_id || d.id === `doc_arch_${item.db_id}`)) {
      return true;
    }
    if (projectDocs.some(d => d.id === item.id || (d.db_id && d.db_id === item.id))) {
      return true;
    }

    // 2. Check if the raw Supabase doc record has project_id matching activeDocProjectId
    if (item.db_id) {
      const rawDoc = archiveDbDocs.find(d => d.id === item.db_id);
      if (rawDoc && rawDoc.project_id === activeDocProjectId) {
        return true;
      }
    }

    // 3. Match by identical non-empty URL or file_data
    const itemUrl = (item.url || item.file_data || '').trim();
    if (itemUrl && itemUrl !== '#') {
      const hasMatchingUrl = projectDocs.some(d => {
        const dUrl = (d.url || d.file_data || '').trim();
        return dUrl && dUrl === itemUrl;
      });
      if (hasMatchingUrl) return true;
    }

    // 4. Match by exact title / name (case-insensitive)
    const itemName = item.name.trim().toLowerCase();
    if (itemName) {
      const hasMatchingName = projectDocs.some(d => d.title && d.title.trim().toLowerCase() === itemName);
      if (hasMatchingName) return true;
    }

    return false;
  };

  // Load & search organization documents from Supabase with debouncing
  useEffect(() => {
    if (!activeDocProjectId) return;
    let isCancelled = false;

    const timer = setTimeout(async () => {
      setIsSearchingArchive(true);
      try {
        const results = await searchDocumentsHybridFromDB(config, {
          query: archiveSearchQuery,
          orgId: targetDocOrgId
        });
        if (!isCancelled) {
          setArchiveDbDocs(results);
        }
      } catch (err) {
        console.warn('Archive document search error:', err);
      } finally {
        if (!isCancelled) {
          setIsSearchingArchive(false);
        }
      }
    }, archiveSearchQuery.trim() ? 250 : 0);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [archiveSearchQuery, activeDocProjectId, targetDocOrgId, config]);

  // Archive files from Supabase documents vault, tasks & other projects in the organization
  const archiveFiles = useMemo(() => {
    if (!activeDocProjectId) return [];
    const items: Array<{
      id: string;
      db_id?: string;
      name: string;
      url?: string;
      file_data?: string;
      file_size?: number;
      file_mime?: string;
      file_type?: string;
      category?: string;
      source: string;
      sourceType: 'db_document' | 'task' | 'project';
      created_at?: string;
      similarity?: number;
    }> = [];

    const seenKeys = new Set<string>();
    const q = archiveSearchQuery.trim().toLowerCase();

    // 1. Documents from Supabase 'documents' table (org vault, regardless of whether project_id is null or assigned)
    archiveDbDocs.forEach(doc => {
      if (doc && (doc.title || doc.url)) {
        const key = (doc.url || doc.title).toLowerCase().trim();
        seenKeys.add(key);

        let numSize: number | undefined;
        if (typeof doc.file_size === 'number') {
          numSize = doc.file_size;
        } else if (typeof doc.file_size === 'string') {
          const s = doc.file_size.toLowerCase();
          if (s.includes('mb')) numSize = parseFloat(s) * 1024 * 1024;
          else if (s.includes('kb')) numSize = parseFloat(s) * 1024;
          else if (!isNaN(parseFloat(s))) numSize = parseFloat(s);
        }

        let sourceLabel = 'База документов (общий архив)';
        if (doc.project_id) {
          const p = projects.find(proj => proj.id === doc.project_id);
          sourceLabel = p ? `Проект: "${p.name}"` : 'Связанный проект';
        }

        items.push({
          id: `db_doc_${doc.id}`,
          db_id: doc.id,
          name: doc.title,
          url: doc.url,
          file_data: doc.url,
          file_size: numSize,
          file_mime: undefined,
          file_type: doc.file_type || 'other',
          category: doc.category,
          source: sourceLabel,
          sourceType: 'db_document',
          created_at: doc.created_at,
          similarity: doc.similarity
        });
      }
    });

    // 2. Files and attachments from tasks in this organization
    const orgTasks = tasks.filter(t => !targetDocOrgId || !t.organization_id || t.organization_id === targetDocOrgId);
    orgTasks.forEach(t => {
      if (Array.isArray(t.attachments)) {
        t.attachments.forEach((att, idx) => {
          if (att && (att.name || att.url || (att as any).file_data)) {
            const attName = att.name || `Вложение задачи: ${t.title}`;
            const key = (att.url || attName).toLowerCase().trim();
            if (seenKeys.has(key)) return;

            if (q) {
              const matches = attName.toLowerCase().includes(q) || t.title.toLowerCase().includes(q);
              if (!matches) return;
            }

            seenKeys.add(key);
            const rawSize = (att as any).size || (att as any).file_size;
            const numericSize = typeof rawSize === 'number' ? rawSize : typeof rawSize === 'string' ? parseFloat(rawSize) : undefined;
            items.push({
              id: `task_att_${t.id}_${idx}`,
              name: attName,
              url: att.url,
              file_data: (att as any).file_data || att.url || (att as any).content,
              file_size: Number.isFinite(numericSize) ? numericSize : undefined,
              file_mime: (att as any).file_mime || (att as any).type || 'application/octet-stream',
              file_type: att.file_type || 'other',
              source: `Задача: "${t.title}"`,
              sourceType: 'task',
              created_at: t.created_at
            });
          }
        });
      }
      if (t.google_doc_url) {
        const key = t.google_doc_url.toLowerCase().trim();
        if (!seenKeys.has(key)) {
          if (!q || t.title.toLowerCase().includes(q) || t.google_doc_url.toLowerCase().includes(q)) {
            seenKeys.add(key);
            items.push({
              id: `task_gdoc_${t.id}`,
              name: `Google Doc к задаче "${t.title}"`,
              url: t.google_doc_url,
              file_type: 'link',
              source: `Задача: "${t.title}"`,
              sourceType: 'task',
              created_at: t.created_at
            });
          }
        }
      }
    });

    // 3. Files from other projects in this organization
    const orgProjects = projects.filter(p => p.id !== activeDocProjectId && (!targetDocOrgId || !p.organization_id || p.organization_id === targetDocOrgId));
    orgProjects.forEach(p => {
      if (Array.isArray(p.documents)) {
        p.documents.forEach(doc => {
          if (doc && (doc.title || doc.file_name || doc.url || doc.file_data)) {
            const docName = doc.title || doc.file_name || 'Документ проекта';
            const key = (doc.url || docName).toLowerCase().trim();
            if (seenKeys.has(key)) return;

            if (q) {
              const matches = docName.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
              if (!matches) return;
            }

            seenKeys.add(key);
            items.push({
              id: `proj_doc_${p.id}_${doc.id}`,
              name: docName,
              url: doc.url,
              file_data: doc.file_data,
              file_size: doc.file_size,
              file_mime: doc.file_mime,
              file_type: doc.type || 'other',
              source: `Проект: "${p.name}"`,
              sourceType: 'project',
              created_at: doc.created_at
            });
          }
        });
      }
    });

    return items;
  }, [activeDocProjectId, archiveDbDocs, tasks, projects, targetDocOrgId, archiveSearchQuery]);

  const isUserAllowedProject = (proj: Project): boolean => {
    if (isCurrentUserAdmin) return true; // Owners and Admins can view all projects
    const ownerId = getProjectOwnerId(proj);
    if (ownerId && ownerId === currentEmployeeId) return true; // Project Owner / Creator
    if (proj.member_ids && proj.member_ids.includes(currentEmployeeId)) return true; // Explicit team member from project_members
    return false;
  };

  // Scoped Projects by Org and User Access
  const scopedProjects = projects.filter(p => {
    const matchesOrg = selectedOrgId === 'all' || p.organization_id === selectedOrgId;
    const matchesAccess = isUserAllowedProject(p);
    return matchesOrg && matchesAccess;
  });

  // Extract all unique category names dynamically from existing projects + defaults
  const allCategoryKeys = Array.from(new Set([
    'construction', 'it', 'general',
    ...projects.map(p => p.category).filter(Boolean) as string[],
    ...customCategories
  ]));

  const getCategoryLabel = (catKey: string) => {
    const found = DEFAULT_CATEGORIES.find(c => c.key === catKey);
    if (found) return found.label;
    return catKey;
  };

  const getCategoryInfo = (catKey: string) => {
    const found = DEFAULT_CATEGORIES.find(c => c.key === catKey);
    if (found) return { label: found.label, icon: found.icon, badgeClass: found.colorClass };
    return {
      label: catKey,
      icon: '🏷️',
      badgeClass: 'bg-purple-500/10 text-purple-300 border-purple-500/20'
    };
  };

  // Filtered Projects
  const filteredProjects = scopedProjects.filter(p => {
    if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchDesc = p.description?.toLowerCase().includes(q) || false;
      return matchName || matchDesc;
    }
    return true;
  });

  // Open Create/Edit Project Modal
  const handleOpenProjectModal = (proj?: Project) => {
    setShowOrgDropdown(false);
    setShowCategoryDropdown(false);
    setShowStatusDropdown(false);
    setIsAddingNewCategory(false);
    setNewCategoryName('');

    if (proj) {
      setEditingProject(proj);
      setFormName(proj.name);
      setFormDescription(proj.description || '');
      setFormOrgId(proj.organization_id || organizations[0]?.id || '');
      setFormCategory(proj.category || 'construction');
      setFormBudget(proj.budget ? String(proj.budget) : '');
      setFormStatus(proj.status || 'active');
      setFormColor(proj.color || '#3b82f6');
      setFormStartDate(proj.start_date || '');
      setFormTargetDate(proj.target_date || '');
      setFormMemberIds(proj.member_ids || []);
    } else {
      setEditingProject(null);
      setFormName('');
      setFormDescription('');
      setFormOrgId(selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || '');
      setFormCategory('construction');
      setFormBudget('');
      setFormStatus('active');
      setFormColor('#3b82f6');
      setFormStartDate('');
      setFormTargetDate('');
      setFormMemberIds([]);
    }
    setIsProjectModalOpen(true);
  };

  const handleSaveProject = () => {
    if (!formName.trim()) return;

    const finalCategory = isAddingNewCategory && newCategoryName.trim()
      ? newCategoryName.trim()
      : formCategory;

    if (isAddingNewCategory && newCategoryName.trim()) {
      if (!customCategories.includes(newCategoryName.trim())) {
        setCustomCategories(prev => [...prev, newCategoryName.trim()]);
      }
    }

    const projectPayload = {
      name: formName.trim(),
      description: formDescription.trim() || undefined,
      organization_id: formOrgId || undefined,
      category: finalCategory,
      budget: formBudget ? Number(formBudget) : undefined,
      status: formStatus,
      color: formColor,
      member_ids: formMemberIds,
      start_date: formStartDate || undefined,
      target_date: formTargetDate || undefined,
      documents: editingProject?.documents || [],
      contacts: editingProject?.contacts || []
    };

    if (editingProject) {
      onUpdateProject(editingProject.id, projectPayload);
    } else {
      onAddProject(projectPayload);
    }
    setIsProjectModalOpen(false);
  };

  // Handle Local File Upload
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsFileUploading(true);
    setUploadedFileName(file.name);
    setUploadedFileSize(file.size);
    setUploadedFileMime(file.type || 'application/octet-stream');

    if (!docTitle) {
      setDocTitle(file.name.replace(/\.[^/.]+$/, ''));
    }

    const reader = new FileReader();
    reader.onload = () => {
      setUploadedFileData(reader.result as string);
      setIsFileUploading(false);
    };
    reader.onerror = () => {
      console.error('File reading error');
      setIsFileUploading(false);
    };
    reader.readAsDataURL(file);
  };

  // Add Document to Project
  const handleAddDocument = async () => {
    if (!activeDocProjectId || !docTitle.trim()) return;
    const project = projects.find(p => p.id === activeDocProjectId);
    if (!project) return;

    const newDoc: ProjectDocument = {
      id: `doc_${Date.now()}`,
      title: docTitle.trim(),
      type: docType,
      url: docUploadMode === 'url' ? (docUrl.trim() || 'https://docs.google.com') : undefined,
      file_data: docUploadMode === 'file' ? (uploadedFileData || undefined) : undefined,
      file_name: docUploadMode === 'file' ? (uploadedFileName || undefined) : undefined,
      file_size: docUploadMode === 'file' ? (uploadedFileSize || undefined) : undefined,
      file_mime: docUploadMode === 'file' ? (uploadedFileMime || undefined) : undefined,
      notes: docNotes.trim() || undefined,
      created_at: new Date().toISOString()
    };

    const updatedDocs = [...(project.documents || []), newDoc];

    // 1. Direct update to Supabase projects table
    const supabase = getSupabaseClient(config);
    if (supabase) {
      const { error } = await supabase
        .from('projects')
        .update({ documents: updatedDocs })
        .eq('id', project.id);
      if (error) {
        console.warn('Supabase projects.update documents notice:', error);
      }
    }

    // 2. Persist to Supabase 'documents' table (org vault & vector archive)
    try {
      const catMap: Record<string, string> = {
        smeta: 'Смета',
        tz: 'ТЗ',
        contract: 'Договор',
        design: 'Проект / Чертеж',
        link: 'Ссылка'
      };
      await insertDocumentToDB(config, {
        title: docTitle.trim(),
        file_type: docType,
        category: catMap[docType] || 'Inbox',
        source: docUploadMode === 'url' ? 'google_doc' : 'upload',
        url: docUploadMode === 'url' ? (docUrl.trim() || 'https://docs.google.com') : (uploadedFileData || ''),
        file_size: uploadedFileSize ? `${(uploadedFileSize / 1024 / 1024).toFixed(2)} MB` : undefined,
        project_id: project.id,
        organization_id: targetDocOrgId,
        created_by: currentEmployeeId,
        created_at: new Date().toISOString()
      });
    } catch (e) {
      console.warn('insertDocumentToDB error in handleAddDocument:', e);
    }

    onUpdateProject(project.id, { documents: updatedDocs });
    onRefreshProjects?.();

    // Reset doc form
    setActiveDocProjectId(null);
    setDocTitle('');
    setDocUrl('');
    setDocNotes('');
    setUploadedFileData(null);
    setUploadedFileName(null);
    setUploadedFileSize(null);
    setUploadedFileMime(null);
  };

  // Attach Document from Archive to Project
  const handleAttachFromArchive = async (fileItem: {
    id: string;
    db_id?: string;
    name: string;
    url?: string;
    file_data?: string;
    file_size?: number;
    file_mime?: string;
    file_type?: string;
    source: string;
  }) => {
    if (!activeDocProjectId) return;
    const project = projects.find(p => p.id === activeDocProjectId);
    if (!project) return;

    // Prevent duplicate attachments guard
    if (isDocAlreadyAttached(fileItem)) {
      return;
    }

    const newDoc: ProjectDocument = {
      id: `doc_arch_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      db_id: fileItem.db_id,
      title: fileItem.name,
      type: fileItem.file_type || 'other',
      url: fileItem.url || undefined,
      file_data: fileItem.file_data || undefined,
      file_name: fileItem.name,
      file_size: fileItem.file_size || undefined,
      file_mime: fileItem.file_mime || undefined,
      notes: `Прикреплено из архива (${fileItem.source})`,
      created_at: new Date().toISOString()
    };

    const updatedDocs = [...(project.documents || []), newDoc];

    // Supabase direct update
    const supabase = getSupabaseClient(config);
    if (supabase) {
      const { error } = await supabase
        .from('projects')
        .update({ documents: updatedDocs })
        .eq('id', project.id);
      if (error) {
        console.error('Ошибка сохранения документа из архива в Supabase:', error);
      }

      // If document came from 'documents' table, link project_id if it was null or keep association
      if (fileItem.db_id) {
        try {
          await supabase
            .from('documents')
            .update({ project_id: project.id })
            .eq('id', fileItem.db_id);
        } catch (_) {}
      }
    }

    onUpdateProject(project.id, { documents: updatedDocs });
    onRefreshProjects?.();

    // Reset doc form
    setActiveDocProjectId(null);
    setDocTitle('');
    setDocUrl('');
    setDocNotes('');
    setArchiveSearchQuery('');
  };

  // Detach / Delete document from project with confirmation and database update
  const handleConfirmDetachDocument = async () => {
    if (!docToDetach) return;
    const { projectId, doc } = docToDetach;
    const project = projects.find(p => p.id === projectId);
    if (!project) {
      setDocToDetach(null);
      return;
    }

    setIsDetachingDoc(true);
    try {
      const updatedDocs = (project.documents || []).filter(d => d.id !== doc.id);

      // 1. Update projects table in Supabase
      const supabase = getSupabaseClient(config);
      if (supabase) {
        const { error: projError } = await supabase
          .from('projects')
          .update({ documents: updatedDocs })
          .eq('id', projectId);

        if (projError) {
          console.warn('Ошибка обновления documents в таблице projects:', projError);
        }

        // 2. Unlink project_id from the document in 'documents' table in Supabase
        try {
          if (doc.db_id) {
            await supabase
              .from('documents')
              .update({ project_id: null })
              .eq('id', doc.db_id);
          } else {
            // Try unlinking by id
            await supabase
              .from('documents')
              .update({ project_id: null })
              .eq('id', doc.id)
              .eq('project_id', projectId);

            // Also try unlinking by url if present
            const targetUrl = doc.url || doc.file_data;
            if (targetUrl && targetUrl !== '#') {
              await supabase
                .from('documents')
                .update({ project_id: null })
                .eq('project_id', projectId)
                .eq('url', targetUrl);
            }
          }
        } catch (dbErr) {
          console.warn('Ошибка сброса project_id в таблице documents:', dbErr);
        }
      }

      // 3. Update React states immediately
      onUpdateProject(projectId, { documents: updatedDocs });
      onRefreshProjects?.();
    } catch (err) {
      console.error('Ошибка отвязки документа:', err);
    } finally {
      setIsDetachingDoc(false);
      setDocToDetach(null);
    }
  };

  const handleDeleteDocument = (projectId: string, docId: string) => {
    const project = projects.find(p => p.id === projectId);
    const doc = project?.documents?.find(d => d.id === docId);
    if (project && doc) {
      setDocToDetach({ projectId, doc });
    }
  };

  // Add Contact to Project
  const handleAddContact = async () => {
    if (!activeContactProjectId || !cntName.trim()) return;
    const project = projects.find(p => p.id === activeContactProjectId);
    if (!project) return;

    const newContact: ProjectContact = {
      id: `cnt_${Date.now()}`,
      name: cntName.trim(),
      role: cntRole.trim() || 'Заказчик',
      phone: cntPhone.trim() || undefined,
      telegram: cntTelegram.trim().replace(/^@/, '') || undefined,
      email: cntEmail.trim() || undefined,
      notes: cntNotes.trim() || undefined
    };

    const updatedContacts = [...(project.contacts || []), newContact];
    onUpdateProject(project.id, { contacts: updatedContacts });

    // Reset contact form
    setActiveContactProjectId(null);
    setCntName('');
    setCntRole('');
    setCntPhone('');
    setCntTelegram('');
    setCntEmail('');
    setCntNotes('');
  };

  const handleDeleteContact = (projectId: string, contactId: string) => {
    const project = projects.find(p => p.id === projectId);
    if (!project) return;
    const updatedContacts = (project.contacts || []).filter(c => c.id !== contactId);
    onUpdateProject(project.id, { contacts: updatedContacts });
  };

  // Summary Metrics
  const totalBudgetSum = scopedProjects.reduce((acc, p) => acc + (Number(p.budget) || 0), 0);

  // Detailed financial calculations per project (direct expenses + splits + incomes)
  const getProjectExpenseItems = (proj: Project) => {
    const items: Array<{
      expense: Expense;
      isSplit: boolean;
      allocatedAmount: number;
      splitPct?: number;
    }> = [];

    expenses.forEach(e => {
      const isSplit = Boolean(e.is_split || (e.splits && e.splits.length > 0));
      if (isSplit) {
        // Look in e.splits or global expenseSplits
        const splitInExpense = e.splits?.find(s => s.project_id === proj.id);
        const splitInGlobal = expenseSplits.find(s => s.expense_id === e.id && s.project_id === proj.id);
        const matched = splitInExpense || splitInGlobal;
        if (matched) {
          const amt = Number(matched.amount) || 0;
          const pct = e.amount > 0 ? Math.round((amt / Number(e.amount)) * 100) : 0;
          items.push({
            expense: e,
            isSplit: true,
            allocatedAmount: amt,
            splitPct: pct,
          });
        }
      } else {
        // Backward compatibility: single project allocation
        if (
          e.project_id === proj.id || 
          (e.linked_project_name && e.linked_project_name.toLowerCase().trim() === proj.name.toLowerCase().trim())
        ) {
          items.push({
            expense: e,
            isSplit: false,
            allocatedAmount: Number(e.amount) || 0,
          });
        }
      }
    });

    return items;
  };

  const getProjectSpent = (proj: Project) => {
    return getProjectExpenseItems(proj).reduce((acc, item) => acc + item.allocatedAmount, 0);
  };

  const getProjectIncomes = (proj: Project) => {
    return projectIncomes.filter(inc => inc.project_id === proj.id);
  };

  const getProjectIncomesTotal = (proj: Project) => {
    return getProjectIncomes(proj).reduce((acc, inc) => acc + (Number(inc.amount) || 0), 0);
  };

  const getProjectTasksValuation = (proj: Project) => {
    return tasks
      .filter(t => t.project_id === proj.id)
      .reduce((acc, t) => acc + (t.price !== undefined && t.price !== null && !isNaN(Number(t.price)) ? Number(t.price) : 0), 0);
  };

  // Unit Economics:
  // Total Incomes (Приходы / Авансы) = Sum of project incomes
  // Total Expenses (Затраты / Задачи) = Sum of task costs + contractor payouts + expense checks
  // Net Profit (Чистая прибыль / Баланс) = Total Incomes - Total Expenses
  const getProjectTotalExpenses = (proj: Project) => {
    return getProjectTasksValuation(proj) + getProjectSpent(proj);
  };

  const getProjectBalance = (proj: Project) => {
    return getProjectIncomesTotal(proj) - getProjectTotalExpenses(proj);
  };

  const handleOpenAddIncomeModal = (projectId: string) => {
    setActiveIncomeProjectId(projectId);
    setIncomeAmount('');
    setIncomeType('аванс');
    setIncomeDate(new Date().toISOString().split('T')[0]);
    setIncomeDescription('');
    setIncomeContractorId('');
    setIncomeError(null);
  };

  const handleSaveProjectIncome = async () => {
    if (!activeIncomeProjectId) return;
    const amountNum = parseFloat(incomeAmount);
    if (!amountNum || isNaN(amountNum) || amountNum <= 0) {
      setIncomeError('Укажите корректную сумму поступления');
      return;
    }

    const proj = projects.find(p => p.id === activeIncomeProjectId);
    if (!proj) return;

    setIsSavingIncome(true);
    setIncomeError(null);
    try {
      const typeMapping: Record<string, ProjectIncomeType> = {
        'аванс': 'advance',
        'оплата': 'payment',
        'инвестиции': 'advance',
        'advance': 'advance',
        'payment': 'payment',
        'final': 'final',
        'retention': 'retention',
        'other': 'other'
      };

      const finalType = typeMapping[incomeType] || 'advance';
      const typeLabel = incomeType === 'аванс' ? 'Аванс' : incomeType === 'оплата' ? 'Оплата' : incomeType === 'инвестиции' ? 'Инвестиции' : 'Поступление';
      const finalTitle = incomeDescription.trim() || `${typeLabel} по объекту «${proj.name}»`;

      await addProjectIncome(config, {
        project_id: activeIncomeProjectId,
        organization_id: proj.organization_id || (selectedOrgId !== 'all' ? selectedOrgId : undefined),
        title: finalTitle,
        amount: amountNum,
        income_type: finalType,
        date: incomeDate || new Date().toISOString().split('T')[0],
        notes: incomeDescription.trim() || undefined,
        contractor_id: incomeContractorId || undefined,
        created_by: currentEmployeeId
      });

      setActiveIncomeProjectId(null);
      showAppNotification('success', 'Поступление успешно добавлено');
      await onRefreshProjects?.();
    } catch (err: any) {
      console.error('Ошибка сохранения поступления:', err);
      setIncomeError(err?.message || 'Не удалось сохранить поступление');
    } finally {
      setIsSavingIncome(false);
    }
  };

  const handleDeleteProjectIncome = async (incomeId: string, incomeTitle: string) => {
    if (window.confirm(`Удалить поступление «${incomeTitle}»?`)) {
      try {
        await deleteProjectIncome(config, incomeId);
        showAppNotification('success', 'Поступление удалено');
        await onRefreshProjects?.();
      } catch (err) {
        console.error('Ошибка удаления поступления:', err);
      }
    }
  };

  const totalSpentSum = scopedProjects.reduce((acc, p) => acc + getProjectSpent(p), 0);
  const totalTasksValuationSum = scopedProjects.reduce((acc, p) => acc + getProjectTasksValuation(p), 0);
  const totalExpensesSum = scopedProjects.reduce((acc, p) => acc + getProjectTotalExpenses(p), 0);
  const totalIncomesSum = scopedProjects.reduce((acc, p) => acc + getProjectIncomesTotal(p), 0);
  const totalNetProfitSum = totalIncomesSum - totalExpensesSum;

  const currentOrgName = organizations.find(o => o.id === formOrgId)?.name || 'Выберите компанию';

  return (
    <div className="space-y-6 pb-16">
      {/* Top Banner Header */}
      <div className="bg-[#0b0b0c] border border-zinc-900 rounded-2xl p-5 sm:p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-48 h-48 bg-blue-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-blue-500/10 border border-blue-500/20 text-blue-400 rounded-xl">
                <FolderKanban className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Управление Проектами</h2>
              <span className="px-2.5 py-0.5 bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[10px] font-mono font-bold rounded-full uppercase">
                Свои категории & База файлов
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1.5 max-w-2xl leading-relaxed">
              Централизованная база всех объектов строительства, IT-проектов и коммерческих инициатив. Загружайте файлы смет и договоров прямо в хранилище, управляйте произвольными категориями и контактами ответственных лиц.
            </p>
          </div>

          <button
            id="create-project-btn"
            type="button"
            onClick={() => handleOpenProjectModal()}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-[0_0_15px_rgba(59,130,246,0.3)] flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>Новый Проект</span>
          </button>
        </div>

        {/* Global Project Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3 mt-6">
          <div className="bg-zinc-950/60 border border-zinc-900 p-3.5 rounded-xl">
            <span className="text-[10px] font-mono text-zinc-500 uppercase font-bold block">Всего объектов</span>
            <h4 className="text-lg font-bold text-zinc-100 font-mono mt-1">{scopedProjects.length} объектов</h4>
          </div>
          <div className="bg-zinc-950/60 border border-zinc-900 p-3.5 rounded-xl">
            <span className="text-[10px] font-mono text-zinc-500 uppercase font-bold block">Приходы / Авансы</span>
            <h4 className="text-lg font-bold text-emerald-400 font-mono mt-1">+{totalIncomesSum.toLocaleString('ru-RU')} BYN</h4>
          </div>
          <div className="bg-zinc-950/60 border border-zinc-900 p-3.5 rounded-xl">
            <span className="text-[10px] font-mono text-zinc-500 uppercase font-bold block">Затраты (Задачи + Чеки)</span>
            <h4 className="text-lg font-bold text-rose-400 font-mono mt-1">{totalExpensesSum.toLocaleString('ru-RU')} BYN</h4>
          </div>
          <div className={`p-3.5 rounded-xl border ${
            totalNetProfitSum > 0 ? 'bg-emerald-500/5 border-emerald-500/25' : totalNetProfitSum < 0 ? 'bg-rose-500/5 border-rose-500/25' : 'bg-zinc-950/60 border-zinc-900'
          }`}>
            <span className="text-[10px] font-mono text-zinc-400 uppercase font-bold block flex items-center gap-1">
              <DollarSign className="w-3 h-3 text-emerald-400" /> Чистая прибыль
            </span>
            <h4 className={`text-lg font-bold font-mono mt-1 ${
              totalNetProfitSum > 0 ? 'text-emerald-400' : totalNetProfitSum < 0 ? 'text-rose-400' : 'text-zinc-200'
            }`}>
              {totalNetProfitSum > 0 ? '+' : ''}{totalNetProfitSum.toLocaleString('ru-RU')} BYN
            </h4>
          </div>
          <div className="bg-zinc-950/60 border border-zinc-900 p-3.5 rounded-xl">
            <span className="text-[10px] font-mono text-zinc-500 uppercase font-bold block">Плановый бюджет</span>
            <h4 className="text-lg font-bold text-zinc-300 font-mono mt-1">{totalBudgetSum.toLocaleString('ru-RU')} BYN</h4>
          </div>
        </div>
      </div>

      {/* Toolbar: Category tabs and search */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#0d0d0e] border border-zinc-900 p-3 rounded-2xl">
        {/* Dynamic Category Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none max-w-full">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedCategory === 'all' ? 'bg-zinc-800 text-white border border-zinc-700' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Все категории ({scopedProjects.length})
          </button>

          {allCategoryKeys.map(catKey => {
            const catInfo = getCategoryInfo(catKey);
            const count = scopedProjects.filter(p => p.category === catKey).length;
            const isSelected = selectedCategory === catKey;

            return (
              <button
                key={catKey}
                type="button"
                onClick={() => setSelectedCategory(catKey)}
                className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${
                  isSelected
                    ? 'bg-blue-600/20 text-blue-300 border border-blue-500/40 shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900'
                }`}
              >
                <span>{catInfo.icon}</span>
                <span>{catInfo.label}</span>
                <span className="text-[10px] opacity-70">({count})</span>
              </button>
            );
          })}
        </div>

        {/* Search Input */}
        <div className="relative w-full md:w-64 shrink-0">
          <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск объекта или сметы..."
            className="w-full bg-zinc-950 border border-zinc-850 rounded-xl pl-8 pr-3 py-1.5 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-700 font-mono"
          />
        </div>
      </div>

      {/* Projects List / Cards */}
      <div className="space-y-4">
        {filteredProjects.length === 0 ? (
          <div className="py-12 bg-[#0c0c0d] border border-zinc-900 rounded-2xl text-center space-y-2">
            <FolderKanban className="w-8 h-8 text-zinc-600 mx-auto" />
            <p className="text-sm font-semibold text-zinc-400">Проекты не найдены</p>
            <p className="text-xs text-zinc-600">Нажмите "Новый Проект" чтобы добавить объект в систему.</p>
          </div>
        ) : (
          <AnimatePresence mode="popLayout">
            {filteredProjects.map(project => {
              const isExpanded = expandedProjectId === project.id;
              const org = organizations.find(o => o.id === project.organization_id);
              const projTasks = tasks.filter(t => t.project_id === project.id);
              const tasksValuation = getProjectTasksValuation(project);
              const spentAmount = getProjectSpent(project);
              const totalProjectExpenses = getProjectTotalExpenses(project);
              const incomeAmount = getProjectIncomesTotal(project);
              const financialBalance = getProjectBalance(project);
              const budget = Number(project.budget) || 0;
              const usagePct = budget > 0 ? Math.min(Math.round((totalProjectExpenses / budget) * 100), 100) : 0;
              const isOverbudget = budget > 0 && totalProjectExpenses > budget;

              const categoryInfo = getCategoryInfo(project.category || 'general');
              const statusInfo = STATUS_MAP[project.status || 'active'] || STATUS_MAP.active;
              const currentUserId = currentEmployeeId;
              const isOwner = getProjectOwnerId(project) === currentUserId;
              const creatorId = getProjectOwnerId(project);
              const creator = employees.find(e => e.id === creatorId);

              return (
                <motion.div 
                  key={project.id}
                  layout
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.95, y: -10, transition: { duration: 0.25 } }}
                  transition={{ duration: 0.2 }}
                  className={`bg-[#0c0c0d] border rounded-2xl transition-all overflow-hidden ${
                    isExpanded ? 'border-zinc-700 shadow-2xl ring-1 ring-zinc-700/50' : 'border-zinc-900 hover:border-zinc-800'
                  }`}
                >
                  {/* Project Header Bar */}
                  <div 
                    onClick={() => setExpandedProjectId(isExpanded ? null : project.id)}
                    className="p-5 cursor-pointer flex flex-col md:flex-row md:items-center justify-between gap-4 select-none hover:bg-zinc-900/30 transition-colors"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div 
                        className="w-3.5 h-12 rounded-full shrink-0 mt-0.5" 
                        style={{ backgroundColor: project.color || '#3b82f6' }} 
                      />
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-white tracking-tight truncate">{project.name}</h3>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold border ${categoryInfo.badgeClass}`}>
                            {categoryInfo.icon} {categoryInfo.label}
                          </span>
                          {org && (
                            <span className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-400 text-[10px] font-mono rounded-md flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-zinc-500" />
                              {org.name}
                            </span>
                          )}
                          {creator && (
                            <span className="px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-400 text-[10px] font-mono rounded-md flex items-center gap-1" title="Создатель проекта">
                              <User className="w-3 h-3 text-amber-500" />
                              {creator.full_name}
                            </span>
                          )}
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase border ${statusInfo.badgeClass}`}>
                            {statusInfo.label}
                          </span>
                        </div>

                        <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                          {project.description || 'Описание и технические детали проекта не заполнены.'}
                        </p>
                      </div>
                    </div>

                    {/* Financial Metrics & Uniform Action Buttons */}
                    <div className="flex items-center gap-5 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-zinc-900">
                      {/* Financial Balance & Budget Bar */}
                      <div className="flex flex-col sm:flex-row items-end sm:items-center gap-4">
                        {/* Income & Balance */}
                        <div className="text-right space-y-1">
                          <div className="flex items-center justify-end gap-1.5 text-[11px] font-mono">
                            <span className="text-zinc-500">Поступления:</span>
                            <span className="text-emerald-400 font-bold">+{incomeAmount.toLocaleString('ru-RU')} BYN</span>
                          </div>
                          {tasksValuation > 0 && (
                            <div className="flex items-center justify-end gap-1.5 text-[11px] font-mono">
                              <span className="text-zinc-500 flex items-center gap-1">
                                <Coins className="w-2.5 h-2.5 text-amber-400" /> Оценка задач:
                              </span>
                              <span className="text-amber-300 font-bold">{tasksValuation.toLocaleString('ru-RU')} BYN</span>
                            </div>
                          )}
                          <div className="flex items-center justify-end gap-1.5 text-[11px] font-mono">
                            <span className="text-zinc-500">Баланс:</span>
                            <span className={`font-bold px-1.5 py-0.5 rounded text-[10px] ${
                              financialBalance > 0 
                                ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                                : financialBalance < 0 
                                  ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' 
                                  : 'bg-zinc-800 text-zinc-400'
                            }`}>
                              {financialBalance > 0 ? '+' : ''}{financialBalance.toLocaleString('ru-RU')} BYN
                            </span>
                          </div>
                        </div>

                        {/* Budget Bar */}
                        <div className="text-right space-y-1 min-w-[150px]">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                            <span className="text-zinc-500 font-bold">Расход:</span>
                            <span className={isOverbudget ? 'text-rose-400 font-bold' : 'text-zinc-200 font-bold'}>
                              {spentAmount.toLocaleString('ru-RU')} / {budget > 0 ? `${budget.toLocaleString('ru-RU')} BYN` : 'не задан'}
                            </span>
                          </div>
                          {budget > 0 && (
                            <div className="w-full bg-zinc-900 h-2 rounded-full overflow-hidden border border-zinc-800">
                              <div 
                                className={`h-full transition-all duration-500 ${
                                  isOverbudget ? 'bg-rose-500' : usagePct > 80 ? 'bg-amber-400' : 'bg-emerald-400'
                                }`}
                                style={{ width: `${Math.min(usagePct, 100)}%` }}
                              />
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Action Icons matching other panels */}
                      <div className="flex items-center gap-1.5">
                        {isCurrentUserAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenProjectModal(project);
                            }}
                            className="p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 hover:border-zinc-700 rounded-xl transition-all cursor-pointer shadow-sm"
                            title="Редактировать проект"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {isCurrentUserAdmin && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (window.confirm(`Удалить проект "${project.name}"?`)) {
                                onDeleteProject(project.id);
                              }
                            }}
                            className="p-2 bg-zinc-900 hover:bg-rose-950/60 text-zinc-400 hover:text-rose-400 border border-zinc-800 hover:border-rose-900/50 rounded-xl transition-all cursor-pointer shadow-sm"
                            title="Удалить проект"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                {/* Expanded Details Body */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      className="border-t border-zinc-900 bg-zinc-950/80 p-5 space-y-6"
                    >
                      {/* Sub-section 1: Documentation & Uploaded Files */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-zinc-900 pb-2 flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-emerald-400" />
                            <h4 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider">
                              Документация, Сметы и Файлы ({project.documents?.length || 0})
                            </h4>
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDocProjectId(project.id);
                                setDocUploadMode('archive');
                                setArchiveSearchQuery('');
                              }}
                              className="px-2.5 py-1 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <FolderOpen className="w-3 h-3" />
                              <span>Прикрепить из архива</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveDocProjectId(project.id);
                                setDocUploadMode('file');
                              }}
                              className="px-2.5 py-1 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                            >
                              <Paperclip className="w-3 h-3" />
                              <span>Загрузить файл</span>
                            </button>
                          </div>
                        </div>

                        {(!project.documents || project.documents.length === 0) ? (
                          <p className="text-xs text-zinc-600 italic py-2">
                            Нет прикрепленных файлов или смет. Загрузите PDF, Excel сметы или прикрепите файлы из архива организации.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {project.documents.map(doc => {
                              const docTypeInfo = DOC_TYPE_MAP[doc.type] || DOC_TYPE_MAP.other;
                              const isDirectFile = !!doc.file_data;

                              return (
                                <div 
                                  key={doc.id}
                                  className="bg-[#0e0e10] border border-zinc-850 p-3 rounded-xl flex flex-col justify-between gap-3 group hover:border-zinc-700 transition-all"
                                >
                                  <div className="space-y-1.5">
                                    <div className="flex items-start justify-between gap-2">
                                      <span className={`px-2 py-0.5 rounded text-[9px] font-mono font-bold border ${docTypeInfo.color}`}>
                                        {docTypeInfo.icon} {docTypeInfo.label}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setDocToDetach({ projectId: project.id, doc })}
                                        className="p-1.5 bg-zinc-950 hover:bg-rose-950/40 border border-zinc-850 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 rounded-xl transition-colors cursor-pointer"
                                        title="Отвязать документ от проекта"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <h5 className="text-xs font-bold text-zinc-100 line-clamp-2">{doc.title}</h5>

                                    {isDirectFile && (
                                      <div className="flex items-center gap-1 text-[10px] font-mono text-emerald-400 bg-emerald-500/5 px-2 py-1 rounded border border-emerald-500/10">
                                        <Paperclip className="w-3 h-3 shrink-0" />
                                        <span className="truncate">{doc.file_name || 'Локальный файл'}</span>
                                        {doc.file_size && (
                                          <span className="ml-auto text-zinc-500 shrink-0">
                                            {(doc.file_size / 1024 / 1024).toFixed(2)} MB
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    {doc.notes && (
                                      <p className="text-[10px] text-zinc-500 italic line-clamp-2">{doc.notes}</p>
                                    )}
                                  </div>

                                  <div className="flex items-center gap-1.5 mt-2">
                                    <button
                                      type="button"
                                      onClick={() => setViewerDoc({
                                        url: (isDirectFile ? doc.file_data : doc.url) || '#',
                                        fileType: doc.type || 'document',
                                        title: doc.title || doc.file_name || 'Документ'
                                      })}
                                      className="flex-1 px-2.5 py-1.5 bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-300 rounded-lg text-[11px] font-mono font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5 text-blue-400" />
                                      <span>Просмотр</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => forceDownloadDocument(
                                        (isDirectFile ? doc.file_data : doc.url) || '', 
                                        doc.file_name || doc.title || 'document'
                                      )}
                                      className="p-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-300 hover:text-emerald-200 rounded-lg text-[11px] font-mono transition-all cursor-pointer flex items-center justify-center shrink-0"
                                      title="Скачать файл"
                                    >
                                      <Download className="w-3.5 h-3.5 text-emerald-400" />
                                    </button>

                                    {doc.url && !isDirectFile && doc.url.startsWith('http') && (
                                      <a
                                        href={doc.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-1.5 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 text-zinc-300 hover:text-white rounded-lg text-[11px] font-mono transition-all cursor-pointer flex items-center justify-center shrink-0"
                                        title="Открыть внешнюю ссылку"
                                      >
                                        <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* Sub-section 2: Stakeholders & Contacts */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-zinc-900 pb-2">
                          <div className="flex items-center gap-2">
                            <Phone className="w-4 h-4 text-blue-400" />
                            <h4 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider">
                              Контакты и Ответственные Лица ({project.contacts?.length || 0})
                            </h4>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveContactProjectId(project.id)}
                            className="px-2.5 py-1 bg-blue-500/10 hover:bg-blue-500/20 text-blue-400 border border-blue-500/20 rounded-lg text-[11px] font-mono font-bold flex items-center gap-1 transition-all cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Добавить контакт</span>
                          </button>
                        </div>

                        {(!project.contacts || project.contacts.length === 0) ? (
                          <p className="text-xs text-zinc-600 italic py-2">
                            Контакты заказчиков, подрядчиков и инженеров не добавлены.
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            {project.contacts.map(cnt => (
                              <div 
                                key={cnt.id}
                                className="bg-[#0e0e10] border border-zinc-850 p-3 rounded-xl space-y-2 relative group hover:border-zinc-700 transition-all"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <h5 className="text-xs font-bold text-white flex items-center gap-1.5">
                                      <User className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                                      {cnt.name}
                                    </h5>
                                    <span className="text-[10px] text-zinc-500 font-mono block mt-0.5">{cnt.role}</span>
                                  </div>
                                  {isCurrentUserAdmin && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteContact(project.id, cnt.id)}
                                      className="p-1.5 bg-zinc-950 hover:bg-rose-950/40 border border-zinc-850 hover:border-rose-500/30 text-zinc-500 hover:text-rose-400 rounded-xl transition-colors cursor-pointer"
                                      title="Удалить контакт"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                {cnt.notes && (
                                  <p className="text-[10px] text-zinc-400 bg-zinc-900/60 p-2 rounded-lg border border-zinc-850/60 leading-tight">
                                    {cnt.notes}
                                  </p>
                                )}

                                <div className="flex items-center gap-1.5 pt-1">
                                  {cnt.phone && (
                                    <a
                                      href={`tel:${cnt.phone.replace(/[^\d+]/g, '')}`}
                                      className="flex-1 px-2.5 py-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/20 text-emerald-400 rounded-lg text-[10px] font-mono font-bold flex items-center justify-center gap-1 transition-all"
                                    >
                                      <Phone className="w-3 h-3" />
                                      <span>{cnt.phone}</span>
                                    </a>
                                  )}
                                  {cnt.telegram && (
                                    <a
                                      href={`https://t.me/${cnt.telegram}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="px-2.5 py-1.5 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 text-cyan-400 rounded-lg text-[10px] font-mono font-bold flex items-center gap-1 transition-all"
                                    >
                                      <Send className="w-3 h-3" />
                                      <span>@{cnt.telegram}</span>
                                    </a>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Sub-section 3: Associated Tasks */}
                      <div className="space-y-3">
                        <div className="flex items-center justify-between border-b border-zinc-900 pb-2 flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <Briefcase className="w-4 h-4 text-amber-400" />
                            <h4 className="text-xs font-mono font-bold text-zinc-300 uppercase tracking-wider">
                              Задачи по объекту ({projTasks.length})
                            </h4>
                          </div>
                          {tasksValuation > 0 && (
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/10 border border-amber-500/25 text-amber-300 flex items-center gap-1">
                              <Coins className="w-3 h-3 text-amber-400" />
                              Оценка задач: {tasksValuation.toLocaleString('ru-RU')} BYN
                            </span>
                          )}
                        </div>

                        {projTasks.length === 0 ? (
                          <p className="text-xs text-zinc-600 italic py-1">Задачи по этому проекту пока не созданы.</p>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {projTasks.slice(0, 8).map(t => (
                              <div
                                key={t.id}
                                onClick={() => onOpenTaskDrawer?.(t)}
                                className="p-2.5 bg-[#0e0e10] border border-zinc-850 hover:border-zinc-700 rounded-xl cursor-pointer transition-all flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0 flex-1">
                                  <span className="text-xs font-semibold text-zinc-200 truncate block">{t.title}</span>
                                  {t.price !== undefined && t.price !== null && Number(t.price) > 0 && (
                                    <span className="text-[10px] font-mono font-bold text-amber-400/90 flex items-center gap-1 mt-0.5">
                                      <Coins className="w-2.5 h-2.5 text-amber-400" />
                                      {Number(t.price).toLocaleString('ru-RU')} BYN
                                    </span>
                                  )}
                                </div>
                                <span className={`px-2 py-0.5 rounded text-[9px] font-mono uppercase font-bold shrink-0 ${
                                  t.status === 'done' ? 'bg-emerald-500/10 text-emerald-400' : 'bg-amber-500/10 text-amber-400'
                                }`}>
                                  {t.status === 'done' ? 'Выполнено' : 'В работе'}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Sub-section 4: Project Financials, Splits & Incomes */}
                      {(() => {
                        const projExpenseItems = getProjectExpenseItems(project);
                        const projIncomes = getProjectIncomes(project);
                        const totalSpent = projExpenseItems.reduce((acc, curr) => acc + curr.allocatedAmount, 0);
                        const totalIncomes = projIncomes.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
                        const balance = totalIncomes - totalSpent;
                        const projTasksValuation = getProjectTasksValuation(project);
                        const pricedTasksCount = projTasks.filter(t => t.price !== undefined && t.price !== null && Number(t.price) > 0).length;

                        return (
                          <div className="space-y-4 pt-2">
                            {/* Header & Balance Cards */}
                            <div className="border-b border-zinc-900 pb-3 space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-2.5">
                                  <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 shrink-0">
                                    <DollarSign className="w-5 h-5" />
                                  </div>
                                  <div>
                                    <h4 className="text-sm font-bold text-white tracking-wide">
                                      Финансы, сметы и юнит-экономика по объекту
                                    </h4>
                                    <p className="text-[11px] font-mono text-zinc-400">
                                      Учет входящих оплат, авансов, сметных расходов и расчет чистой прибыли
                                    </p>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAddIncomeModal(project.id)}
                                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-medium px-4 py-2 rounded-lg flex items-center gap-2 shadow-lg shadow-emerald-950/40 transition-all cursor-pointer text-xs shrink-0 self-start sm:self-auto"
                                >
                                  <Plus className="w-4 h-4 stroke-[2.5]" />
                                  <span>Приход ресурсов</span>
                                </button>
                              </div>

                              {/* 4 Metric Tiles */}
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                                <div className="p-3 bg-zinc-950/80 border border-zinc-850 rounded-xl">
                                  <span className="text-[10px] font-mono text-zinc-500 uppercase block">Поступления / Авансы</span>
                                  <span className="text-sm font-mono font-bold text-emerald-400 mt-0.5 block">
                                    +{totalIncomes.toLocaleString('ru-RU')} BYN
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono">{projIncomes.length} платежей</span>
                                </div>

                                <div className="p-3 bg-zinc-950/80 border border-amber-500/25 rounded-xl bg-amber-500/5">
                                  <span className="text-[10px] font-mono text-amber-400 uppercase block flex items-center gap-1">
                                    <Coins className="w-3 h-3 text-amber-400" /> Оценка задач (Юнит-эк.)
                                  </span>
                                  <span className="text-sm font-mono font-bold text-amber-300 mt-0.5 block">
                                    {projTasksValuation.toLocaleString('ru-RU')} BYN
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono">{pricedTasksCount} задач с оценкой</span>
                                </div>

                                <div className="p-3 bg-zinc-950/80 border border-zinc-850 rounded-xl">
                                  <span className="text-[10px] font-mono text-zinc-500 uppercase block">Затраты (сметные + сплиты)</span>
                                  <span className="text-sm font-mono font-bold text-zinc-200 mt-0.5 block">
                                    {totalSpent.toLocaleString('ru-RU')} BYN
                                  </span>
                                  <span className="text-[10px] text-zinc-500 font-mono">{projExpenseItems.length} записей расхода</span>
                                </div>

                                <div className="p-3 bg-zinc-950/80 border border-zinc-850 rounded-xl">
                                  <span className="text-[10px] font-mono text-zinc-500 uppercase block">Финансовое сальдо (Баланс)</span>
                                  <span className={`text-sm font-mono font-bold mt-0.5 block ${
                                    balance > 0 ? 'text-emerald-400' : balance < 0 ? 'text-rose-400' : 'text-zinc-400'
                                  }`}>
                                    {balance > 0 ? '+' : ''}{balance.toLocaleString('ru-RU')} BYN
                                  </span>
                                  <span className="text-[10px] font-mono">
                                    {balance > 0 ? (
                                      <span className="text-emerald-500">Профицит (прибыль)</span>
                                    ) : balance < 0 ? (
                                      <span className="text-rose-500">Дефицит (перерасход)</span>
                                    ) : (
                                      <span className="text-zinc-500">Баланс в нуле</span>
                                    )}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {/* Incomes List & Action Bar */}
                            <div className="space-y-2.5">
                              <div className="flex items-center gap-2">
                                <h5 className="text-xs font-mono font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                                  <span>Поступления средств ({projIncomes.length})</span>
                                </h5>
                                <span className="text-[11px] font-mono text-zinc-500">
                                  Всего: +{totalIncomes.toLocaleString('ru-RU')} BYN
                                </span>
                              </div>

                              {projIncomes.length === 0 ? (
                                <div className="p-3.5 bg-zinc-950/70 border border-zinc-850 border-dashed rounded-xl">
                                  <p className="text-xs font-medium text-zinc-300">
                                    Поступления еще не добавлены.
                                  </p>
                                  <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                                    Зафиксируйте входящий аванс от заказчика или оплату за этап для расчета чистой прибыли объекта.
                                  </p>
                                </div>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                  {projIncomes.map(inc => (
                                    <div key={inc.id} className="p-2.5 bg-[#0e0e10] border border-zinc-850 rounded-xl flex items-center justify-between gap-2 text-xs group hover:border-zinc-700 transition-all">
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex items-center gap-2">
                                          <span className="font-bold text-zinc-200 truncate">{inc.title}</span>
                                          <span className="px-1.5 py-0.2 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded text-[9px] font-mono">
                                            {inc.income_type === 'advance' ? 'Аванс' : inc.income_type === 'final' ? 'Финальный' : 'Оплата'}
                                          </span>
                                        </div>
                                        <div className="text-[10px] font-mono text-zinc-500">
                                          <span>{inc.date}</span>
                                          {inc.notes && <span className="ml-2 text-zinc-400">• {inc.notes}</span>}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-2.5 shrink-0">
                                        <span className="font-mono font-bold text-emerald-400">
                                          +{Number(inc.amount).toLocaleString('ru-RU')} BYN
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteProjectIncome(inc.id, inc.title)}
                                          className="p-1 hover:bg-rose-500/10 text-zinc-600 hover:text-rose-400 rounded-lg transition-colors cursor-pointer"
                                          title="Удалить поступление"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Expenses & Splits List */}
                            <div className="space-y-2">
                              <h5 className="text-[11px] font-mono font-bold text-zinc-400 uppercase tracking-wider flex items-center gap-1.5">
                                <span>Сметные затраты и сплиты ({projExpenseItems.length})</span>
                              </h5>
                              {projExpenseItems.length === 0 ? (
                                <p className="text-xs text-zinc-600 italic py-1">
                                  По этому объекту пока нет сметных расходов или сплитов.
                                </p>
                              ) : (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                  {projExpenseItems.map((item, idx) => {
                                    const exp = item.expense;
                                    return (
                                      <div
                                        key={`${exp.id}-${idx}`}
                                        className="p-3 bg-[#0e0e10] border border-zinc-850 rounded-xl flex items-center justify-between gap-3 group hover:border-zinc-700 transition-all"
                                      >
                                        <div className="min-w-0 flex-1 space-y-1">
                                          <div className="flex items-center gap-2 flex-wrap">
                                            <span className="text-xs font-bold text-zinc-200 truncate">{exp.title}</span>
                                            {item.isSplit && (
                                              <span className="px-1.5 py-0.2 bg-purple-500/10 text-purple-300 border border-purple-500/30 rounded text-[9px] font-mono font-bold">
                                                Сплит {item.splitPct}%
                                              </span>
                                            )}
                                            {exp.receipt_url && (
                                              <button
                                                type="button"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  downloadDocumentReliably(exp.receipt_url!, `Чек_${exp.title || 'расход'}`, config);
                                                }}
                                                className="px-1.5 py-0.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded text-[9px] font-mono font-bold hover:bg-emerald-500/20 cursor-pointer"
                                                title="Просмотреть или скачать чек"
                                              >
                                                Чек 📄
                                              </button>
                                            )}
                                          </div>
                                          <div className="flex items-center gap-2 text-[10px] font-mono text-zinc-500">
                                            <span>{exp.date}</span>
                                            <span>•</span>
                                            <span>{exp.category}</span>
                                            {item.isSplit && (
                                              <span>• общий расход {Number(exp.amount).toLocaleString('ru-RU')} BYN</span>
                                            )}
                                          </div>
                                        </div>
                                        <div className="text-right shrink-0">
                                          <span className="text-xs font-mono font-bold text-zinc-200 block">
                                            {item.allocatedAmount.toLocaleString('ru-RU')} BYN
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Sub-section 5: Project Members */}
                      <ProjectMembersSection
                        projectId={project.id}
                        employees={employees}
                        isCurrentUserAdmin={isCurrentUserAdmin}
                        canManageMembers={isCurrentUserAdmin || isOwner}
                        supabaseConfig={config}
                        onMemberChanged={onRefreshProjects}
                      />
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </AnimatePresence>
        )}
      </div>

      {/* --- MODAL 1: CREATE / EDIT PROJECT --- */}
      <AnimatePresence>
        {isProjectModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-lg w-full shadow-2xl max-h-[90vh] flex flex-col overflow-hidden my-auto"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4 shrink-0 bg-[#0f0f11]">
                <h3 className="text-base font-bold text-white">
                  {editingProject ? 'Редактирование Проекта' : 'Создание Нового Проекта'}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsProjectModalOpen(false)}
                  className="p-1 text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1 custom-scrollbar">
                {/* Name Input */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                    Название Проекта / Объекта *
                  </label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="Например: Строительство ЖК 'Северный'"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* Custom Styled Dropdowns Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Category Dropdown (styled identical to Org selector) */}
                  <div className="relative">
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                      Категория Проекта
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowCategoryDropdown(!showCategoryDropdown);
                        setShowOrgDropdown(false);
                        setShowStatusDropdown(false);
                      }}
                      className="px-3 py-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-200 rounded-xl border border-zinc-800 hover:border-zinc-700 text-xs font-semibold flex items-center justify-between w-full transition-all cursor-pointer"
                    >
                      <span className="truncate">
                        {isAddingNewCategory ? `+ ${newCategoryName || 'Своя категория'}` : getCategoryLabel(formCategory)}
                      </span>
                      <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${showCategoryDropdown ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence>
                      {showCategoryDropdown && (
                        <motion.div
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 5 }}
                          className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-2xl shadow-2xl p-2 z-50 space-y-1 max-h-56 overflow-y-auto scrollbar-none"
                        >
                          {allCategoryKeys.map(catKey => {
                            const label = getCategoryLabel(catKey);
                            const isSelected = !isAddingNewCategory && formCategory === catKey;

                            return (
                              <button
                                key={catKey}
                                type="button"
                                onClick={() => {
                                  setFormCategory(catKey);
                                  setIsAddingNewCategory(false);
                                  setShowCategoryDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition-all ${
                                  isSelected ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                                }`}
                              >
                                <span>{label}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                              </button>
                            );
                          })}

                          <div className="border-t border-zinc-850 pt-1 mt-1">
                            <button
                              type="button"
                              onClick={() => {
                                setIsAddingNewCategory(true);
                                setShowCategoryDropdown(false);
                              }}
                              className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-blue-400 hover:bg-blue-500/10 flex items-center gap-1.5 transition-all"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>+ Создать свою категорию</span>
                            </button>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>

                  {/* Organization Dropdown (styled identical to Org selector) */}
                  <div className="relative">
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                      Организация
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowOrgDropdown(!showOrgDropdown);
                        setShowCategoryDropdown(false);
                        setShowStatusDropdown(false);
                      }}
                      className="px-3 py-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-200 rounded-xl border border-zinc-800 hover:border-zinc-700 text-xs font-semibold flex items-center justify-between w-full transition-all cursor-pointer"
                    >
                      <span className="truncate">{currentOrgName}</span>
                      <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${showOrgDropdown ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence>
                      {showOrgDropdown && (
                        <motion.div
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 5 }}
                          className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-2xl shadow-2xl p-2 z-50 space-y-1 max-h-56 overflow-y-auto scrollbar-none"
                        >
                          {organizations.map(org => {
                            const isSelected = formOrgId === org.id;
                            return (
                              <button
                                key={org.id}
                                type="button"
                                onClick={() => {
                                  setFormOrgId(org.id);
                                  setShowOrgDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex flex-col transition-all ${
                                  isSelected ? 'bg-zinc-900 text-emerald-400' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                                }`}
                              >
                                <div className="flex justify-between items-center w-full">
                                  <span>{org.name}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                                </div>
                                <span className="text-[9px] text-zinc-600 font-mono leading-none mt-0.5">Инвайт: {org.invite_code}</span>
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Inline New Category Creator */}
                {isAddingNewCategory && (
                  <div className="p-3 bg-blue-500/5 border border-blue-500/20 rounded-xl space-y-2">
                    <span className="text-[10px] font-mono font-bold text-blue-400 uppercase">Новая Категория</span>
                    <input
                      type="text"
                      value={newCategoryName}
                      onChange={(e) => setNewCategoryName(e.target.value)}
                      placeholder="Например: Логистика, Дизайн, Закупки..."
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500 font-mono"
                    />
                  </div>
                )}

                {/* Budget & Status Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Плановый бюджет (BYN)</label>
                    <input
                      type="number"
                      value={formBudget}
                      onChange={(e) => setFormBudget(e.target.value)}
                      placeholder="4500000"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 font-mono focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  {/* Status Dropdown (styled identical to Org selector) */}
                  <div className="relative">
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Статус Объекта</label>
                    <button
                      type="button"
                      onClick={() => {
                        setShowStatusDropdown(!showStatusDropdown);
                        setShowCategoryDropdown(false);
                        setShowOrgDropdown(false);
                      }}
                      className="px-3 py-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-200 rounded-xl border border-zinc-800 hover:border-zinc-700 text-xs font-semibold flex items-center justify-between w-full transition-all cursor-pointer"
                    >
                      <span>{STATUS_MAP[formStatus]?.label || 'В работе'}</span>
                      <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${showStatusDropdown ? 'rotate-180' : ''}`} />
                    </button>

                    <AnimatePresence>
                      {showStatusDropdown && (
                        <motion.div
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 5 }}
                          className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-2xl shadow-2xl p-2 z-50 space-y-1"
                        >
                          {Object.entries(STATUS_MAP).map(([key, info]) => {
                            const isSelected = formStatus === key;
                            return (
                              <button
                                key={key}
                                type="button"
                                onClick={() => {
                                  setFormStatus(key as any);
                                  setShowStatusDropdown(false);
                                }}
                                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition-all ${
                                  isSelected ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                                }`}
                              >
                                <span>{info.label}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                              </button>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </div>

                {/* Color Picker Section */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1.5">
                    Цвет проекта / Цветовая плашка
                  </label>
                  <div className="flex items-center gap-2 flex-wrap bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                    {COLOR_OPTIONS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setFormColor(c.hex)}
                        className={`w-7 h-7 rounded-xl border flex items-center justify-center transition-all cursor-pointer ${
                          formColor === c.hex ? 'scale-110 border-white shadow-lg ring-2 ring-white/30' : 'border-transparent opacity-80 hover:opacity-100 hover:scale-105'
                        }`}
                        style={{ backgroundColor: c.hex }}
                        title={c.label}
                      >
                        {formColor === c.hex && <Check className="w-4 h-4 text-white drop-shadow-md font-bold" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                    Описание и особенности
                  </label>
                  <textarea
                    rows={3}
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Подробное описание работ, сметных спецификаций..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl p-3 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>

                {/* Access Control: Select Organization Users */}
                <div className="space-y-2 pt-2 border-t border-zinc-800/80">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-blue-400" />
                      <span>Участники с доступом к проекту</span>
                    </label>
                    {employees.filter(e => e.id !== currentEmployeeId).length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const otherIds = employees.filter(e => e.id !== currentEmployeeId).map(e => e.id);
                          const allOtherSelected = otherIds.length > 0 && otherIds.every(id => formMemberIds.includes(id));
                          if (allOtherSelected) {
                            setFormMemberIds(prev => prev.filter(id => !otherIds.includes(id)));
                          } else {
                            setFormMemberIds(prev => Array.from(new Set([...prev, ...otherIds])));
                          }
                        }}
                        className="text-[10px] text-blue-400 hover:text-blue-300 font-mono underline cursor-pointer"
                      >
                        {employees.filter(e => e.id !== currentEmployeeId).every(e => formMemberIds.includes(e.id)) && employees.filter(e => e.id !== currentEmployeeId).length > 0
                          ? 'Снять выбор со всех'
                          : 'Выбрать всех'}
                      </button>
                    )}
                  </div>
                  
                  <p className="text-[10px] text-zinc-400 leading-relaxed font-mono">
                    Участники, отмеченные здесь, получат доступ к проекту. Вы, как создатель, будете добавлены автоматически. Администраторы и владельцы организации всегда видят все проекты.
                  </p>

                  {/* Creator Dedicated Line (Always included automatically) */}
                  {(() => {
                    const creator = employees.find(e => e.id === currentEmployeeId);
                    return creator ? (
                      <div className="p-2.5 rounded-xl border border-blue-500/30 bg-blue-500/10 flex items-center justify-between">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-6 h-6 rounded-full bg-blue-600/40 border border-blue-500/40 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-white">
                            {creator.avatar_url ? (
                              <img src={creator.avatar_url} alt={creator.full_name} className="w-full h-full object-cover" />
                            ) : (
                              creator.full_name?.charAt(0) || 'U'
                            )}
                          </div>
                          <div className="min-w-0 truncate">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold block truncate text-zinc-100 text-xs">{creator.full_name}</span>
                              <span className="px-1.5 py-0.5 bg-blue-500/20 text-blue-300 text-[9px] font-bold rounded">
                                Вы (создатель, добавляется автоматически)
                              </span>
                            </div>
                            <span className="text-[9px] text-blue-300/70 font-mono block truncate">
                              Полный доступ к проекту и учету затрат
                            </span>
                          </div>
                        </div>
                        <div className="w-4 h-4 rounded bg-blue-500 flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3 text-white font-bold" />
                        </div>
                      </div>
                    ) : null;
                  })()}

                  <div className="bg-zinc-950 border border-zinc-800 rounded-xl p-2 max-h-40 overflow-y-auto space-y-1 scrollbar-none">
                    {employees.filter(e => e.id !== currentEmployeeId).length === 0 ? (
                      <p className="text-xs text-zinc-600 italic py-2 text-center">
                        Других сотрудников в организации пока нет.
                      </p>
                    ) : (
                      employees
                        .filter(e => e.id !== currentEmployeeId)
                        .map(emp => {
                          const isSelected = formMemberIds.includes(emp.id);
                          return (
                            <button
                              key={emp.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setFormMemberIds(prev => prev.filter(id => id !== emp.id));
                                } else {
                                  setFormMemberIds(prev => [...prev, emp.id]);
                                }
                              }}
                              className={`w-full text-left p-2 rounded-lg text-xs flex items-center justify-between transition-all border cursor-pointer ${
                                isSelected
                                  ? 'bg-blue-500/10 border-blue-500/40 text-white font-medium'
                                  : 'bg-zinc-900/50 border-zinc-850/80 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <div className="w-6 h-6 rounded-full bg-zinc-800 border border-zinc-700 overflow-hidden shrink-0 flex items-center justify-center text-[10px] font-bold text-white">
                                  {emp.avatar_url ? (
                                    <img src={emp.avatar_url} alt={emp.full_name} className="w-full h-full object-cover" />
                                  ) : (
                                    emp.full_name?.charAt(0) || 'U'
                                  )}
                                </div>
                                <div className="min-w-0 truncate">
                                  <span className="font-semibold block truncate text-zinc-200 text-xs">{emp.full_name}</span>
                                  <span className="text-[9px] text-zinc-500 font-mono block truncate">
                                    {getRoleLabel(emp.role)} {emp.tg_username ? `@${emp.tg_username}` : ''}
                                  </span>
                                </div>
                              </div>
                              <div className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                                isSelected ? 'bg-blue-500 border-blue-400 text-white' : 'border-zinc-700 bg-zinc-950'
                              }`}>
                                {isSelected && <Check className="w-3 h-3 text-white font-bold" />}
                              </div>
                            </button>
                          );
                        })
                    )}
                  </div>
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 border-t border-zinc-800 flex justify-end gap-2.5 shrink-0 bg-[#0f0f11]/95 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setIsProjectModalOpen(false)}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleSaveProject}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer"
                >
                  Сохранить
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 2: ADD / UPLOAD DOCUMENT --- */}
      <AnimatePresence>
        {activeDocProjectId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-md w-full shadow-2xl max-h-[90vh] flex flex-col overflow-hidden my-auto"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4 shrink-0 bg-[#0f0f11]">
                <h3 className="text-sm font-bold text-white">Добавить / Загрузить Документ</h3>
                <button onClick={() => setActiveDocProjectId(null)} className="text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1 custom-scrollbar">
                {/* Mode Toggle Tabs */}
                <div className="grid grid-cols-3 gap-1.5 p-1 bg-zinc-950 border border-zinc-850 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setDocUploadMode('file')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                      docUploadMode === 'file' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Файл с ПК</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocUploadMode('archive')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                      docUploadMode === 'archive' ? 'bg-blue-500/20 text-blue-400 border border-blue-500/30' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Из архива ({archiveFiles.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDocUploadMode('url')}
                    className={`py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                      docUploadMode === 'url' ? 'bg-purple-500/20 text-purple-400 border border-purple-500/30' : 'text-zinc-500 hover:text-zinc-300'
                    }`}
                  >
                    <LinkIcon className="w-3.5 h-3.5" />
                    <span>Google Doc</span>
                  </button>
                </div>

                {docUploadMode === 'archive' ? (
                  /* ARCHIVE MODE: Browser for existing org files and task attachments */
                  <div className="space-y-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={archiveSearchQuery}
                        onChange={(e) => setArchiveSearchQuery(e.target.value)}
                        placeholder="Поиск по документам архива (текст / AI вектор)..."
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-9 pr-8 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500 text-xs"
                      />
                      {archiveSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setArchiveSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 p-0.5 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {isSearchingArchive && (
                      <div className="flex items-center gap-1.5 px-1 text-[11px] text-blue-400 font-mono">
                        <Loader2 className="w-3 h-3 animate-spin text-blue-400 shrink-0" />
                        <span>Поиск в архиве Supabase (векторный + текст)...</span>
                      </div>
                    )}

                    <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1 custom-scrollbar">
                      {(() => {
                        const filteredArchive = archiveFiles.filter(item => {
                          if (!archiveSearchQuery) return true;
                          const q = archiveSearchQuery.toLowerCase();
                          return (
                            item.name.toLowerCase().includes(q) || 
                            item.source.toLowerCase().includes(q) ||
                            (item.category && item.category.toLowerCase().includes(q))
                          );
                        });

                        if (filteredArchive.length === 0) {
                          return (
                            <div className="text-center py-8 text-zinc-500 space-y-2">
                              <FolderOpen className="w-8 h-8 mx-auto text-zinc-600" />
                              <p className="text-xs">
                                {archiveSearchQuery ? 'Документы не найдены по вашему запросу' : 'В архиве организации пока нет документов'}
                              </p>
                              <button
                                type="button"
                                onClick={() => setDocUploadMode('file')}
                                className="text-blue-400 hover:underline text-[11px] font-mono cursor-pointer"
                              >
                                Загрузить файл с устройства →
                              </button>
                            </div>
                          );
                        }

                        return filteredArchive.map(item => {
                          const docTypeInfo = DOC_TYPE_MAP[item.file_type || 'other'] || DOC_TYPE_MAP.other;
                          const isAttached = isDocAlreadyAttached(item);

                          return (
                            <div
                              key={item.id}
                              className={`p-3 bg-zinc-950 border rounded-xl flex items-center justify-between gap-3 transition-all group ${
                                isAttached ? 'border-zinc-850/60 opacity-80' : 'border-zinc-850 hover:border-zinc-700'
                              }`}
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold border shrink-0 ${docTypeInfo.color}`}>
                                    {docTypeInfo.icon}
                                  </span>
                                  {isAttached && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30 flex items-center gap-1 shrink-0">
                                      <Check className="w-2.5 h-2.5 text-amber-400" />
                                      <span>Уже прикреплен</span>
                                    </span>
                                  )}
                                  {typeof item.similarity === 'number' && item.similarity > 0 && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30 flex items-center gap-1 shrink-0">
                                      <Sparkles className="w-2.5 h-2.5 text-purple-400" />
                                      <span>AI: {Math.round(item.similarity * 100)}%</span>
                                    </span>
                                  )}
                                  {item.category && (
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-zinc-900 text-zinc-400 border border-zinc-800 shrink-0">
                                      {item.category}
                                    </span>
                                  )}
                                  <span className="text-xs font-bold text-zinc-100 truncate block">{item.name}</span>
                                </div>
                                <div className="flex items-center gap-2 text-[10px] text-zinc-500 font-mono">
                                  <span className="truncate">{item.source}</span>
                                  {item.file_size && (
                                    <>
                                      <span>•</span>
                                      <span className="shrink-0">{(item.file_size / 1024 / 1024).toFixed(2)} MB</span>
                                    </>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {(item.url || item.file_data) && (
                                  <button
                                    type="button"
                                    onClick={() => setViewerDoc({
                                      url: item.url || item.file_data || '#',
                                      fileType: item.file_type || 'other',
                                      title: item.name
                                    })}
                                    className="p-1.5 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 hover:text-white rounded-lg transition-all cursor-pointer border border-zinc-800"
                                    title="Предпросмотр документа"
                                  >
                                    <Eye className="w-3.5 h-3.5 text-blue-400" />
                                  </button>
                                )}
                                {isAttached ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 text-zinc-500 rounded-lg text-xs font-mono font-bold shrink-0 cursor-not-allowed flex items-center gap-1 opacity-70"
                                    title="Документ уже прикреплен к этому проекту"
                                  >
                                    <Check className="w-3 h-3 text-amber-400" />
                                    <span>Прикреплен</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleAttachFromArchive(item)}
                                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer shadow-md flex items-center gap-1"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>Прикрепить</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </div>
                ) : (
                  /* FILE / URL UPLOAD FORM */
                  <div className="space-y-3 text-xs">
                    <div>
                      <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Название документа *</label>
                      <input
                        type="text"
                        value={docTitle}
                        onChange={(e) => setDocTitle(e.target.value)}
                        placeholder="Например: Локальная смета КС-2"
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    {/* Doc Type Custom Dropdown */}
                    <div className="relative">
                      <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Тип документа</label>
                      <button
                        type="button"
                        onClick={() => setShowDocTypeDropdown(!showDocTypeDropdown)}
                        className="px-3 py-2 bg-zinc-950 hover:bg-zinc-900 text-zinc-200 rounded-xl border border-zinc-800 hover:border-zinc-700 text-xs font-semibold flex items-center justify-between w-full transition-all cursor-pointer"
                      >
                        <span>{DOC_TYPE_MAP[docType]?.label || 'Файл / Документ'}</span>
                        <ChevronDown className={`w-3.5 h-3.5 text-zinc-500 transition-transform ${showDocTypeDropdown ? 'rotate-180' : ''}`} />
                      </button>

                      <AnimatePresence>
                        {showDocTypeDropdown && (
                          <motion.div
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: 5 }}
                            className="absolute left-0 right-0 mt-1.5 bg-[#0d0d0d] border border-zinc-850 rounded-2xl shadow-2xl p-2 z-50 space-y-1"
                          >
                            {Object.entries(DOC_TYPE_MAP).map(([key, info]) => {
                              const isSelected = docType === key;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  onClick={() => {
                                    setDocType(key);
                                    setShowDocTypeDropdown(false);
                                  }}
                                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between transition-all ${
                                    isSelected ? 'bg-zinc-900 text-emerald-400 font-bold' : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                                  }`}
                                >
                                  <span>{info.icon} {info.label}</span>
                                  {isSelected && <Check className="w-3.5 h-3.5 text-emerald-400" />}
                                </button>
                              );
                            })}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>

                    {docUploadMode === 'file' ? (
                      <div>
                        <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Выберите файл с устройства</label>
                        <input
                          ref={fileInputRef}
                          type="file"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <div
                          onClick={() => fileInputRef.current?.click()}
                          className="border-2 border-dashed border-zinc-800 hover:border-emerald-500/50 bg-zinc-950/60 p-4 rounded-xl text-center cursor-pointer transition-all space-y-1.5"
                        >
                          <UploadCloud className="w-6 h-6 text-emerald-400 mx-auto animate-bounce" />
                          {uploadedFileName ? (
                            <div className="text-xs text-emerald-300 font-mono font-bold truncate max-w-[280px] mx-auto">
                              ✓ Выбран: {uploadedFileName} ({(Number(uploadedFileSize) / 1024 / 1024).toFixed(2)} MB)
                            </div>
                          ) : (
                            <>
                              <p className="text-xs font-semibold text-zinc-300">Нажмите для выбора файла</p>
                              <p className="text-[10px] text-zinc-500 font-mono">PDF, Excel, Word, ZIP, Картинки</p>
                            </>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div>
                        <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Ссылка URL (Google Doc / Drive)</label>
                        <input
                          type="url"
                          value={docUrl}
                          onChange={(e) => setDocUrl(e.target.value)}
                          placeholder="https://docs.google.com/spreadsheets/d/..."
                          className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    )}

                    <div>
                      <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Заметки / Пояснение</label>
                      <input
                        type="text"
                        value={docNotes}
                        onChange={(e) => setDocNotes(e.target.value)}
                        placeholder="Утвержденный сметный расчет от 15 мая..."
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 border-t border-zinc-800 flex justify-end gap-2.5 shrink-0 bg-[#0f0f11]/95 backdrop-blur-sm">
                <button onClick={() => setActiveDocProjectId(null)} className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer">
                  {docUploadMode === 'archive' ? 'Закрыть' : 'Отмена'}
                </button>
                {docUploadMode !== 'archive' && (
                  <button 
                    onClick={handleAddDocument} 
                    disabled={isFileUploading}
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-xl shadow-lg disabled:opacity-50 transition-all cursor-pointer"
                  >
                    {isFileUploading ? 'Загрузка...' : 'Сохранить документ'}
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 3: ADD CONTACT --- */}
      <AnimatePresence>
        {activeContactProjectId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-md w-full shadow-2xl max-h-[90vh] flex flex-col overflow-hidden my-auto"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4 shrink-0 bg-[#0f0f11]">
                <h3 className="text-sm font-bold text-white">Добавить Ответственное Лицо</h3>
                <button onClick={() => setActiveContactProjectId(null)} className="text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-3 text-xs flex-1 custom-scrollbar">
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">ФИО / Имя контакта *</label>
                  <input
                    type="text"
                    value={cntName}
                    onChange={(e) => setCntName(e.target.value)}
                    placeholder="Например: Игорь Владимирович"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Роль / Должность</label>
                  <input
                    type="text"
                    value={cntRole}
                    onChange={(e) => setCntRole(e.target.value)}
                    placeholder="Генподрядчик / Заказчик / Технадзор"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Телефон</label>
                    <input
                      type="text"
                      value={cntPhone}
                      onChange={(e) => setCntPhone(e.target.value)}
                      placeholder="+7 (999) 000-00-00"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Telegram (без @)</label>
                    <input
                      type="text"
                      value={cntTelegram}
                      onChange={(e) => setCntTelegram(e.target.value)}
                      placeholder="username"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">Заметки</label>
                  <input
                    type="text"
                    value={cntNotes}
                    onChange={(e) => setCntNotes(e.target.value)}
                    placeholder="Звонить по вопросам согласования графиков..."
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 border-t border-zinc-800 flex justify-end gap-2.5 shrink-0 bg-[#0f0f11]/95 backdrop-blur-sm">
                <button onClick={() => setActiveContactProjectId(null)} className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer">
                  Отмена
                </button>
                <button onClick={handleAddContact} className="px-5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer">
                  Сохранить контакт
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL: ADD / RECORD PROJECT INCOME --- */}
      <AnimatePresence>
        {activeIncomeProjectId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-lg w-full shadow-2xl max-h-[92vh] flex flex-col overflow-hidden my-auto"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4 shrink-0 bg-[#0f0f11]">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400">
                    <DollarSign className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">Добавить приход / аванс</h3>
                    <p className="text-xs text-zinc-400 truncate max-w-xs sm:max-w-sm">
                      {projects.find(p => p.id === activeIncomeProjectId)?.name || 'Объект'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveIncomeProjectId(null)}
                  className="p-1 text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-6 overflow-y-auto space-y-4 text-xs flex-1 custom-scrollbar">
                {incomeError && (
                  <div className="p-3 bg-rose-500/10 border border-rose-500/20 rounded-xl text-rose-400 text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{incomeError}</span>
                  </div>
                )}

                {/* Amount */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                    Сумма поступления (BYN / руб.) *
                  </label>
                  <div className="relative">
                    <input
                      type="number"
                      value={incomeAmount}
                      onChange={(e) => setIncomeAmount(e.target.value)}
                      placeholder="0"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2.5 text-white font-mono text-base font-bold placeholder:text-zinc-700 focus:outline-none focus:border-emerald-500"
                    />
                    <span className="absolute right-3.5 top-3 text-xs font-mono font-bold text-zinc-500">BYN</span>
                  </div>
                  {/* Quick amount chips */}
                  <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1">
                    {[500, 1000, 2500, 5000, 10000].map(chip => (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setIncomeAmount(String(chip))}
                        className="px-2 py-0.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-emerald-400 text-[10px] font-mono rounded-lg transition-colors cursor-pointer shrink-0"
                      >
                        +{chip.toLocaleString('ru-RU')}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Type Selection */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1.5">
                    Тип поступления
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'аванс', label: 'Аванс', icon: '💰' },
                      { id: 'оплата', label: 'Оплата этапа', icon: '📋' },
                      { id: 'инвестиции', label: 'Инвестиции', icon: '📈' },
                    ].map(typeItem => (
                      <button
                        key={typeItem.id}
                        type="button"
                        onClick={() => setIncomeType(typeItem.id)}
                        className={`p-2 rounded-xl border text-xs font-mono font-bold flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${
                          incomeType === typeItem.id
                            ? 'bg-emerald-500/10 border-emerald-500/50 text-emerald-400 shadow-sm'
                            : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-base">{typeItem.icon}</span>
                        <span>{typeItem.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Date */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                    Дата поступления
                  </label>
                  <input
                    type="date"
                    value={incomeDate}
                    onChange={(e) => setIncomeDate(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white font-mono placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Description */}
                <div>
                  <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                    Назначение платежа / Описание
                  </label>
                  <input
                    type="text"
                    value={incomeDescription}
                    onChange={(e) => setIncomeDescription(e.target.value)}
                    placeholder="Например: Аванс 30% на материалы и монтаж"
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>

                {/* Optional Contractor */}
                {contractors && contractors.length > 0 && (
                  <div>
                    <label className="text-[10px] font-mono text-zinc-400 font-bold uppercase block mb-1">
                      Плательщик / Контрагент (опционально)
                    </label>
                    <select
                      value={incomeContractorId}
                      onChange={(e) => setIncomeContractorId(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-white placeholder:text-zinc-600 focus:outline-none focus:border-emerald-500"
                    >
                      <option value="">Не указан (Прямой заказчик)</option>
                      {contractors.map(c => (
                        <option key={c.id} value={c.id}>
                          {c.name} {c.inn ? `(ИНН ${c.inn})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* Sticky Footer */}
              <div className="px-6 py-4 border-t border-zinc-800 flex justify-end gap-2.5 shrink-0 bg-[#0f0f11]/95 backdrop-blur-sm">
                <button
                  type="button"
                  onClick={() => setActiveIncomeProjectId(null)}
                  disabled={isSavingIncome}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleSaveProjectIncome}
                  disabled={isSavingIncome}
                  className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center gap-1.5"
                >
                  {isSavingIncome ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Сохранение...</span>
                    </>
                  ) : (
                    <span>Сохранить приход</span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* --- MODAL 4: DOCUMENT PREVIEW MODAL --- */}
      {viewerDoc && (
        <DocumentViewerModal
          isOpen={Boolean(viewerDoc)}
          onClose={() => setViewerDoc(null)}
          url={viewerDoc.url}
          fileType={viewerDoc.fileType}
          title={viewerDoc.title}
        />
      )}

      {/* --- CONFIRMATION MODAL: DETACH DOCUMENT FROM PROJECT --- */}
      <AnimatePresence>
        {docToDetach && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-[#0f0f11] border border-zinc-800 rounded-2xl max-w-md w-full shadow-2xl p-6 space-y-4"
            >
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-400 shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-base font-bold text-white">Отвязать документ от проекта?</h3>
                  <p className="text-xs text-zinc-400 mt-1.5 leading-relaxed">
                    Документ <span className="text-zinc-200 font-semibold font-mono">«{docToDetach.doc.title}»</span> будет отвязан от данного проекта, но файл сохранится в архиве организации.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-zinc-850">
                <button
                  type="button"
                  disabled={isDetachingDoc}
                  onClick={() => setDocToDetach(null)}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-850 text-zinc-300 rounded-xl text-xs font-bold transition-all cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  disabled={isDetachingDoc}
                  onClick={handleConfirmDetachDocument}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shadow-lg shadow-rose-900/30"
                >
                  {isDetachingDoc ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Отвязка...</span>
                    </>
                  ) : (
                    <span>Отвязать</span>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
