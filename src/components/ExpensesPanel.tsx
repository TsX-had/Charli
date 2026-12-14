import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { 
  Receipt, Plus, DollarSign, Tag, CheckCircle2, AlertTriangle, Clock, 
  Search, Filter, ExternalLink, Image as ImageIcon, Trash2, Edit3, X, 
  UploadCloud, Link2, UserCheck, Building2, Wallet, ArrowUpRight, Check, FileText, Camera, Sparkles, Loader2, Repeat,
  Split, ArrowDownLeft, Users, ChevronRight, CheckCheck, RefreshCw
} from 'lucide-react';
import { 
  Expense, ExpenseCategory, ExpensePaymentType, ExpenseStatus, Task, Employee, Organization, SupabaseConfig, Project,
  ExpenseSplit, ProjectIncome, Contractor, ContractorType 
} from '../types';
import { 
  addExpense, updateExpense, deleteExpense,
  addExpenseSplits, replaceExpenseSplits, deleteExpenseSplitsByExpense,
  addContractor, fetchContractors, showAppNotification, getSupabaseClient
} from '../lib/db';
import CustomDropdown, { DropdownOption } from './CustomDropdown';
import ContractorsSection from './ContractorsSection';
import ProjectIncomesSection from './ProjectIncomesSection';

interface ExpensesPanelProps {
  expenses: Expense[];
  tasks: Task[];
  employees: Employee[];
  organizations: Organization[];
  projects?: Project[];
  currentEmployeeId: string;
  config: SupabaseConfig | null;
  selectedOrgId: string;
  onRefreshExpenses: () => void | Promise<any>;
  expenseSplits?: ExpenseSplit[];
  projectIncomes?: ProjectIncome[];
  contractors?: Contractor[];
  onRefreshSplits?: () => void | Promise<any>;
  onRefreshIncomes?: () => void | Promise<any>;
  onRefreshContractors?: () => void | Promise<any>;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

const CATEGORY_LABELS: Record<ExpenseCategory, { label: string; icon: string; bg: string; text: string }> = {
  materials: { label: 'Материалы', icon: '🛠️', bg: 'bg-amber-500/10 border-amber-500/20', text: 'text-amber-400' },
  transport: { label: 'Транспорт и ГСМ', icon: '🚚', bg: 'bg-blue-500/10 border-blue-500/20', text: 'text-blue-400' },
  food: { label: 'Питание', icon: '🍔', bg: 'bg-emerald-500/10 border-emerald-500/20', text: 'text-emerald-400' },
  equipment: { label: 'Оборудование и аренда', icon: '🔌', bg: 'bg-purple-500/10 border-purple-500/20', text: 'text-purple-400' },
  communication: { label: 'Связь и софт', icon: '💻', bg: 'bg-cyan-500/10 border-cyan-500/20', text: 'text-cyan-400' },
  rent: { label: 'Аренда помещений', icon: '🏢', bg: 'bg-indigo-500/10 border-indigo-500/20', text: 'text-indigo-400' },
  other: { label: 'Прочие расходы', icon: '📦', bg: 'bg-zinc-800/60 border-zinc-700/60', text: 'text-zinc-300' },
};

const SAMPLE_RECEIPTS = [
  { name: 'Чек_Строительные_материалы.jpg', url: 'https://images.unsplash.com/photo-1554415707-6e8cfc93fe23?auto=format&fit=crop&w=800&q=80' },
  { name: 'Чек_Заправка_Роснефть.jpg', url: 'https://images.unsplash.com/photo-1559526324-4b87b5e36e44?auto=format&fit=crop&w=800&q=80' },
  { name: 'Акт_аренды_инструмента.pdf', url: 'https://images.unsplash.com/photo-1581092160607-ee22621dd758?auto=format&fit=crop&w=800&q=80' },
];

export default function ExpensesPanel({
  expenses,
  tasks,
  employees,
  organizations,
  projects = [],
  currentEmployeeId,
  config,
  selectedOrgId,
  onRefreshExpenses,
  expenseSplits = [],
  projectIncomes = [],
  contractors = [],
  onRefreshSplits,
  onRefreshIncomes,
  onRefreshContractors,
  onToast,
}: ExpensesPanelProps) {
  // Top finance tabs: 'expenses' | 'incomes' | 'contractors'
  const [activeFinanceTab, setActiveFinanceTab] = useState<'expenses' | 'incomes' | 'contractors'>('expenses');
  const [filterStatus, setFilterStatus] = useState<'all' | 'unallocated' | 'allocated' | 'reimbursement' | 'company'>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedProjectFilter, setSelectedProjectFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [allocateModalExpense, setAllocateModalExpense] = useState<Expense | null>(null);
  const [previewReceiptUrl, setPreviewReceiptUrl] = useState<string | null>(null);

  // AI Analysis state
  const [isAiAnalysisOpen, setIsAiAnalysisOpen] = useState(false);
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiAnalysisResult, setAiAnalysisResult] = useState<string | null>(null);

  const handleRunAiAnalysis = async () => {
    setIsAiLoading(true);
    setIsAiAnalysisOpen(true);
    setAiAnalysisResult(null);
    try {
      const res = await fetch('/api/expenses/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expenses: scopedExpenses,
          projects,
          organizations
        })
      });
      const data = await res.json();
      if (data.text) {
        setAiAnalysisResult(data.text);
      } else {
        setAiAnalysisResult("Не удалось получить отчёт анализа от ИИ.");
      }
    } catch (err: any) {
      console.error("AI analysis error:", err);
      setAiAnalysisResult("Произошла ошибка при обращении к ИИ-сервису анализа расходов.");
    } finally {
      setIsAiLoading(false);
    }
  };

  // Allocate modal form fields
  const [selectedTaskIdForAllocation, setSelectedTaskIdForAllocation] = useState<string>('');
  const [selectedProjectIdForAllocation, setSelectedProjectIdForAllocation] = useState<string>('');
  const [customProjectName, setCustomProjectName] = useState<string>('');

  // Expense form fields
  const [formTitle, setFormTitle] = useState('');
  const [formAmount, setFormAmount] = useState('');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('materials');
  const [formPaymentType, setFormPaymentType] = useState<ExpensePaymentType>('personal');
  const [formCreatedBy, setFormCreatedBy] = useState(currentEmployeeId || employees[0]?.id || '');
  const [formOrgId, setFormOrgId] = useState(selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || '');
  const [formProjectId, setFormProjectId] = useState<string>('');
  const [formDate, setFormDate] = useState(new Date().toISOString().split('T')[0]);
  const [formNotes, setFormNotes] = useState('');
  const [formReceiptUrl, setFormReceiptUrl] = useState('');
  const [formReceiptName, setFormReceiptName] = useState('');
  const [formLinkedTaskId, setFormLinkedTaskId] = useState('');
  const [formIsRecurring, setFormIsRecurring] = useState(false);
  const [formContractorId, setFormContractorId] = useState<string>('');

  // Split into multiple projects form state
  const [formIsSplit, setFormIsSplit] = useState(false);
  const [formSplits, setFormSplits] = useState<Array<{ projectId: string; amount: string; percentage: string; notes: string }>>([]);

  // Quick Add Contractor State
  const [isQuickContractorModalOpen, setIsQuickContractorModalOpen] = useState(false);
  const [quickContractorName, setQuickContractorName] = useState('');
  const [quickContractorType, setQuickContractorType] = useState<ContractorType>('subcontractor');
  const [quickContractorPhone, setQuickContractorPhone] = useState('');
  const [quickContractorInn, setQuickContractorInn] = useState('');
  const [quickContractorNotes, setQuickContractorNotes] = useState('');
  const [isQuickContractorSubmitting, setIsQuickContractorSubmitting] = useState(false);

  // Contractors state loaded directly from database and props
  const [internalContractors, setInternalContractors] = useState<Contractor[]>(contractors || []);

  const loadContractors = async () => {
    try {
      const data = await fetchContractors(config);
      if (data && Array.isArray(data) && data.length > 0) {
        setInternalContractors(data);
      }
    } catch (err) {
      console.warn('Could not fetch contractors directly in ExpensesPanel:', err);
    }
  };

  useEffect(() => {
    if (contractors && contractors.length > 0) {
      setInternalContractors(contractors);
    }
    loadContractors();
  }, [contractors, config]);

  const activeContractors = internalContractors.length > 0 ? internalContractors : contractors;

  const currentUser = employees.find(e => e.id === currentEmployeeId);
  const isCurrentUserAdmin = currentUser?.role === 'owner' || currentUser?.role === 'admin';

  // State to track projects where the current user has can_view_expenses === true
  const [canViewExpensesProjectIds, setCanViewExpensesProjectIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    let isMounted = true;
    const loadMemberPermissions = async () => {
      if (!config || !currentEmployeeId) {
        if (isMounted) setCanViewExpensesProjectIds(new Set());
        return;
      }
      try {
        const client = getSupabaseClient(config);
        if (!client) return;
        const { data, error } = await client
          .from('project_members')
          .select('project_id, profile_id, can_view_expenses')
          .eq('profile_id', currentEmployeeId);
        if (!error && data && isMounted) {
          const ids = new Set<string>();
          data.forEach((m: any) => {
            if (m.can_view_expenses === true && m.project_id) {
              ids.add(m.project_id);
            }
          });
          setCanViewExpensesProjectIds(ids);
        }
      } catch (e) {
        console.warn('[ExpensesPanel] Could not load member expense permissions:', e);
      }
    };
    loadMemberPermissions();
    return () => {
      isMounted = false;
    };
  }, [config, currentEmployeeId]);

  // Can the user access Incomes (Поступления)?
  // Если у сотрудника НЕТ ни одного проекта с can_view_expenses === true, полностью скрывай вкладку/кнопку «Поступления (Доходы)» и запрещай переход в этот раздел.
  const canAccessIncomes = isCurrentUserAdmin || canViewExpensesProjectIds.size > 0;

  // Filter incomes so only allowed projects' incomes are visible
  const accessibleIncomes = useMemo(() => {
    return projectIncomes.filter(inc => {
      if (isCurrentUserAdmin) return true;
      return Boolean(inc.project_id && canViewExpensesProjectIds.has(inc.project_id));
    });
  }, [projectIncomes, isCurrentUserAdmin, canViewExpensesProjectIds]);

  // Filter projects accessible to user for income creation / viewing
  const accessibleProjects = useMemo(() => {
    if (isCurrentUserAdmin) return projects;
    return projects.filter(p => canViewExpensesProjectIds.has(p.id));
  }, [projects, isCurrentUserAdmin, canViewExpensesProjectIds]);

  // Automatically reset tab away from 'incomes' if access is denied
  useEffect(() => {
    if (!canAccessIncomes && activeFinanceTab === 'incomes') {
      setActiveFinanceTab('expenses');
    }
  }, [canAccessIncomes, activeFinanceTab]);

  // Helper to format BYN currency with decimals if needed
  const formatCurrency = (val: number) => {
    const num = Number(val) || 0;
    return num.toLocaleString('ru-RU', {
      minimumFractionDigits: num % 1 !== 0 ? 2 : 0,
      maximumFractionDigits: 2,
    });
  };

  // Scoped Expenses by selected organization
  const scopedExpenses = expenses.filter(exp => {
    if (selectedOrgId === 'all') return true;
    return !exp.organization_id || exp.organization_id === selectedOrgId;
  });

  // Accessible Expenses filtered strictly according to user permissions:
  // а) Он является создателем (created_by === currentProfileId).
  // б) ИЛИ он добавлен в project_members этого проекта И у него флаг can_view_expenses === true.
  const accessibleExpenses = useMemo(() => {
    return scopedExpenses.filter(exp => {
      if (selectedProjectFilter !== 'all' && exp.project_id !== selectedProjectFilter) {
        return false;
      }
      if (isCurrentUserAdmin) return true;
      if (exp.created_by && exp.created_by === currentEmployeeId) return true;
      if (exp.project_id && canViewExpensesProjectIds.has(exp.project_id)) return true;
      if (exp.splits && Array.isArray(exp.splits) && exp.splits.some(s => canViewExpensesProjectIds.has(s.project_id))) return true;
      return false;
    });
  }, [scopedExpenses, isCurrentUserAdmin, currentEmployeeId, canViewExpensesProjectIds, selectedProjectFilter]);

  // Calculate Metrics strictly on accessible expenses
  const totalSpentAmount = accessibleExpenses.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
  const unallocatedExpenses = accessibleExpenses.filter(e => e.status === 'unallocated');
  const unallocatedAmount = unallocatedExpenses.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);
  
  const allocatedExpenses = accessibleExpenses.filter(e => e.status === 'allocated');
  const allocatedAmount = allocatedExpenses.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

  const isPendingOrAwaitingReimbursement = (e: Expense) => 
    e.payment_type === 'personal' && (!e.reimbursement_status || e.reimbursement_status === 'pending' || e.reimbursement_status === 'awaiting_confirmation');

  const pendingReimbursements = accessibleExpenses.filter(isPendingOrAwaitingReimbursement);
  const pendingReimbursementAmount = pendingReimbursements.reduce((acc, curr) => acc + (Number(curr.amount) || 0), 0);

  // Filtered List
  const filteredExpenses = accessibleExpenses.filter(exp => {
    // Filter by Tab
    if (filterStatus === 'unallocated' && exp.status !== 'unallocated') return false;
    if (filterStatus === 'allocated' && exp.status !== 'allocated') return false;
    if (filterStatus === 'reimbursement' && !isPendingOrAwaitingReimbursement(exp)) return false;
    if (filterStatus === 'company' && exp.payment_type !== 'company') return false;

    // Filter by Category
    if (selectedCategory !== 'all' && exp.category !== selectedCategory) return false;

    // Filter by Search Query
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      const titleMatch = exp.title.toLowerCase().includes(q);
      const notesMatch = exp.notes?.toLowerCase().includes(q) || false;
      const projectMatch = exp.linked_project_name?.toLowerCase().includes(q) || false;
      const emp = employees.find(e => e.id === exp.created_by);
      const empMatch = emp?.full_name.toLowerCase().includes(q) || false;
      if (!titleMatch && !notesMatch && !projectMatch && !empMatch) return false;
    }

    return true;
  });

  // Open modal for Create or Edit
  const handleOpenModal = (expenseToEdit?: Expense) => {
    if (expenseToEdit) {
      setEditingExpense(expenseToEdit);
      setFormTitle(expenseToEdit.title);
      setFormAmount(String(expenseToEdit.amount));
      setFormCategory(expenseToEdit.category);
      setFormPaymentType(expenseToEdit.payment_type);
      setFormCreatedBy(expenseToEdit.created_by);
      setFormOrgId(expenseToEdit.organization_id || organizations[0]?.id || '');
      setFormProjectId(expenseToEdit.project_id || '');
      setFormDate(expenseToEdit.date);
      setFormNotes(expenseToEdit.notes || '');
      setFormReceiptUrl(expenseToEdit.receipt_url || '');
      setFormReceiptName(expenseToEdit.receipt_name || '');
      setFormLinkedTaskId(expenseToEdit.linked_task_id || '');
      setFormIsRecurring(Boolean(expenseToEdit.is_recurring));
      setFormContractorId(expenseToEdit.contractor_id || '');

      // Check if expense has existing splits
      const matchedSplits = (expenseToEdit.splits && expenseToEdit.splits.length > 0)
        ? expenseToEdit.splits
        : expenseSplits.filter(s => s.expense_id === expenseToEdit.id);

      if (matchedSplits.length > 0) {
        setFormIsSplit(true);
        setFormSplits(matchedSplits.map(s => ({
          projectId: s.project_id,
          amount: String(s.amount),
          percentage: String(s.percentage || ''),
          notes: s.notes || '',
        })));
      } else {
        setFormIsSplit(false);
        const availableP = projects.filter(p => !expenseToEdit.organization_id || p.organization_id === expenseToEdit.organization_id);
        setFormSplits([
          { projectId: availableP[0]?.id || '', amount: '', percentage: '', notes: '' },
          { projectId: availableP[1]?.id || '', amount: '', percentage: '', notes: '' },
        ]);
      }
    } else {
      setEditingExpense(null);
      setFormTitle('');
      setFormAmount('');
      setFormCategory('materials');
      setFormPaymentType('personal');
      setFormCreatedBy(currentEmployeeId || employees[0]?.id || '');
      const defaultOrg = selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id || '';
      setFormOrgId(defaultOrg);
      const availableP = projects.filter(p => !defaultOrg || p.organization_id === defaultOrg);
      setFormProjectId(availableP[0]?.id || '');
      setFormDate(new Date().toISOString().split('T')[0]);
      setFormNotes('');
      setFormReceiptUrl('');
      setFormReceiptName('');
      setFormLinkedTaskId('');
      setFormIsRecurring(false);
      setFormContractorId('');
      setFormIsSplit(false);
      setFormSplits([
        { projectId: availableP[0]?.id || '', amount: '', percentage: '', notes: '' },
        { projectId: availableP[1]?.id || '', amount: '', percentage: '', notes: '' },
      ]);
    }
    setIsAddModalOpen(true);
  };

  // Helper functions for Split Rows
  const handleAddSplitRow = () => {
    const availableP = projects.filter(p => !formOrgId || p.organization_id === formOrgId);
    // Find first project not already in splits if possible
    const unusedProject = availableP.find(p => !formSplits.some(s => s.projectId === p.id));
    setFormSplits(prev => [
      ...prev,
      { projectId: unusedProject?.id || availableP[0]?.id || '', amount: '', percentage: '', notes: '' }
    ]);
  };

  const handleRemoveSplitRow = (index: number) => {
    setFormSplits(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleUpdateSplitRow = (index: number, field: 'projectId' | 'amount' | 'percentage' | 'notes', value: string) => {
    const totalExpense = parseFloat(String(formAmount || '').replace(',', '.')) || 0;
    setFormSplits(prev => {
      const next = [...prev];
      const current = { ...next[index], [field]: value };

      if (field === 'amount' && totalExpense > 0) {
        const valNum = parseFloat(value.replace(',', '.')) || 0;
        current.percentage = String(Math.round((valNum / totalExpense) * 100));
      } else if (field === 'percentage' && totalExpense > 0) {
        const pctNum = parseFloat(value.replace(',', '.')) || 0;
        current.amount = ((totalExpense * pctNum) / 100).toFixed(2);
      }

      next[index] = current;
      return next;
    });
  };

  const handleDistributeSplitsEqually = () => {
    const totalExpense = parseFloat(String(formAmount || '').replace(',', '.')) || 0;
    if (totalExpense <= 0 || formSplits.length === 0) return;

    const count = formSplits.length;
    const share = Math.round((totalExpense / count) * 100) / 100;
    const pct = Math.round(100 / count);

    setFormSplits(prev => prev.map((s, idx) => {
      // Last row takes the rounding difference
      const rowAmt = idx === count - 1 ? (totalExpense - share * (count - 1)).toFixed(2) : share.toFixed(2);
      return {
        ...s,
        amount: rowAmt,
        percentage: String(pct),
      };
    }));
  };

  // Submit Expense Form
  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedAmountStr = String(formAmount || '').replace(',', '.').trim();
    const parsedAmount = parseFloat(normalizedAmountStr);

    if (!formAmount || isNaN(parsedAmount) || parsedAmount <= 0) {
      alert("Пожалуйста, укажите числовое значение суммы расхода.");
      return;
    }

    // If split is enabled, validate and prepare splits
    let splitsToSave: Array<{ project_id: string; amount: number; percentage?: number; notes?: string }> = [];
    if (formIsSplit) {
      const validSplits = formSplits.filter(s => Boolean(s.projectId));
      if (validSplits.length === 0) {
        alert("Пожалуйста, укажите хотя бы один проект для распределения сплита.");
        return;
      }

      let sumSplits = 0;
      splitsToSave = validSplits.map(s => {
        const amt = parseFloat(String(s.amount || '').replace(',', '.')) || 0;
        sumSplits += amt;
        const pct = parsedAmount > 0 ? Math.round((amt / parsedAmount) * 100) : 0;
        return {
          project_id: s.projectId,
          amount: Math.round(amt * 100) / 100,
          percentage: pct,
          notes: s.notes?.trim() || undefined,
        };
      });

      const diff = Math.abs(sumSplits - parsedAmount);
      if (diff > 0.05) {
        const confirmSave = window.confirm(
          `Внимание: Сумма долей по проектам (${sumSplits.toFixed(2)} BYN) не совпадает с общей суммой чека (${parsedAmount.toFixed(2)} BYN). Разница: ${diff.toFixed(2)} BYN.\n\nСохранить распределение в таком виде?`
        );
        if (!confirmSave) return;
      }
    }

    setIsSubmitting(true);
    try {
      const amountNum = Math.round(parsedAmount * 100) / 100;
      const matchedProj = projects.find(p => p.id === formProjectId);
      const linkedTask = tasks.find(t => t.id === formLinkedTaskId);
      const projectName = formIsSplit
        ? 'Сплит по нескольким проектам'
        : (matchedProj ? matchedProj.name : linkedTask ? linkedTask.title : undefined);
      const isAllocated = formIsSplit || Boolean(formLinkedTaskId || formProjectId);

      const defaultCategoryLabel = CATEGORY_LABELS[formCategory]?.label || 'Затраты';
      const finalTitle = formTitle.trim() || defaultCategoryLabel;

      let savedExpenseId = editingExpense?.id;

      const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));

      // Resolve author profile UUID (created_by - mandatory)
      let authorId: string | undefined = isUuid(formCreatedBy) ? formCreatedBy : undefined;
      if (!authorId) {
        try {
          const stored = localStorage.getItem('current_profile_id') || localStorage.getItem('currentEmployeeId');
          if (isUuid(stored)) authorId = stored;
        } catch {}
      }
      if (!authorId && isUuid(currentEmployeeId)) {
        authorId = currentEmployeeId;
      }
      if (!authorId) {
        const firstValidEmp = employees.find(e => isUuid(e.id));
        if (firstValidEmp) authorId = firstValidEmp.id;
      }

      // Resolve project UUID (project_id - mandatory)
      let projIdToUse: string | undefined = isUuid(formProjectId) ? formProjectId : undefined;
      if (!projIdToUse && !formIsSplit && projects.length > 0) {
        const firstValidProj = projects.find(p => isUuid(p.id));
        if (firstValidProj) projIdToUse = firstValidProj.id;
      }

      // Contractor ID: only pass if non-empty string and valid UUID, otherwise undefined (omitted)
      const sanitizedContractorId = (formContractorId && formContractorId.trim() && isUuid(formContractorId.trim()))
        ? formContractorId.trim()
        : undefined;

      if (editingExpense) {
        await updateExpense(config, editingExpense.id, {
          title: finalTitle,
          amount: amountNum,
          category: formCategory,
          payment_type: formPaymentType,
          created_by: authorId,
          organization_id: isUuid(formOrgId) ? formOrgId : undefined,
          project_id: formIsSplit ? undefined : projIdToUse,
          linked_project_name: projectName,
          date: formDate,
          notes: formNotes.trim(),
          receipt_url: formReceiptUrl,
          receipt_name: formReceiptName,
          linked_task_id: isUuid(formLinkedTaskId) ? formLinkedTaskId : undefined,
          contractor_id: sanitizedContractorId,
          status: isAllocated ? 'allocated' : 'unallocated',
          is_recurring: formIsRecurring,
          recurrence_pattern: formIsRecurring ? 'monthly' : undefined,
        });

        // Save or clear splits in expense_splits table
        if (formIsSplit) {
          await replaceExpenseSplits(config, editingExpense.id, splitsToSave);
        } else {
          await deleteExpenseSplitsByExpense(config, editingExpense.id);
        }
      } else {
        // Step 1 & 2: Insert into expenses WITHOUT is_split field, get returned id
        const newExp = await addExpense(config, {
          title: finalTitle,
          amount: amountNum,
          category: formCategory,
          payment_type: formPaymentType,
          reimbursement_status: formPaymentType === 'personal' ? 'pending' : undefined,
          status: isAllocated ? 'allocated' : 'unallocated',
          receipt_url: formReceiptUrl,
          receipt_name: formReceiptName,
          created_by: authorId,
          organization_id: isUuid(formOrgId) ? formOrgId : undefined,
          project_id: formIsSplit ? undefined : projIdToUse,
          linked_project_name: projectName,
          linked_task_id: isUuid(formLinkedTaskId) ? formLinkedTaskId : undefined,
          contractor_id: sanitizedContractorId,
          notes: formNotes.trim(),
          date: formDate,
          is_recurring: formIsRecurring,
          recurrence_pattern: formIsRecurring ? 'monthly' : undefined,
          splits: formIsSplit ? splitsToSave : undefined,
        });
        savedExpenseId = newExp?.id;

        // Step 3: If split mode is enabled, add splits into expense_splits table with this expense_id
        if (formIsSplit && savedExpenseId && splitsToSave.length > 0) {
          await addExpenseSplits(config, savedExpenseId, splitsToSave);
        }
      }

      // 1) Очищай и закрывай форму/модальное окно
      setIsAddModalOpen(false);
      setEditingExpense(null);
      setFormTitle('');
      setFormAmount('');
      setFormNotes('');
      setFormReceiptUrl('');
      setFormReceiptName('');
      setFormContractorId('');
      setFormLinkedTaskId('');

      // 2) СРАЗУ вызывай соответствующие функции повторной загрузки данных
      await onRefreshExpenses();
      if (onRefreshSplits) await onRefreshSplits();

      // 3) Покажи Toast/Уведомление «Запись успешно сохранена»
      showAppNotification('success', 'Запись успешно сохранена');
      if (onToast) onToast('success', 'Запись успешно сохранена');
    } catch (err: any) {
      console.error("Ошибка сохранения расхода (handleSubmitForm):", err);
      const errMsg = err?.message || err?.details || String(err);
      alert(`Ошибка при сохранении расхода: ${errMsg}`);
      showAppNotification('error', `Ошибка: ${errMsg}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Quick Create Contractor from within Expense Form
  const handleQuickCreateContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickContractorName.trim()) {
      alert("Пожалуйста, укажите наименование контрагента.");
      return;
    }
    setIsQuickContractorSubmitting(true);
    try {
      const isUuid = (val?: string) => Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val));
      const orgIdToUse = formOrgId || (selectedOrgId !== 'all' ? selectedOrgId : organizations[0]?.id) || '';
      const created = await addContractor(config, {
        name: quickContractorName.trim(),
        type: quickContractorType,
        phone: quickContractorPhone.trim() || undefined,
        inn: quickContractorInn.trim() || undefined,
        notes: quickContractorNotes.trim() || undefined,
        organization_id: isUuid(orgIdToUse) ? orgIdToUse : undefined,
      });

      if (created?.id) {
        setFormContractorId(created.id);
      }
      setQuickContractorName('');
      setQuickContractorPhone('');
      setQuickContractorInn('');
      setQuickContractorNotes('');
      setIsQuickContractorModalOpen(false);
      await loadContractors();
      if (onRefreshContractors) {
        await onRefreshContractors();
      }
      showAppNotification('success', 'Запись успешно сохранена');
      if (onToast) onToast('success', 'Запись успешно сохранена');
    } catch (err: any) {
      console.error("Ошибка при быстром создании контрагента:", err);
      const errMsg = err?.message || err?.details || String(err);
      alert(`Ошибка при сохранении контрагента: ${errMsg}`);
      showAppNotification('error', `Ошибка: ${errMsg}`);
    } finally {
      setIsQuickContractorSubmitting(false);
    }
  };

  // Two-Step Reimbursement flow:
  // Step 1: Admin marks as paid -> 'awaiting_confirmation'
  const handleAdminDispatchReimbursement = async (expense: Expense) => {
    await updateExpense(config, expense.id, {
      reimbursement_status: 'awaiting_confirmation'
    });
    onRefreshExpenses();
  };

  // Step 2: Employee confirms receipt -> 'confirmed' & status -> 'completed'
  const handleEmployeeConfirmReimbursement = async (expense: Expense) => {
    await updateExpense(config, expense.id, {
      reimbursement_status: 'confirmed',
      confirmed_by_employee: true,
      status: 'completed'
    });
    onRefreshExpenses();
  };

  // Reset or revert reimbursement status
  const handleResetReimbursement = async (expense: Expense) => {
    await updateExpense(config, expense.id, {
      reimbursement_status: 'pending',
      confirmed_by_employee: false
    });
    onRefreshExpenses();
  };

  // Open Allocation Modal
  const handleOpenAllocateModal = (expense: Expense) => {
    setAllocateModalExpense(expense);
    setSelectedTaskIdForAllocation('');
    setSelectedProjectIdForAllocation(expense.project_id || '');
    setCustomProjectName(expense.linked_project_name || '');
  };

  // Save Allocation
  const handleSaveAllocation = async () => {
    if (!allocateModalExpense) return;
    const linkedTask = tasks.find(t => t.id === selectedTaskIdForAllocation);
    const matchedProj = projects.find(p => p.id === selectedProjectIdForAllocation);
    const projectName = matchedProj ? matchedProj.name : linkedTask ? linkedTask.title : customProjectName.trim();

    await updateExpense(config, allocateModalExpense.id, {
      status: 'allocated',
      linked_task_id: selectedTaskIdForAllocation || undefined,
      project_id: selectedProjectIdForAllocation || undefined,
      linked_project_name: projectName || 'Общий проект'
    });

    setAllocateModalExpense(null);
    onRefreshExpenses();
  };

  // Un-allocate (Mark back to unallocated)
  const handleUnallocate = async (expense: Expense) => {
    await updateExpense(config, expense.id, {
      status: 'unallocated',
      linked_task_id: undefined,
      linked_project_name: undefined
    });
    onRefreshExpenses();
  };

  // Delete expense
  const handleDeleteExpense = async (id: string) => {
    if (window.confirm('Вы уверены, что хотите удалить этот запись о расходе?')) {
      await deleteExpense(config, id);
      onRefreshExpenses();
    }
  };

  // File upload handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFormReceiptName(file.name);
      const reader = new FileReader();
      reader.onloadend = () => {
        setFormReceiptUrl(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Finance Navigation Tabs: Expenses | Incomes | Contractors */}
      <div className="flex items-center gap-2 p-1.5 bg-[#0b0b0c] border border-zinc-900 rounded-2xl overflow-x-auto scrollbar-none shadow-lg">
        <button
          type="button"
          onClick={() => setActiveFinanceTab('expenses')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            activeFinanceTab === 'expenses'
              ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-[0_0_12px_rgba(16,185,129,0.15)]'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
          }`}
        >
          <Receipt className="w-4 h-4 text-emerald-400" />
          <span>Расходы и чеки</span>
          <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-semibold">
            {scopedExpenses.length}
          </span>
        </button>

        {canAccessIncomes && (
          <button
            type="button"
            onClick={() => setActiveFinanceTab('incomes')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              activeFinanceTab === 'incomes'
                ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30 shadow-[0_0_12px_rgba(59,130,246,0.15)]'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
            }`}
          >
            <ArrowDownLeft className="w-4 h-4 text-blue-400" />
            <span>Поступления (Доходы)</span>
            <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-semibold">
              {accessibleIncomes.length}
            </span>
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveFinanceTab('contractors')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
            activeFinanceTab === 'contractors'
              ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30 shadow-[0_0_12px_rgba(245,158,11,0.15)]'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
          }`}
        >
          <Building2 className="w-4 h-4 text-amber-400" />
          <span>Контрагенты и поставщики</span>
          <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-semibold">
            {contractors.length}
          </span>
        </button>
      </div>

      {/* Sub-Section 1: Incomes */}
      {canAccessIncomes && activeFinanceTab === 'incomes' && (
        <ProjectIncomesSection
          projectIncomes={accessibleIncomes}
          projects={accessibleProjects}
          contractors={activeContractors}
          organizations={organizations}
          employees={employees}
          currentEmployeeId={currentEmployeeId}
          selectedOrgId={selectedOrgId}
          config={config}
          onToast={onToast}
          onRefresh={async () => {
            await onRefreshExpenses();
            if (onRefreshIncomes) await onRefreshIncomes();
          }}
        />
      )}

      {/* Sub-Section 2: Contractors */}
      {activeFinanceTab === 'contractors' && (
        <ContractorsSection
          contractors={activeContractors}
          organizations={organizations}
          selectedOrgId={selectedOrgId}
          config={config}
          onToast={onToast}
          onRefresh={async () => {
            await loadContractors();
            await onRefreshExpenses();
            if (onRefreshContractors) await onRefreshContractors();
          }}
        />
      )}

      {/* Sub-Section 3: Expenses */}
      {activeFinanceTab === 'expenses' && (
        <>
          {/* Header Banner */}
          <div className="bg-[#0b0b0c] border border-zinc-900 rounded-2xl p-5 sm:p-6 shadow-2xl relative overflow-hidden">
        <div className="absolute -right-12 -top-12 w-48 h-48 bg-emerald-500/5 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2">
              <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                <Receipt className="w-5 h-5" />
              </div>
              <h2 className="text-xl font-bold text-white tracking-tight">Учет расходов и чеков</h2>
              <span className="px-2.5 py-0.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-mono font-bold rounded-full uppercase">
                Контроль затрат
              </span>
            </div>
            <p className="text-xs text-zinc-400 mt-1.5 max-w-2xl leading-relaxed">
              Фиксируйте расходы сотрудников с чеками, распределяйте их по проектам и задачам, и контролируйте выплату компенсаций за личные потраченные средства.
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              id="expenses-ai-analysis-btn"
              type="button"
              onClick={handleRunAiAnalysis}
              className="px-3.5 py-2.5 bg-purple-950/70 hover:bg-purple-900 border border-purple-500/40 hover:border-purple-400 text-purple-200 font-bold text-xs rounded-xl flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0 shadow-[0_0_15px_rgba(168,85,247,0.25)]"
            >
              <Sparkles className="w-4 h-4 text-purple-400 animate-pulse" />
              <span>Анализ ИИ</span>
            </button>

            <button
              id="add-expense-btn"
              type="button"
              onClick={() => handleOpenModal()}
              className="px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black font-bold text-xs rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.3)] flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>Внести расход / Чек</span>
            </button>
          </div>
        </div>

        {/* Metric Cards Row */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
          {/* Card 1: Total */}
          <div 
            onClick={() => setFilterStatus('all')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterStatus === 'all' 
                ? 'bg-zinc-900/90 border-zinc-700 shadow-lg' 
                : 'bg-zinc-950/40 border-zinc-900 hover:border-zinc-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest font-bold">Всего расходов</span>
              <Wallet className="w-4 h-4 text-zinc-500" />
            </div>
            <h3 className="text-lg sm:text-xl font-mono font-bold text-white mt-1">
              {formatCurrency(totalSpentAmount)} BYN
            </h3>
            <p className="text-[10px] text-zinc-500 mt-0.5">{scopedExpenses.length} записей</p>
          </div>

          {/* Card 2: Unallocated */}
          <div 
            onClick={() => setFilterStatus('unallocated')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterStatus === 'unallocated' 
                ? 'bg-amber-950/30 border-amber-500/50 ring-1 ring-amber-500/30' 
                : 'bg-zinc-950/40 border-zinc-900 hover:border-amber-500/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-amber-400 uppercase tracking-widest font-bold">Не разнесены</span>
              <AlertTriangle className="w-4 h-4 text-amber-400" />
            </div>
            <h3 className="text-lg sm:text-xl font-mono font-bold text-amber-300 mt-1">
              {formatCurrency(unallocatedAmount)} BYN
            </h3>
            <p className="text-[10px] text-amber-400/70 mt-0.5">{unallocatedExpenses.length} требуют привязки</p>
          </div>

          {/* Card 3: Allocated */}
          <div 
            onClick={() => setFilterStatus('allocated')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterStatus === 'allocated' 
                ? 'bg-emerald-950/30 border-emerald-500/50 ring-1 ring-emerald-500/30' 
                : 'bg-zinc-950/40 border-zinc-900 hover:border-emerald-500/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-emerald-400 uppercase tracking-widest font-bold">Разнесены на проекты</span>
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            </div>
            <h3 className="text-lg sm:text-xl font-mono font-bold text-emerald-300 mt-1">
              {formatCurrency(allocatedAmount)} BYN
            </h3>
            <p className="text-[10px] text-emerald-400/70 mt-0.5">{allocatedExpenses.length} распределено</p>
          </div>

          {/* Card 4: Pending Reimbursement */}
          <div 
            onClick={() => setFilterStatus('reimbursement')}
            className={`p-4 rounded-xl border transition-all cursor-pointer ${
              filterStatus === 'reimbursement' 
                ? 'bg-purple-950/30 border-purple-500/50 ring-1 ring-purple-500/30' 
                : 'bg-zinc-950/40 border-zinc-900 hover:border-purple-500/30'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-mono text-purple-400 uppercase tracking-widest font-bold">К возмещению</span>
              <UserCheck className="w-4 h-4 text-purple-400" />
            </div>
            <h3 className="text-lg sm:text-xl font-mono font-bold text-purple-300 mt-1">
              {formatCurrency(pendingReimbursementAmount)} BYN
            </h3>
            <p className="text-[10px] text-purple-400/70 mt-0.5">{pendingReimbursements.length} долг перед сотрудниками</p>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-[#0d0d0e] border border-zinc-900 p-3 rounded-2xl">
        {/* Status Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none">
          <button
            type="button"
            onClick={() => setFilterStatus('all')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer ${
              filterStatus === 'all' ? 'bg-zinc-800 text-white border border-zinc-700' : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            Все ({accessibleExpenses.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('unallocated')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              filterStatus === 'unallocated' ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40' : 'text-zinc-500 hover:text-amber-400'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span>Не разнесены ({unallocatedExpenses.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('allocated')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              filterStatus === 'allocated' ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'text-zinc-500 hover:text-emerald-400'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>Разнесены ({allocatedExpenses.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('reimbursement')}
            className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${
              filterStatus === 'reimbursement' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/40' : 'text-zinc-500 hover:text-purple-400'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-purple-400" />
            <span>К возмещению ({pendingReimbursements.length})</span>
          </button>
        </div>

        {/* Search, Project & Category Selector */}
        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <div className="relative min-w-[180px] flex-1">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Поиск расхода, чека, автора..."
              className="w-full bg-zinc-950 border border-zinc-900 rounded-xl pl-9 pr-3 py-1.5 text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <CustomDropdown
            id="expenses-project-filter"
            value={selectedProjectFilter}
            options={[
              { value: 'all', label: 'Все проекты', icon: <span className="text-zinc-400">📁</span> },
              ...projects
                .filter(p => isCurrentUserAdmin || canViewExpensesProjectIds.has(p.id))
                .map(p => ({
                  value: p.id,
                  label: p.name,
                  icon: <span className="w-2 h-2 rounded-full inline-block" style={{ backgroundColor: p.color || '#3b82f6' }} />
                }))
            ]}
            onChange={(val) => setSelectedProjectFilter(val)}
            size="md"
            className="w-full sm:w-auto min-w-[150px]"
          />

          <CustomDropdown
            id="expenses-category-filter"
            value={selectedCategory}
            options={[
              { value: 'all', label: 'Все категории', icon: <span className="text-zinc-400">📂</span> },
              ...Object.entries(CATEGORY_LABELS).map(([key, item]) => ({
                value: key,
                label: item.label,
                icon: <span className="text-xs">{item.icon}</span>,
              })),
            ]}
            onChange={(val) => setSelectedCategory(val)}
            size="md"
            className="w-full sm:w-auto min-w-[150px]"
          />
        </div>
      </div>

      {/* Expense Items List */}
      {filteredExpenses.length === 0 ? (
        <div className="border border-zinc-900 bg-[#0d0d0e] rounded-2xl p-12 text-center space-y-3">
          <Receipt className="w-10 h-10 text-zinc-700 mx-auto" />
          <h4 className="text-sm font-semibold text-zinc-300">Расходы не найдены</h4>
          <p className="text-xs text-zinc-500 max-w-sm mx-auto">
            {searchQuery || filterStatus !== 'all' || selectedCategory !== 'all'
              ? 'Попробуйте изменить параметры фильтрации или поисковый запрос.'
              : 'В базе еще нет внесенных чеков и расходов. Нажмите кнопку «Внести расход / Чек», чтобы зарегистрировать первую покупку.'}
          </p>
          <button
            type="button"
            onClick={() => handleOpenModal()}
            className="px-4 py-2 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/20 font-bold text-xs rounded-xl inline-flex items-center gap-2 transition-all cursor-pointer mt-2"
          >
            <Plus className="w-4 h-4" />
            <span>Внести расход</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredExpenses.map((expense) => {
            const categoryMeta = CATEGORY_LABELS[expense.category] || CATEGORY_LABELS.other;
            const creator = employees.find(e => e.id === expense.created_by);
            const isUnallocated = expense.status === 'unallocated';
            const isPersonal = expense.payment_type === 'personal';
            const isReimbursed = expense.reimbursement_status === 'reimbursed' || expense.reimbursement_status === 'confirmed';
            const isAwaitingConfirmation = expense.reimbursement_status === 'awaiting_confirmation';
            const isReimbursementPending = isPersonal && (!expense.reimbursement_status || expense.reimbursement_status === 'pending');

            const matchedSplits = (expense.splits && expense.splits.length > 0)
              ? expense.splits
              : expenseSplits.filter(s => s.expense_id === expense.id);
            const hasSplits = matchedSplits.length > 0;
            const contractor = activeContractors.find(c => c.id === expense.contractor_id);
            const isAuthor = expense.created_by === currentEmployeeId;
            const canEditOrDelete = isCurrentUserAdmin || isAuthor;

            return (
              <motion.div
                key={expense.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className={`bg-[#0d0d0e] border rounded-2xl p-4 transition-all hover:border-zinc-800 relative group overflow-hidden ${
                  isUnallocated ? 'border-amber-500/20 bg-amber-950/5' : 'border-zinc-900'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 min-w-0">
                  {/* Left Column: Details */}
                  <div className="space-y-2 min-w-0 flex-1">
                    {/* Header Badges */}
                    <div className="flex items-center gap-2 flex-wrap text-[10px] font-mono">
                      {/* Date */}
                      <span className="text-zinc-500 font-bold">{expense.date}</span>

                      {/* Category Badge */}
                      <span className={`px-2 py-0.5 rounded-lg border flex items-center gap-1 font-semibold ${categoryMeta.bg} ${categoryMeta.text}`}>
                        <span>{categoryMeta.icon}</span>
                        <span>{categoryMeta.label}</span>
                      </span>

                      {/* Status Tag: Split vs Single Allocated vs Unallocated */}
                      {hasSplits ? (
                        <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold rounded-lg flex items-center gap-1.5">
                          <Split className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span>Сплит ({matchedSplits.length || 'несколько'} объектов)</span>
                        </span>
                      ) : (() => {
                        const linkedProj = projects.find(p => p.id === expense.project_id);
                        const displayProjName = linkedProj ? linkedProj.name : expense.linked_project_name;

                        if (displayProjName) {
                          return (
                            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold rounded-lg flex items-center gap-1.5 max-w-[240px] truncate">
                              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: linkedProj?.color || '#10b981' }} />
                              <span className="truncate">Проект: {displayProjName}</span>
                            </span>
                          );
                        }

                        return (
                          <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-400 font-bold rounded-lg flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-amber-400" />
                            <span>Не разнесен</span>
                          </span>
                        );
                      })()}

                      {/* Contractor Badge */}
                      {contractor && (
                        <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 font-semibold rounded-lg flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-amber-400 shrink-0" />
                          <span>{contractor.name}</span>
                        </span>
                      )}

                      {/* Payment Source Tag */}
                      {isPersonal ? (
                        <span className="px-2 py-0.5 bg-purple-500/10 border border-purple-500/30 text-purple-300 font-semibold rounded-lg flex items-center gap-1">
                          <UserCheck className="w-3 h-3 text-purple-400" />
                          <span>Личные средства (к возмещению)</span>
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-blue-500/10 border border-blue-500/30 text-blue-300 font-semibold rounded-lg flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-blue-400" />
                          <span>Из бюджета компании</span>
                        </span>
                      )}

                      {/* Reimbursement Tag if Personal */}
                      {isPersonal && (
                        isReimbursed ? (
                          <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 font-bold rounded-lg flex items-center gap-1">
                            <Check className="w-3 h-3" />
                            <span>Возмещено</span>
                          </span>
                        ) : isAwaitingConfirmation ? (
                          <span className="px-2 py-0.5 bg-amber-500/10 border border-amber-500/30 text-amber-300 font-bold rounded-lg flex items-center gap-1 animate-pulse">
                            <Clock className="w-3 h-3 text-amber-400" />
                            <span>Ожидает подтверждения</span>
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 bg-rose-500/10 border border-rose-500/30 text-rose-400 font-bold rounded-lg flex items-center gap-1 animate-pulse-subtle">
                            <Clock className="w-3 h-3 text-rose-400" />
                            <span>Ожидает выплаты</span>
                          </span>
                        )
                      )}
                    </div>

                    {/* Title */}
                    <h3 className="text-sm font-bold text-zinc-100 leading-snug break-words">
                      {expense.title}
                    </h3>

                    {/* Notes & Author */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
                      {creator && (
                        <div className="flex items-center gap-1.5">
                          <img 
                            src={creator.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80'} 
                            alt={creator.full_name} 
                            className="w-4 h-4 rounded-full object-cover border border-zinc-700" 
                          />
                          <span className="text-zinc-300 font-medium">{creator.full_name}</span>
                        </div>
                      )}

                      {expense.notes && (
                        <p className="text-zinc-400 line-clamp-1 italic">
                          «{expense.notes}»
                        </p>
                      )}
                    </div>

                    {/* Granular Split Breakdown Pills */}
                    {hasSplits && matchedSplits.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <span className="text-[10px] font-mono text-zinc-500 flex items-center gap-1">
                          <Split className="w-3 h-3 text-emerald-400 shrink-0" />
                          Распределено по сметам:
                        </span>
                        {matchedSplits.map(s => {
                          const proj = projects.find(p => p.id === s.project_id);
                          return (
                            <span 
                              key={s.id} 
                              className="text-[10px] font-mono px-2 py-0.5 bg-zinc-900 border border-zinc-800 text-zinc-300 rounded-md flex items-center gap-1.5"
                              title={s.notes || undefined}
                            >
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: proj?.color || '#10b981' }} />
                              <span className="font-semibold text-zinc-200">{proj?.name || 'Проект'}</span>
                              <span className="text-emerald-400 font-bold">{formatCurrency(s.amount)}&nbsp;BYN</span>
                              {s.percentage ? <span className="text-zinc-500">({s.percentage}%)</span> : null}
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right Column: Amount & Actions */}
                  <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-zinc-900 max-w-full">
                    {/* Amount & Receipt Group */}
                    <div className="flex items-center gap-3 shrink-0">
                      {/* Receipt thumbnail */}
                      {expense.receipt_url && (
                        <button
                          type="button"
                          onClick={() => setPreviewReceiptUrl(expense.receipt_url || null)}
                          className="flex items-center gap-2 p-1.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-zinc-300 hover:text-emerald-400 transition-colors cursor-pointer group/receipt"
                          title="Просмотреть чек / накладную"
                        >
                          <img 
                            src={expense.receipt_url} 
                            alt="Чек" 
                            className="w-8 h-8 rounded-lg object-cover border border-zinc-800 group-hover/receipt:scale-105 transition-transform" 
                          />
                          <span className="text-[10px] font-mono text-zinc-400 group-hover/receipt:text-emerald-400 font-bold hidden sm:inline">Чек</span>
                        </button>
                      )}

                      {/* Amount */}
                      <div className="text-right whitespace-nowrap">
                        <span className="text-[10px] font-mono text-zinc-500 uppercase tracking-widest block">Сумма</span>
                        <span className="text-base sm:text-lg font-mono font-bold text-emerald-400 whitespace-nowrap">
                          {formatCurrency(expense.amount)}&nbsp;BYN
                        </span>
                      </div>
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                      {/* Unallocated -> Allocate Button (only for non-split) */}
                      {!hasSplits && (
                        isUnallocated ? (
                          <button
                            type="button"
                            onClick={() => handleOpenAllocateModal(expense)}
                            className="px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer shadow-[0_0_10px_rgba(245,158,11,0.1)]"
                            title="Привязать расход к проекту или задаче"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Разнести</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleUnallocate(expense)}
                            className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-zinc-200 border border-zinc-800 text-xs font-mono rounded-xl transition-all cursor-pointer"
                            title="Снять привязку с проекта"
                          >
                            Отвязать
                          </button>
                        )
                      )}

                      {/* Two-Step Reimbursement buttons if personal */}
                      {isPersonal && (
                        <>
                          {/* 1. Pending: Admin marks as paid -> awaiting_confirmation */}
                          {isReimbursementPending && (
                            isCurrentUserAdmin ? (
                              <button
                                type="button"
                                onClick={() => handleAdminDispatchReimbursement(expense)}
                                className="px-3 py-1.5 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer border bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border-purple-500/30 shadow-[0_0_10px_rgba(168,85,247,0.15)]"
                                title="Отметить выплату и запросить подтверждение сотрудника"
                              >
                                <DollarSign className="w-3.5 h-3.5 text-purple-400" />
                                <span>Выплатить</span>
                              </button>
                            ) : (
                              <span className="text-[10px] font-mono text-zinc-500 px-2 py-1 bg-zinc-900 border border-zinc-800 rounded-lg">
                                В очереди на выплату
                              </span>
                            )
                          )}

                          {/* 2. Awaiting Confirmation: Employee recipient or Admin confirms receipt */}
                          {isAwaitingConfirmation && (
                            <div className="flex items-center gap-1">
                              {(expense.created_by === currentEmployeeId || isCurrentUserAdmin) ? (
                                <button
                                  type="button"
                                  onClick={() => handleEmployeeConfirmReimbursement(expense)}
                                  className="px-3 py-1.5 text-xs font-bold rounded-xl flex items-center gap-1.5 transition-all cursor-pointer border bg-emerald-500 hover:bg-emerald-400 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)] font-semibold"
                                  title="Подтвердить зачисление средств"
                                >
                                  <CheckCheck className="w-3.5 h-3.5 stroke-[2.5]" />
                                  <span>Подтвердить получение</span>
                                </button>
                              ) : (
                                <span className="text-[10px] font-mono text-amber-400/80 px-2 py-1 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                                  Ожидает подтверждения
                                </span>
                              )}

                              {isCurrentUserAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleResetReimbursement(expense)}
                                  className="p-1.5 text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800 rounded-lg transition-colors cursor-pointer"
                                  title="Вернуть в статус «Ожидает выплаты»"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}

                          {/* 3. Confirmed / Reimbursed */}
                          {isReimbursed && (
                            <div className="flex items-center gap-1">
                              <span className="px-2.5 py-1 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 font-mono text-[10px] font-bold rounded-xl flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Выплачено</span>
                              </span>
                              {isCurrentUserAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleResetReimbursement(expense)}
                                  className="px-2 py-1 text-[10px] font-mono text-zinc-500 hover:text-zinc-300 bg-zinc-900 hover:bg-zinc-850 border border-zinc-800 rounded-lg transition-colors cursor-pointer"
                                  title="Сбросить статус"
                                >
                                  Сброс
                                </button>
                              )}
                            </div>
                          )}
                        </>
                      )}

                      {/* Ownership Control: Edit & Delete only for Author or Admin/Owner */}
                      {canEditOrDelete && (
                        <>
                          {/* Edit */}
                          <button
                            type="button"
                            onClick={() => handleOpenModal(expense)}
                            className="p-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white border border-zinc-800 hover:border-zinc-700 rounded-xl transition-all cursor-pointer shadow-sm"
                            title="Редактировать расход"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {/* Delete */}
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(expense.id)}
                            className="p-2 bg-zinc-900 hover:bg-rose-950/60 text-zinc-400 hover:text-rose-400 border border-zinc-800 hover:border-rose-900/50 rounded-xl transition-all cursor-pointer shadow-sm"
                            title="Удалить запись"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>
      )}
      </>
    )}

      {/* --- MODAL 1: ADD / EDIT EXPENSE --- */}
      <AnimatePresence>
        {isAddModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-xl bg-[#0e0e10] border border-zinc-850 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="p-5 border-b border-zinc-900 flex items-center justify-between bg-zinc-950/50">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl">
                    <Receipt className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">
                      {editingExpense ? 'Редактирование расхода' : 'Внести расход / Загрузить чек'}
                    </h3>
                    <p className="text-xs text-zinc-400">Учет денежных затрат и отчетность по чекам</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="p-1.5 text-zinc-500 hover:text-white rounded-lg transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Form Body */}
              <form onSubmit={handleSubmitForm} className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                {/* Field 1: Category (Required, at the top) */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-300 uppercase tracking-widest block flex items-center gap-1">
                    <span>Категория затрат</span>
                    <span className="text-emerald-400">*</span>
                  </label>
                  <CustomDropdown
                    id="expense-form-category"
                    value={formCategory}
                    options={Object.entries(CATEGORY_LABELS).map(([key, item]) => ({
                      value: key as ExpenseCategory,
                      label: item.label,
                      icon: <span className="text-sm shrink-0">{item.icon}</span>,
                    }))}
                    onChange={(val) => setFormCategory(val as ExpenseCategory)}
                    size="md"
                    minMenuWidth={340}
                    className="w-full bg-zinc-950 border-zinc-800 hover:border-zinc-700 py-2.5 text-xs font-medium"
                  />
                </div>

                {/* Field 2: Amount */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-300 uppercase tracking-widest block flex items-center gap-1">
                    <span>Сумма (в бел. руб. / BYN)</span>
                    <span className="text-emerald-400">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      required
                      value={formAmount}
                      onChange={(e) => {
                        const val = e.target.value;
                        // Allow digits, single dot or comma, and optional spaces
                        if (val === '' || /^[0-9\s]*[.,]?[0-9]*$/.test(val)) {
                          setFormAmount(val);
                        }
                      }}
                      placeholder="33.50 или 33,50"
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl pl-3.5 pr-12 py-2.5 text-sm font-mono font-bold text-emerald-400 placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
                    />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 font-mono font-bold text-xs">BYN</span>
                  </div>
                </div>

                {/* Field 3: Optional Description */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      На что потрачены деньги (Описание)
                    </label>
                    <span className="text-[9px] font-mono text-zinc-500 uppercase">Необязательно</span>
                  </div>
                  <input
                    type="text"
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Например: Закупка кабеля VVG 3x2.5, Оплата заправки ГАЗель"
                    className="w-full bg-zinc-950 border border-zinc-850 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50"
                  />
                </div>

                {/* Organization Selection if multiple or explicit */}
                {organizations.length > 0 && (
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Компания / Организация
                    </label>
                    <CustomDropdown
                      id="expense-form-org"
                      value={formOrgId}
                      options={organizations.map(o => ({
                        value: o.id,
                        label: o.name,
                        icon: <Building2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />,
                      }))}
                      onChange={(val) => {
                        setFormOrgId(val);
                        const availableP = projects.filter(p => !val || p.organization_id === val);
                        if (!availableP.some(p => p.id === formProjectId)) {
                          setFormProjectId('');
                        }
                      }}
                      size="md"
                      className="w-full"
                    />
                  </div>
                )}

                {/* Payment Source Type */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Источник оплаты
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormPaymentType('personal')}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        formPaymentType === 'personal'
                          ? 'bg-purple-950/30 border-purple-500/50 text-purple-200 ring-1 ring-purple-500/30'
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <UserCheck className={`w-4 h-4 shrink-0 mt-0.5 ${formPaymentType === 'personal' ? 'text-purple-400' : 'text-zinc-500'}`} />
                      <div>
                        <span className="font-bold block text-xs">Личные деньги сотрудника</span>
                        <span className="text-[10px] text-zinc-500">Потребуется возмещение из кассы</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormPaymentType('company')}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer flex items-start gap-2.5 ${
                        formPaymentType === 'company'
                          ? 'bg-blue-950/30 border-blue-500/50 text-blue-200 ring-1 ring-blue-500/30'
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:border-zinc-700'
                      }`}
                    >
                      <Building2 className={`w-4 h-4 shrink-0 mt-0.5 ${formPaymentType === 'company' ? 'text-blue-400' : 'text-zinc-500'}`} />
                      <div>
                        <span className="font-bold block text-xs">Из бюджета компании</span>
                        <span className="text-[10px] text-zinc-500">Корпоративный счет или безнал</span>
                      </div>
                    </button>
                  </div>
                </div>

                {/* Who Spent & Date */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Кто оплатил / Заявитель
                    </label>
                    <CustomDropdown
                      id="expense-form-created-by"
                      value={formCreatedBy}
                      options={employees.map(e => ({
                        value: e.id,
                        label: `${e.full_name} (${e.role})`,
                        icon: (
                          <img 
                            src={e.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=100&q=80'} 
                            alt={e.full_name} 
                            className="w-4 h-4 rounded-full object-cover shrink-0 border border-zinc-700" 
                          />
                        ),
                      }))}
                      onChange={(val) => setFormCreatedBy(val)}
                      size="md"
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                      Дата расхода
                    </label>
                    <input
                      type="date"
                      value={formDate}
                      onChange={(e) => setFormDate(e.target.value)}
                      className="w-full bg-[#09090b] border border-zinc-800 rounded-xl px-3.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* Recurring Monthly Toggle */}
                <div className="pt-2 border-t border-zinc-900">
                  <label 
                    id="expense-recurring-toggle-label"
                    className="flex items-center gap-3 p-3 bg-zinc-950 border border-zinc-850 hover:border-emerald-500/30 rounded-xl cursor-pointer transition-all group"
                  >
                    <input
                      id="expense-recurring-checkbox"
                      type="checkbox"
                      checked={formIsRecurring}
                      onChange={(e) => setFormIsRecurring(e.target.checked)}
                      className="w-4 h-4 rounded border-zinc-700 bg-zinc-900 text-emerald-500 focus:ring-emerald-500/20 focus:ring-offset-0 cursor-pointer accent-emerald-500"
                    />
                    <div className="flex items-center gap-2.5">
                      <div className={`p-1.5 rounded-lg border transition-colors ${formIsRecurring ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' : 'bg-zinc-900 text-zinc-500 border-zinc-800'}`}>
                        <Repeat className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="text-xs font-semibold text-zinc-200 block group-hover:text-emerald-400 transition-colors">
                          Повторять каждый месяц
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono block">
                          {formIsRecurring ? 'Регулярный платеж (автоматическое повторение каждый месяц)' : 'Разовый расход'}
                        </span>
                      </div>
                    </div>
                  </label>
                </div>

                {/* Contractor / Supplier Selector */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-widest flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-amber-400" />
                      <span>Контрагент / Исполнитель</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsQuickContractorModalOpen(true)}
                      className="text-[11px] font-mono font-bold text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1 cursor-pointer transition-colors px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/20 shadow-sm"
                      title="Быстро добавить нового контрагента"
                    >
                      <Plus className="w-3 h-3" />
                      <span>+ Добавить контрагента</span>
                    </button>
                  </div>
                  <CustomDropdown
                    id="expense-form-contractor"
                    value={formContractorId}
                    options={[
                      { value: '', label: 'Без контрагента (магазин / частное лицо)', icon: <span className="text-zinc-500">🚫</span> },
                      ...activeContractors.map(c => ({
                        value: c.id,
                        label: `${c.name} (${c.type === 'customer' || c.type === 'client' ? 'Заказчик' : 'Исполнитель/Подрядчик'})`,
                        icon: <Building2 className="w-3 h-3 text-amber-400" />,
                      })),
                    ]}
                    onChange={(val) => setFormContractorId(val)}
                    size="md"
                    className="w-full"
                  />
                </div>

                {/* Allocation Mode: Single Project vs Split Multi-Project */}
                <div className="space-y-2 pt-2 border-t border-zinc-900">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-mono font-bold text-emerald-400 uppercase tracking-widest block">
                      Разнесение по сметам проектов
                    </label>
                    <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-850 p-0.5 rounded-lg text-[10px] font-mono">
                      <button
                        type="button"
                        onClick={() => setFormIsSplit(false)}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${
                          !formIsSplit ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30' : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        Один проект
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFormIsSplit(true);
                          if (formSplits.length === 0) {
                            handleAddSplitRow();
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                          formIsSplit ? 'bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30' : 'text-zinc-500 hover:text-zinc-300'
                        }`}
                      >
                        <Split className="w-3 h-3" />
                        <span>Сплит (несколько)</span>
                      </button>
                    </div>
                  </div>

                  {!formIsSplit ? (
                    /* Single project & task */
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">
                          Проект
                        </label>
                        <CustomDropdown
                          id="expense-form-project"
                          value={formProjectId}
                          options={[
                            { value: '', label: 'Без проекта (не разносить)', icon: <span className="text-zinc-500">🚫</span> },
                            ...projects.map(p => ({
                              value: p.id,
                              label: p.name,
                              icon: <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#10b981' }} />,
                            })),
                          ]}
                          onChange={(val) => {
                            setFormProjectId(val);
                            if (val) {
                              const selectedProj = projects.find(p => p.id === val);
                              if (selectedProj && selectedProj.organization_id) {
                                setFormOrgId(selectedProj.organization_id);
                              }
                            }
                          }}
                          size="md"
                          className="w-full"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">
                          Связать с задачей
                        </label>
                        <CustomDropdown
                          id="expense-form-task"
                          value={formLinkedTaskId}
                          options={[
                            { value: '', label: 'Не связывать с задачей', icon: <span className="text-zinc-500">🚫</span> },
                            ...tasks.map(t => ({
                              value: t.id,
                              label: `${t.title} [${t.status === 'done' ? 'Завершена' : 'В работе'}]`,
                              icon: <span className={`w-2 h-2 rounded-full shrink-0 ${t.status === 'done' ? 'bg-emerald-400' : 'bg-amber-400'}`} />,
                            })),
                          ]}
                          onChange={(val) => setFormLinkedTaskId(val)}
                          size="md"
                          className="w-full"
                        />
                      </div>
                    </div>
                  ) : (
                    /* Split UI: Multiple projects and amount allocations */
                    <div className="space-y-3 p-3.5 bg-zinc-950/80 border border-emerald-500/20 rounded-xl">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Split className="w-4 h-4 text-emerald-400" />
                          <span className="text-xs font-bold text-zinc-200">Распределение расхода по объектам</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleDistributeSplitsEqually}
                            className="px-2.5 py-1 text-[10px] font-mono font-bold bg-zinc-900 hover:bg-zinc-800 text-zinc-300 hover:text-white border border-zinc-800 rounded-lg transition-colors cursor-pointer"
                            title="Разделить всю сумму поровну между выбранными проектами"
                          >
                            Равномерно поровну
                          </button>
                          <button
                            type="button"
                            onClick={handleAddSplitRow}
                            className="px-2.5 py-1 text-[10px] font-mono font-bold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30 rounded-lg transition-colors cursor-pointer flex items-center gap-1"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Добавить проект</span>
                          </button>
                        </div>
                      </div>

                      {/* Summary indicators */}
                      <div className="grid grid-cols-3 gap-2 p-2 bg-black/40 border border-zinc-900 rounded-lg text-center font-mono">
                        <div>
                          <span className="text-[9px] text-zinc-500 block uppercase">Сумма расхода</span>
                          <span className="text-xs font-bold text-zinc-200">{formatCurrency(parseFloat(String(formAmount || '').replace(',', '.')) || 0)} BYN</span>
                        </div>
                        <div>
                          <span className="text-[9px] text-zinc-500 block uppercase">Распределено</span>
                          <span className="text-xs font-bold text-emerald-400">
                            {formatCurrency(formSplits.reduce((acc, s) => acc + (parseFloat(String(s.amount || '').replace(',', '.')) || 0), 0))} BYN
                          </span>
                        </div>
                        <div>
                          <span className="text-[9px] text-zinc-500 block uppercase">Остаток</span>
                          {(() => {
                            const totExp = parseFloat(String(formAmount || '').replace(',', '.')) || 0;
                            const splSum = formSplits.reduce((acc, s) => acc + (parseFloat(String(s.amount || '').replace(',', '.')) || 0), 0);
                            const diff = Math.round((totExp - splSum) * 100) / 100;
                            const isOk = Math.abs(diff) < 0.01;
                            return (
                              <span className={`text-xs font-bold ${isOk ? 'text-emerald-400' : 'text-amber-400'}`}>
                                {isOk ? '0.00 BYN ✓' : `${formatCurrency(diff)} BYN`}
                              </span>
                            );
                          })()}
                        </div>
                      </div>

                      {/* Split Rows */}
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {formSplits.map((split, index) => {
                          return (
                            <div key={index} className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 p-2.5 bg-zinc-900/60 border border-zinc-800 rounded-xl">
                              {/* Project selector */}
                              <div className="flex-1 min-w-[160px]">
                                <CustomDropdown
                                  id={`split-proj-${index}`}
                                  value={split.projectId}
                                  options={projects.map(p => ({
                                    value: p.id,
                                    label: p.name,
                                    icon: <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#10b981' }} />,
                                  }))}
                                  onChange={(val) => handleUpdateSplitRow(index, 'projectId', val)}
                                  size="sm"
                                  className="w-full"
                                />
                              </div>

                              {/* Amount input */}
                              <div className="w-full sm:w-28 relative">
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={split.amount}
                                  onChange={(e) => handleUpdateSplitRow(index, 'amount', e.target.value)}
                                  placeholder="Сумма"
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-emerald-400 font-mono font-bold focus:outline-none focus:border-emerald-500"
                                />
                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[9px] font-mono text-zinc-500 pointer-events-none">BYN</span>
                              </div>

                              {/* Percentage input */}
                              <div className="w-full sm:w-16 relative">
                                <input
                                  type="number"
                                  step="1"
                                  min="0"
                                  max="100"
                                  value={split.percentage}
                                  onChange={(e) => handleUpdateSplitRow(index, 'percentage', e.target.value)}
                                  placeholder="%"
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-300 font-mono text-center focus:outline-none focus:border-emerald-500"
                                />
                                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[9px] font-mono text-zinc-500 pointer-events-none">%</span>
                              </div>

                              {/* Note input */}
                              <div className="flex-1 min-w-[120px]">
                                <input
                                  type="text"
                                  value={split.notes}
                                  onChange={(e) => handleUpdateSplitRow(index, 'notes', e.target.value)}
                                  placeholder="Примечание к доле..."
                                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-300 placeholder-zinc-600 focus:outline-none focus:border-emerald-500"
                                />
                              </div>

                              {/* Remove button */}
                              {formSplits.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => handleRemoveSplitRow(index)}
                                  className="p-1.5 text-zinc-500 hover:text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors cursor-pointer shrink-0 self-center sm:self-auto"
                                  title="Удалить строку сплита"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Notes */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Примечания / Детали покупки
                  </label>
                  <textarea
                    rows={2}
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="Например: Номер накладной №482, куплено со скидкой 10%..."
                    className="w-full bg-zinc-950 border border-zinc-850 rounded-xl p-3 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-emerald-500/50 resize-none"
                  />
                </div>

                {/* Receipt Upload / Photos */}
                <div className="space-y-2 border-t border-zinc-900 pt-3">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Фотография чека или накладной</span>
                  </label>

                  {formReceiptUrl ? (
                    <div className="flex items-center gap-3 p-3 bg-zinc-950 border border-zinc-800 rounded-xl">
                      <img src={formReceiptUrl} alt="Чек" className="w-12 h-12 rounded-lg object-cover border border-zinc-700" />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-zinc-200 truncate">{formReceiptName || 'Прикрепленный_чек.jpg'}</p>
                        <p className="text-[10px] text-emerald-400 font-mono">Файл успешно загружен</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => { setFormReceiptUrl(''); setFormReceiptName(''); }}
                        className="p-1.5 text-rose-400 hover:bg-rose-950/40 rounded-lg transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="border-2 border-dashed border-zinc-800 hover:border-emerald-500/40 bg-zinc-950/60 p-4 rounded-xl flex flex-col items-center justify-center cursor-pointer transition-all text-center group">
                        <UploadCloud className="w-6 h-6 text-zinc-500 group-hover:text-emerald-400 transition-colors" />
                        <span className="text-xs font-semibold text-zinc-300 mt-1">Загрузить фото чека</span>
                        <span className="text-[10px] text-zinc-500 mt-0.5">JPG, PNG, PDF до 10 МБ</span>
                        <input type="file" accept="image/*,.pdf" onChange={handleFileUpload} className="hidden" />
                      </label>

                      {/* Sample Receipts quick attach */}
                      <div className="flex items-center gap-1.5 pt-1">
                        <span className="text-[10px] font-mono text-zinc-500">Примеры чеков:</span>
                        {SAMPLE_RECEIPTS.map((sample, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setFormReceiptUrl(sample.url);
                              setFormReceiptName(sample.name);
                            }}
                            className="px-2 py-1 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-[10px] text-zinc-300 rounded-lg transition-colors cursor-pointer"
                          >
                            Чек #{idx + 1}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Modal Footer Buttons */}
                <div className="pt-4 border-t border-zinc-900 flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="px-5 py-2 bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs rounded-xl shadow-[0_0_12px_rgba(16,185,129,0.3)] transition-all cursor-pointer flex items-center gap-2"
                  >
                    {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin text-black" />}
                    <span>{editingExpense ? 'Сохранить изменения' : 'Внести расход'}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 2: ALLOCATE EXPENSE TO TASK / PROJECT --- */}
      <AnimatePresence>
        {allocateModalExpense && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-[#0e0e10] border border-zinc-850 rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
                <div className="flex items-center gap-2">
                  <Link2 className="w-5 h-5 text-amber-400" />
                  <h3 className="text-base font-bold text-white">Разнести расход на проект</h3>
                </div>
                <button
                  onClick={() => setAllocateModalExpense(null)}
                  className="text-zinc-500 hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Expense info preview */}
              <div className="p-3 bg-zinc-950 border border-zinc-850 rounded-xl space-y-1">
                <p className="text-xs font-bold text-zinc-200">{allocateModalExpense.title}</p>
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-500">{allocateModalExpense.date}</span>
                  <span className="font-bold text-emerald-400">{Number(allocateModalExpense.amount).toLocaleString('ru-RU')} BYN</span>
                </div>
              </div>

              {/* Select Existing Project */}
              {projects.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-amber-400 uppercase tracking-widest block">
                    Выберите существующий проект
                  </label>
                  <CustomDropdown
                    id="allocate-project-select"
                    value={selectedProjectIdForAllocation}
                    options={[
                      { value: '', label: '-- Выберите проект --', icon: <span className="text-zinc-500">🚫</span> },
                      ...projects.map(p => ({
                        value: p.id,
                        label: p.name,
                        icon: <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color || '#f59e0b' }} />,
                      })),
                    ]}
                    onChange={(val) => {
                      setSelectedProjectIdForAllocation(val);
                      if (val) setCustomProjectName('');
                    }}
                    size="md"
                    className="w-full"
                  />
                </div>
              )}

              {/* Select Task */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Или выберите конкретную задачу из Канбана
                </label>
                <CustomDropdown
                  id="allocate-task-select"
                  value={selectedTaskIdForAllocation}
                  options={[
                    { value: '', label: '-- Выбрать задачу из списка --', icon: <span className="text-zinc-500">🚫</span> },
                    ...tasks.map(t => ({
                      value: t.id,
                      label: `${t.title} (${t.status === 'done' ? 'Выполнена' : 'В работе'})`,
                      icon: <span className={`w-2 h-2 rounded-full shrink-0 ${t.status === 'done' ? 'bg-emerald-400' : 'bg-amber-400'}`} />,
                    })),
                  ]}
                  onChange={(val) => {
                    setSelectedTaskIdForAllocation(val);
                    if (val) setCustomProjectName('');
                  }}
                  size="md"
                  className="w-full"
                />
              </div>

              <div className="text-center text-[10px] font-mono text-zinc-600">ИЛИ СВОЙ ВАРИАНТ</div>

              {/* Enter Custom Project Name */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                  Введите название проекта вручную
                </label>
                <input
                  type="text"
                  value={customProjectName}
                  onChange={(e) => {
                    setCustomProjectName(e.target.value);
                    if (e.target.value) {
                      setSelectedTaskIdForAllocation('');
                      setSelectedProjectIdForAllocation('');
                    }
                  }}
                  placeholder="Например: Ремонт офиса на Маяковской"
                  className="w-full bg-zinc-950 border border-zinc-850 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500/50"
                />
              </div>

              {/* Buttons */}
              <div className="pt-3 border-t border-zinc-900 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setAllocateModalExpense(null)}
                  className="px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={handleSaveAllocation}
                  className="px-5 py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-xl shadow-[0_0_12px_rgba(245,158,11,0.3)] transition-all cursor-pointer"
                >
                  Привязать и разнести
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- MODAL 3: RECEIPT IMAGE LIGHTBOX --- */}
      <AnimatePresence>
        {previewReceiptUrl && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/90 backdrop-blur-lg">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="relative max-w-3xl max-h-[90vh] bg-zinc-950 border border-zinc-800 rounded-2xl overflow-hidden shadow-2xl p-2 flex flex-col"
            >
              <button
                onClick={() => setPreviewReceiptUrl(null)}
                className="absolute right-4 top-4 p-2 bg-black/60 hover:bg-black border border-zinc-700 text-zinc-200 hover:text-white rounded-xl transition-colors cursor-pointer z-10"
              >
                <X className="w-5 h-5" />
              </button>
              <div className="overflow-auto p-2 flex items-center justify-center">
                <img 
                  src={previewReceiptUrl} 
                  alt="Просмотр чека" 
                  className="max-h-[80vh] w-auto object-contain rounded-xl border border-zinc-900" 
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      {/* --- MODAL 4: AI ANALYSIS MODAL --- */}
      <AnimatePresence>
        {isAiAnalysisOpen && (
          <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="bg-[#0f0f11] border border-purple-500/30 rounded-2xl p-6 max-w-3xl w-full max-h-[85vh] flex flex-col shadow-2xl relative"
            >
              <div className="flex items-center justify-between border-b border-zinc-800 pb-4 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-purple-500/10 border border-purple-500/20 text-purple-400 rounded-xl">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-white">ИИ-Аудит и Анализ Эффективности Расходов</h3>
                    <p className="text-[11px] text-zinc-400">Оценка перерасхода бюджетов по проектам и рекомендации (Gemini AI)</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAiAnalysisOpen(false)}
                  className="p-1.5 text-zinc-500 hover:text-zinc-200 bg-zinc-900 hover:bg-zinc-800 rounded-lg border border-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto pr-2 space-y-4 text-xs leading-relaxed text-zinc-300">
                {isAiLoading ? (
                  <div className="py-16 flex flex-col items-center justify-center gap-3 text-center">
                    <Sparkles className="w-8 h-8 text-purple-400 animate-spin" />
                    <p className="font-mono text-purple-300 font-bold">ИИ проводит сопоставление смет и счетов по проектам...</p>
                    <p className="text-[10px] text-zinc-500">Анализируются категории, лимиты и неразнесенные чеки</p>
                  </div>
                ) : (
                  <div className="prose prose-invert prose-purple max-w-none text-zinc-300 space-y-3">
                    <Markdown>{aiAnalysisResult || 'Нет данных'}</Markdown>
                  </div>
                )}
              </div>

              <div className="border-t border-zinc-800 pt-4 mt-4 flex items-center justify-between flex-wrap gap-2">
                <span className="text-[10px] font-mono text-zinc-500">
                  Анализ выполнен на основе зафиксированных расходов
                </span>
                <button
                  type="button"
                  onClick={() => setIsAiAnalysisOpen(false)}
                  className="px-5 py-2 bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs rounded-xl shadow-[0_0_12px_rgba(168,85,247,0.3)] transition-all cursor-pointer"
                >
                  Понятно, закрыть
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* --- QUICK ADD CONTRACTOR MODAL --- */}
      <AnimatePresence>
        {isQuickContractorModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="w-full max-w-sm bg-[#0e0e10] border border-zinc-800 rounded-2xl shadow-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-zinc-900 pb-3">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-amber-400" />
                  <div>
                    <h3 className="text-sm font-bold text-white">Добавить контрагента</h3>
                    <p className="text-[10px] font-mono text-zinc-500">Быстрое сохранение в справочник</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsQuickContractorModalOpen(false)}
                  className="p-1 text-zinc-500 hover:text-white rounded-lg hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleQuickCreateContractor} className="space-y-3.5">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Наименование *
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    placeholder="Например: ООО СпецСтрой или ИП Иванов"
                    value={quickContractorName}
                    onChange={(e) => setQuickContractorName(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-mono font-bold text-zinc-400 uppercase tracking-widest block">
                    Тип контрагента *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickContractorType('subcontractor')}
                      className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        quickContractorType === 'subcontractor' || quickContractorType === 'supplier'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/50 font-bold shadow-sm'
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span>🛠️</span>
                      <span>Исполнитель / Подрядчик</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickContractorType('customer')}
                      className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        quickContractorType === 'customer' || quickContractorType === 'client'
                          ? 'bg-blue-500/20 text-blue-300 border-blue-500/50 font-bold shadow-sm'
                          : 'bg-zinc-950 border-zinc-850 text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <span>🏢</span>
                      <span>Заказчик</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">
                      Телефон (опция)
                    </label>
                    <input
                      type="text"
                      placeholder="+375 29 123-45-67"
                      value={quickContractorPhone}
                      onChange={(e) => setQuickContractorPhone(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">
                      УНП / ИНН (опция)
                    </label>
                    <input
                      type="text"
                      placeholder="123456789"
                      value={quickContractorInn}
                      onChange={(e) => setQuickContractorInn(e.target.value)}
                      className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500"
                    />
                  </div>
                </div>

                <div className="space-y-1 pt-1">
                  <label className="text-[10px] font-mono text-zinc-400 uppercase tracking-widest block">
                    Примечания (опция)
                  </label>
                  <input
                    type="text"
                    placeholder="Реквизиты, условия, заметки..."
                    value={quickContractorNotes}
                    onChange={(e) => setQuickContractorNotes(e.target.value)}
                    className="w-full bg-zinc-950 border border-zinc-800 rounded-xl px-2.5 py-1.5 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-amber-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-900">
                  <button
                    type="button"
                    onClick={() => setIsQuickContractorModalOpen(false)}
                    className="px-3.5 py-2 bg-zinc-900 hover:bg-zinc-800 text-zinc-400 text-xs rounded-xl transition-colors cursor-pointer"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={isQuickContractorSubmitting}
                    className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-xl transition-all cursor-pointer disabled:opacity-50 flex items-center gap-1.5 shadow-md shadow-amber-500/20"
                  >
                    {isQuickContractorSubmitting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    <span>Сохранить и выбрать</span>
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export { ExpensesList } from './ExpensesList';
