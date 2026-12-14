import React, { useState, useEffect } from 'react';
import { 
  X, ExternalLink, Download, FileText, Globe, Copy, Check, Sparkles, 
  Table, ZoomIn, ZoomOut, RotateCcw, RotateCw, Search, Eye, Edit3, Save, FileSpreadsheet, 
  Image as ImageIcon, BookOpen, ChevronLeft, ChevronRight, Layers 
} from 'lucide-react';
import Markdown from 'react-markdown';
import * as XLSX from 'xlsx';
import { getSafeViewerUrl } from './DocumentViewerModal';
import { getAccessibleDocumentUrl, downloadDocumentReliably, forceDownloadAnyFile, createRotatedImageBlob, createRotatedImageDataUrl } from '../lib/supabase';

interface FilePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  file: {
    name: string;
    url: string;
    size?: string;
    content?: string;
    markdown?: string;
    file_type?: string;
  } | null;
  onSendToAi?: (fileName: string, content: string) => void;
  onUpdateMarkdown?: (newMarkdown: string) => void;
}

export default function FilePreviewModal({
  isOpen,
  onClose,
  file,
  onSendToAi,
  onUpdateMarkdown
}: FilePreviewModalProps) {
  const [activeTab, setActiveTab] = useState<'preview' | 'excel' | 'markdown' | 'raw'>('preview');
  const [copied, setCopied] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [rotation, setRotation] = useState<number>(0);
  const [isSavingRotated, setIsSavingRotated] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [imgLoadError, setImgLoadError] = useState(false);

  // Excel state
  const [excelSheets, setExcelSheets] = useState<{ [sheetName: string]: any[][] }>({});
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [currentSheet, setCurrentSheet] = useState<string>('');
  const [excelSearchQuery, setExcelSearchQuery] = useState('');
  const [isExcelLoading, setIsExcelLoading] = useState(false);
  const [excelError, setExcelError] = useState<string | null>(null);

  // Markdown editing state
  const [markdownText, setMarkdownText] = useState('');
  const [isEditingMarkdown, setIsEditingMarkdown] = useState(false);
  const [savedMarkdownNotice, setSavedMarkdownNotice] = useState(false);
  const [safeUrl, setSafeUrl] = useState<string>('');

  useEffect(() => {
    let isCancelled = false;
    let createdBlob = '';

    if (!isOpen || !file?.url) {
      setSafeUrl('');
      setRotation(0);
      return;
    }

    setRotation(0);

    const prepareSafeUrl = async () => {
      try {
        const accessibleUrl = await getAccessibleDocumentUrl(file.url);
        if (isCancelled) return;
        const safe = getSafeViewerUrl(accessibleUrl);
        if (safe.startsWith('blob:')) {
          createdBlob = safe;
        }
        setSafeUrl(safe);
      } catch (_) {
        if (!isCancelled) setSafeUrl(getSafeViewerUrl(file.url));
      }
    };

    prepareSafeUrl();

    return () => {
      isCancelled = true;
      if (createdBlob && createdBlob.startsWith('blob:')) {
        URL.revokeObjectURL(createdBlob);
      }
    };
  }, [isOpen, file?.url]);

  useEffect(() => {
    if (file) {
      setZoomLevel(100);
      setExcelError(null);
      setImgLoadError(false);
      
      const initialMarkdown = file.markdown || (file.content ? `### Заметки к файлу "${file.name}"\n\n${file.content.slice(0, 300)}...` : `# Документ: ${file.name}\n\n*Дата добавления:* ${new Date().toLocaleDateString('ru-RU')}\n*Размер:* ${file.size || 'Неизвестен'}`);
      setMarkdownText(initialMarkdown);

      // Check if Excel or CSV file
      const isExcelOrCsv = /\.(xlsx|xls|csv|tsv)(\?.*)?$/i.test(file.name);
      if (isExcelOrCsv) {
        setActiveTab('excel');
        parseExcelFile(file);
      } else if (/\.(md|markdown)(\?.*)?$/i.test(file.name)) {
        setActiveTab('markdown');
      } else {
        setActiveTab('preview');
      }
    }
  }, [file]);

  if (!isOpen || !file) return null;

  const isGoogleDoc = file.url.includes('docs.google.com');
  const isImage = /\.(jpg|jpeg|png|gif|webp|svg|bmp|ico)(\?.*)?$/i.test(file.name) || file.url.startsWith('data:image');
  const isPdf = /\.pdf(\?.*)?$/i.test(file.name) || file.url.includes('.pdf') || file.url.startsWith('data:application/pdf') || (file.file_type && file.file_type.toLowerCase() === 'pdf');
  const isExcelOrCsv = /\.(xlsx|xls|csv|tsv)(\?.*)?$/i.test(file.name) || ['xlsx', 'xls', 'csv'].includes(file.file_type || '');
  const isOfficeDoc = /\.(docx?|pptx?)(\?.*)?$/i.test(file.name) || ['doc', 'docx', 'ppt', 'pptx'].includes(file.file_type || '');

  const openInNewTab = async (targetUrl: string) => {
    if (!targetUrl) return;
    try {
      const accessibleUrl = await getAccessibleDocumentUrl(targetUrl);
      if (accessibleUrl.startsWith('data:')) {
        const parts = accessibleUrl.split(';base64,');
        const contentType = parts[0].replace('data:', '');
        const byteCharacters = atob(parts[1]);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: contentType });
        const blobUrl = URL.createObjectURL(blob);
        window.open(blobUrl, '_blank');
      } else {
        const tg = (window as any).Telegram?.WebApp;
        if (tg && typeof tg.openLink === 'function' && accessibleUrl.startsWith('http')) {
          tg.openLink(accessibleUrl);
        } else {
          window.open(accessibleUrl, '_blank');
        }
      }
    } catch (_) {
      window.open(targetUrl, '_blank');
    }
  };

  const handleSaveRotatedImage = async () => {
    const targetUrl = safeUrl || file.url;
    if (!targetUrl || rotation === 0) return;

    setIsSavingRotated(true);
    try {
      const rotatedDataUrl = await createRotatedImageDataUrl(targetUrl, rotation);
      if (rotatedDataUrl) {
        file.url = rotatedDataUrl;
        setSafeUrl(rotatedDataUrl);
        setRotation(0);
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 2500);
      }
    } catch (e) {
      console.error('Error saving rotated image:', e);
    } finally {
      setIsSavingRotated(false);
    }
  };

  const handleDownloadRotatedImage = async () => {
    const targetUrl = safeUrl || file.url;
    if (!targetUrl) return;

    if (rotation === 0) {
      await forceDownloadAnyFile(targetUrl, file.name);
      return;
    }

    try {
      const blob = await createRotatedImageBlob(targetUrl, rotation);
      if (blob) {
        const rotatedBlobUrl = URL.createObjectURL(blob);
        const ext = file.name.includes('.') ? file.name.split('.').pop() : 'png';
        const base = file.name.includes('.') ? file.name.slice(0, file.name.lastIndexOf('.')) : file.name;
        const rotatedName = `${base || 'image'}_rotated_${rotation}deg.${ext || 'png'}`;
        await forceDownloadAnyFile(rotatedBlobUrl, rotatedName);
        setTimeout(() => URL.revokeObjectURL(rotatedBlobUrl), 3000);
      } else {
        await forceDownloadAnyFile(targetUrl, file.name);
      }
    } catch (e) {
      console.error('Error downloading rotated image:', e);
      await forceDownloadAnyFile(targetUrl, file.name);
    }
  };

  // Parse Excel / CSV File
  async function parseExcelFile(fileData: { name: string; url: string; content?: string }) {
    setIsExcelLoading(true);
    setExcelError(null);
    try {
      if (fileData.content && fileData.name.toLowerCase().endsWith('.csv')) {
        const workbook = XLSX.read(fileData.content, { type: 'string' });
        processWorkbook(workbook);
      } else if (fileData.url && fileData.url !== '#') {
        const accessibleUrl = await getAccessibleDocumentUrl(fileData.url);
        const response = await fetch(accessibleUrl);
        const arrayBuffer = await response.arrayBuffer();
        const workbook = XLSX.read(arrayBuffer, { type: 'array' });
        processWorkbook(workbook);
      } else if (fileData.content) {
        const workbook = XLSX.read(fileData.content, { type: 'string' });
        processWorkbook(workbook);
      } else {
        // Fallback mockup table if no raw data available
        setSheetNames(['Лист1']);
        setCurrentSheet('Лист1');
        setExcelSheets({
          'Лист1': [
            ['№', 'Наименование', 'Категория', 'Сумма (руб)', 'Статус'],
            [1, 'Закупка материалов', 'Материалы', 45000, 'Оплачено'],
            [2, 'Аренда оборудования', 'Оборудование', 12000, 'В обработке'],
            [3, 'Транспортные расходы', 'Логистика', 8500, 'Согласовано']
          ]
        });
      }
    } catch (err: any) {
      console.warn("Excel parse error:", err);
      setExcelError("Не удалось распарсить Excel напрямую. Вы можете открыть файл по ссылке.");
    } finally {
      setIsExcelLoading(false);
    }
  }

  function processWorkbook(workbook: XLSX.WorkBook) {
    const sheetsMap: { [sheetName: string]: any[][] } = {};
    workbook.SheetNames.forEach(name => {
      const sheet = workbook.Sheets[name];
      const jsonRows: any[][] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
      sheetsMap[name] = jsonRows;
    });
    setSheetNames(workbook.SheetNames);
    if (workbook.SheetNames.length > 0) {
      setCurrentSheet(workbook.SheetNames[0]);
    }
    setExcelSheets(sheetsMap);
  }

  const handleCopyContent = () => {
    const textToCopy = file.content || markdownText || file.url;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSaveMarkdown = () => {
    if (onUpdateMarkdown) {
      onUpdateMarkdown(markdownText);
    }
    setIsEditingMarkdown(false);
    setSavedMarkdownNotice(true);
    setTimeout(() => setSavedMarkdownNotice(false), 2500);
  };

  // Current sheet data filtered
  const rawSheetData = excelSheets[currentSheet] || [];
  const headerRow = rawSheetData[0] || [];
  const bodyRows = rawSheetData.slice(1);

  const filteredBodyRows = bodyRows.filter(row => {
    if (!excelSearchQuery.trim()) return true;
    return row.some(cell => String(cell || '').toLowerCase().includes(excelSearchQuery.toLowerCase()));
  });

  return (
    <div id="file-preview-modal-overlay" className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-fade-in">
      <div className="bg-[#0b0b0e] border border-zinc-800 w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden text-zinc-100 relative">
        
        {/* Header Bar */}
        <div className="px-5 py-3.5 border-b border-zinc-850 bg-zinc-950/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 rounded-xl text-emerald-400 shrink-0">
              {isExcelOrCsv ? (
                <FileSpreadsheet className="w-5 h-5 text-emerald-400" />
              ) : isGoogleDoc ? (
                <Globe className="w-5 h-5 text-blue-400" />
              ) : isImage ? (
                <ImageIcon className="w-5 h-5 text-purple-400" />
              ) : (
                <FileText className="w-5 h-5 text-emerald-400" />
              )}
            </div>
            <div className="truncate">
              <h3 className="text-sm font-bold font-display text-zinc-100 truncate">{file.name}</h3>
              <p className="text-[10px] text-zinc-500 font-mono flex items-center gap-2">
                <span>{file.size || 'Файл документации'}</span>
                <span>•</span>
                <span className="text-emerald-400/80">
                  {isExcelOrCsv ? 'Таблица Excel / CSV' : isImage ? 'Изображение' : isGoogleDoc ? 'Google Doc' : 'Документ'}
                </span>
              </p>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 bg-zinc-900/80 p-1 rounded-xl border border-zinc-800 shrink-0 self-start sm:self-auto overflow-x-auto">
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'preview' ? 'bg-emerald-600 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Просмотр</span>
            </button>

            {isExcelOrCsv && (
              <button
                type="button"
                onClick={() => setActiveTab('excel')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'excel' ? 'bg-emerald-600 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Таблица Excel</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('markdown')}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 cursor-pointer ${
                activeTab === 'markdown' ? 'bg-emerald-600 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Markdown & ТЗ</span>
            </button>

            {file.content && (
              <button
                type="button"
                onClick={() => setActiveTab('raw')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition-all flex items-center gap-1.5 cursor-pointer ${
                  activeTab === 'raw' ? 'bg-emerald-600 text-black font-bold shadow' : 'text-zinc-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Исходный текст</span>
              </button>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            {(file.content || markdownText) && onSendToAi && (
              <button
                type="button"
                onClick={() => {
                  onSendToAi(file.name, markdownText || file.content || '');
                  onClose();
                }}
                className="px-3 py-1.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-mono font-bold rounded-xl transition-all flex items-center gap-1.5 shadow-[0_0_12px_rgba(168,85,247,0.3)] cursor-pointer"
                title="Отправить содержимое файла ИИ-ассистенту Charli"
              >
                <Sparkles className="w-3.5 h-3.5 text-purple-200" />
                <span className="hidden md:inline">Анализ ИИ</span>
              </button>
            )}

            {file.url && file.url !== '#' && (
              <button
                type="button"
                onClick={() => isImage && rotation !== 0 ? handleDownloadRotatedImage() : forceDownloadAnyFile(safeUrl || file.url, file.name)}
                className="px-2.5 py-1.5 bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30 rounded-xl transition-all text-xs font-mono flex items-center gap-1.5 cursor-pointer shadow-sm"
                title={isImage && rotation !== 0 ? "Скачать повернутое изображение" : "Скачать документ"}
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isImage && rotation !== 0 ? 'Скачать пов.' : 'Скачать'}</span>
              </button>
            )}

            {file.url && file.url !== '#' && (
              <button
                type="button"
                onClick={() => openInNewTab(file.url)}
                className="px-2.5 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white rounded-xl transition-all text-xs font-mono flex items-center gap-1.5 cursor-pointer"
                title="Открыть в новой вкладке"
              >
                <ExternalLink className="w-3.5 h-3.5 text-zinc-400" />
                <span className="hidden sm:inline">В новой вкладке</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white rounded-xl transition-all cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="flex-1 overflow-auto p-4 sm:p-6 bg-[#050507] flex flex-col min-h-[380px]">
          
          {/* TAB 1: GENERAL PREVIEW */}
          {activeTab === 'preview' && (
            <div className="w-full h-full flex flex-col items-center justify-center flex-1">
              {isGoogleDoc ? (
                <div className="w-full h-full flex flex-col items-center justify-center text-center p-8 space-y-4 max-w-md">
                  <div className="w-16 h-16 bg-blue-500/10 border border-blue-500/30 rounded-2xl flex items-center justify-center text-blue-400 shadow-[0_0_20px_rgba(59,130,246,0.2)]">
                    <Globe className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-zinc-100">Интегрированный Google Doc</h4>
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      Документ доступен для онлайн-редактирования участниками с доступом.
                    </p>
                  </div>
                  <a
                    href={file.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold text-xs rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Открыть в Google Docs</span>
                    <ExternalLink className="w-4 h-4" />
                  </a>
                </div>
              ) : isImage && !imgLoadError ? (
                <div className="w-full h-full flex flex-col items-center justify-center space-y-3">
                  {/* Image & Rotation Controls */}
                  <div className="flex items-center gap-2 p-1.5 bg-zinc-900/90 border border-zinc-800 rounded-xl mb-2 flex-wrap justify-center">
                    <button
                      type="button"
                      onClick={() => setZoomLevel(prev => Math.max(30, prev - 25))}
                      className="p-1.5 hover:bg-zinc-800 text-zinc-300 rounded-lg cursor-pointer"
                      title="Уменьшить"
                    >
                      <ZoomOut className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-mono text-emerald-400 px-2 min-w-[50px] text-center">{zoomLevel}%</span>
                    <button
                      type="button"
                      onClick={() => setZoomLevel(prev => Math.min(300, prev + 25))}
                      className="p-1.5 hover:bg-zinc-800 text-zinc-300 rounded-lg cursor-pointer"
                      title="Увеличить"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => { setZoomLevel(100); setRotation(0); }}
                      className="p-1.5 hover:bg-zinc-800 text-zinc-400 hover:text-white rounded-lg cursor-pointer"
                      title="Сбросить масштаб и поворот"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>

                    <div className="h-4 w-px bg-zinc-800 mx-1 hidden sm:block" />

                    <button
                      type="button"
                      onClick={() => setRotation(prev => (prev + 90) % 360)}
                      className="px-2 py-1.5 hover:bg-zinc-800 text-emerald-400 hover:text-emerald-300 rounded-lg cursor-pointer flex items-center gap-1.5 text-xs font-mono font-bold"
                      title="Повернуть на 90° по часовой стрелке"
                    >
                      <RotateCw className="w-4 h-4" />
                      <span>Повернуть {rotation !== 0 ? `(${rotation}°)` : ''}</span>
                    </button>

                    {rotation !== 0 && (
                      <button
                        type="button"
                        onClick={handleSaveRotatedImage}
                        disabled={isSavingRotated}
                        className="px-2.5 py-1.5 bg-emerald-600/25 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/35 rounded-lg cursor-pointer flex items-center gap-1.5 text-xs font-mono font-bold shadow-sm transition"
                        title="Применить поворот к изображению"
                      >
                        {savedSuccess ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Поворот сохранен</span>
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5 text-emerald-400" />
                            <span>{isSavingRotated ? 'Сохранение...' : 'Сохранить поворот'}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  <div className="overflow-auto max-h-[60vh] max-w-full flex items-center justify-center p-2 rounded-xl bg-zinc-950/60 border border-zinc-900">
                    <img
                      src={safeUrl || file.url}
                      alt={file.name}
                      onError={() => setImgLoadError(true)}
                      style={{ 
                        width: `${zoomLevel}%`,
                        transform: `rotate(${rotation}deg)`,
                        transition: 'transform 0.25s ease-in-out'
                      }}
                      className="max-h-[60vh] object-contain rounded-lg shadow-2xl"
                    />
                  </div>
                </div>
              ) : isImage && imgLoadError ? (
                /* Fallback Image Card */
                <div className="text-center p-8 space-y-4 max-w-md my-auto">
                  <div className="w-16 h-16 bg-emerald-500/10 border border-emerald-500/30 rounded-2xl mx-auto flex items-center justify-center text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
                    <ImageIcon className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-sm font-bold text-zinc-100">{file.name}</h4>
                    <p className="text-xs font-mono text-emerald-400/80">{file.size || 'Вложенный файл'}</p>
                    <p className="text-xs text-zinc-400 leading-relaxed pt-2">
                      Файл прикреплен локально. Если нужно пересмотреть его в ИИ, выберите <strong className="text-purple-400">«Анализ ИИ»</strong> или откройте через панель <strong className="text-emerald-400">«Markdown & ТЗ»</strong>.
                    </p>
                  </div>
                </div>
              ) : isPdf ? (
                <div className="w-full h-full min-h-[60vh] flex flex-col rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
                  <div className="bg-zinc-900 px-4 py-2 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-400 shrink-0">
                    <span className="font-mono flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-emerald-400" /> Просмотрщик PDF
                    </span>
                    <button
                      type="button"
                      onClick={() => openInNewTab(safeUrl || file.url)}
                      className="text-emerald-400 hover:underline font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <span>Скачать / Открыть в новой вкладке</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <div className="flex-1 w-full h-[58vh] relative bg-zinc-950">
                    <object
                      data={safeUrl || file.url}
                      type="application/pdf"
                      className="w-full h-full border-0"
                    >
                      <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                        <FileText className="w-12 h-12 text-emerald-400" />
                        <p className="text-zinc-300 text-sm max-w-md">
                          Встроенный просмотр заблокирован браузером.
                        </p>
                        <button
                          type="button"
                          onClick={() => downloadDocumentReliably(safeUrl || file.url, file.name)}
                          className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-mono font-bold rounded-xl transition shadow-lg flex items-center gap-2 cursor-pointer"
                        >
                          <Download className="w-4 h-4" />
                          <span>Открыть / Скачать документ</span>
                        </button>
                      </div>
                    </object>
                  </div>
                </div>
              ) : (isOfficeDoc && file.url.startsWith('http')) ? (
                <div className="w-full h-full min-h-[60vh] flex flex-col rounded-xl overflow-hidden bg-zinc-950 border border-zinc-800">
                  <div className="bg-zinc-900 px-4 py-2 border-b border-zinc-800 flex items-center justify-between text-xs text-zinc-400 shrink-0">
                    <span className="font-mono flex items-center gap-1.5">
                      <FileText className="w-4 h-4 text-blue-400" /> Google Docs Cloud Viewer
                    </span>
                    <button
                      type="button"
                      onClick={() => openInNewTab(file.url)}
                      className="text-emerald-400 hover:underline font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                    >
                      <span>Прямая ссылка</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  </div>
                  <iframe
                    src={`https://docs.google.com/gview?url=${encodeURIComponent(file.url)}&embedded=true`}
                    title={file.name}
                    className="w-full h-[58vh] border-0 bg-white"
                  />
                </div>
              ) : (
                /* Fallback preview */
                <div className="text-center p-8 space-y-4 max-w-lg my-auto">
                  <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl w-16 h-16 mx-auto flex items-center justify-center text-emerald-400">
                    <FileText className="w-8 h-8" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-zinc-200">{file.name}</h4>
                    <p className="text-xs text-zinc-500 mt-1">
                      Вы можете переключиться во вкладку <strong className="text-emerald-400">«Markdown & ТЗ»</strong> для чтения описания или скачать оригинальный файл.
                    </p>
                  </div>
                  {file.url && file.url !== '#' && (
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-2">
                      <button
                        type="button"
                        onClick={() => downloadDocumentReliably(safeUrl || file.url, file.name)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-mono font-bold rounded-xl transition-all cursor-pointer shadow-lg"
                      >
                        <Download className="w-4 h-4" />
                        <span>Скачать файл</span>
                      </button>
                      {!file.url.startsWith('data:') && (
                        <button
                          type="button"
                          onClick={() => openInNewTab(file.url)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-zinc-800 hover:bg-zinc-750 text-zinc-200 text-xs font-mono rounded-xl border border-zinc-700 transition-all cursor-pointer"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Открыть ссылку</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: EXCEL / CSV INTERACTIVE SPREADSHEET */}
          {activeTab === 'excel' && (
            <div className="w-full h-full flex flex-col space-y-3 flex-1">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-zinc-950 p-3 rounded-xl border border-zinc-850">
                {/* Sheet Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span className="text-[10px] font-mono text-zinc-500 uppercase mr-1 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-emerald-400" /> Листы:
                  </span>
                  {sheetNames.map(sheetName => (
                    <button
                      key={sheetName}
                      type="button"
                      onClick={() => setCurrentSheet(sheetName)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono transition-all cursor-pointer ${
                        currentSheet === sheetName
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                          : 'bg-zinc-900 hover:bg-zinc-850 text-zinc-400 border border-zinc-800'
                      }`}
                    >
                      {sheetName}
                    </button>
                  ))}
                </div>

                {/* Search in Excel */}
                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={excelSearchQuery}
                    onChange={(e) => setExcelSearchQuery(e.target.value)}
                    placeholder="Поиск по ячейкам..."
                    className="w-full pl-8 pr-3 py-1.5 bg-zinc-900 border border-zinc-800 focus:border-emerald-500/50 rounded-xl text-xs text-zinc-200 placeholder-zinc-600 focus:outline-none"
                  />
                  <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
                </div>
              </div>

              {isExcelLoading ? (
                <div className="py-16 text-center text-zinc-400 space-y-2 font-mono text-xs">
                  <div className="w-6 h-6 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                  <p>Загрузка и парсинг таблицы Excel...</p>
                </div>
              ) : excelError ? (
                <div className="p-6 bg-rose-950/20 border border-rose-500/30 rounded-xl text-rose-300 text-xs font-mono text-center space-y-2">
                  <p>{excelError}</p>
                </div>
              ) : (
                <div className="flex-1 overflow-auto border border-zinc-800 rounded-xl bg-zinc-950 max-h-[55vh]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-zinc-900 sticky top-0 border-b border-zinc-800 text-zinc-300 font-mono text-[11px]">
                      <tr>
                        {headerRow.map((col: any, idx: number) => (
                          <th key={idx} className="p-3 font-semibold border-r border-zinc-800/60 last:border-r-0 whitespace-nowrap bg-zinc-900">
                            {String(col || `Столбец ${idx + 1}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900 text-zinc-300">
                      {filteredBodyRows.length > 0 ? (
                        filteredBodyRows.map((row, rIdx) => (
                          <tr key={rIdx} className="hover:bg-emerald-500/5 transition-colors font-mono text-[11px]">
                            {headerRow.map((_, cIdx) => (
                              <td key={cIdx} className="p-3 border-r border-zinc-900/60 last:border-r-0 whitespace-nowrap">
                                {String(row[cIdx] ?? '')}
                              </td>
                            ))}
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={headerRow.length || 1} className="p-8 text-center text-zinc-500 font-mono">
                            {excelSearchQuery ? 'Записи не найдены по вашему запросу' : 'Данные в листе отсутствуют'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: MARKDOWN & DOCUMENT SPECIFICATIONS */}
          {activeTab === 'markdown' && (
            <div className="w-full h-full flex flex-col space-y-3 flex-1">
              <div className="flex items-center justify-between bg-zinc-950 p-2.5 rounded-xl border border-zinc-850">
                <span className="text-[10px] font-mono text-zinc-400 uppercase tracking-wider flex items-center gap-1.5 font-bold">
                  <BookOpen className="w-3.5 h-3.5 text-emerald-400" /> Маркдаун-описание и ТЗ
                </span>

                <div className="flex items-center gap-2">
                  {savedMarkdownNotice && (
                    <span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1 animate-fade-in">
                      <Check className="w-3 h-3" /> Сохранено!
                    </span>
                  )}

                  {isEditingMarkdown ? (
                    <button
                      type="button"
                      onClick={handleSaveMarkdown}
                      className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-black text-xs font-mono font-bold rounded-lg transition-all flex items-center gap-1 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Сохранить ТЗ</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditingMarkdown(true)}
                      className="px-3 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-lg text-xs font-mono flex items-center gap-1 transition-all cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Редактировать Markdown</span>
                    </button>
                  )}
                </div>
              </div>

              {isEditingMarkdown ? (
                <textarea
                  value={markdownText}
                  onChange={(e) => setMarkdownText(e.target.value)}
                  placeholder="Введите структурированное описание в формате Markdown..."
                  className="w-full flex-1 min-h-[300px] p-4 bg-zinc-950 border border-emerald-500/40 rounded-xl text-xs font-mono text-zinc-200 focus:outline-none leading-relaxed selection:bg-emerald-500 selection:text-black"
                />
              ) : (
                <div className="w-full flex-1 p-5 bg-zinc-950 border border-zinc-850 rounded-xl text-xs text-zinc-200 overflow-auto max-h-[55vh] leading-relaxed markdown-body">
                  <Markdown>{markdownText}</Markdown>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: RAW TEXT / CODE */}
          {activeTab === 'raw' && (
            <div className="w-full h-full flex flex-col space-y-2 flex-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-zinc-500 uppercase">Исходный текст документа:</span>
                <button
                  type="button"
                  onClick={handleCopyContent}
                  className="px-2.5 py-1 bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 rounded-lg text-xs font-mono flex items-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Скопировано!' : 'Скопировать весь текст'}</span>
                </button>
              </div>
              <pre className="w-full flex-1 p-4 bg-zinc-950 border border-zinc-900 rounded-xl text-xs font-mono text-zinc-300 overflow-auto whitespace-pre-wrap leading-relaxed max-h-[55vh] selection:bg-emerald-500 selection:text-black">
                {file.content}
              </pre>
            </div>
          )}

        </div>

        {/* Footer Bar */}
        <div className="px-5 py-3 border-t border-zinc-850 bg-zinc-950 flex items-center justify-between text-xs text-zinc-500 font-mono shrink-0">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span>CYBER-CORE Document Vault Engine v2.0</span>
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
    </div>
  );
}
