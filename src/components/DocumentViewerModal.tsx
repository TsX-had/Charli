import React, { useState, useEffect } from 'react';
import { 
  X, ExternalLink, Download, FileText, Globe, ZoomIn, ZoomOut, 
  RotateCcw, RotateCw, Save, Sparkles, AlertCircle, Copy, Check, FileSpreadsheet,
  Image as ImageIcon, BookOpen, Layers, Search
} from 'lucide-react';
import Markdown from 'react-markdown';
import * as XLSX from 'xlsx';
import { getAccessibleDocumentUrl, downloadDocumentReliably, forceDownloadAnyFile, createRotatedImageBlob, createRotatedImageDataUrl } from '../lib/supabase';

// Helper to convert base64 to Blob URL (bypasses Chrome iframe blocked error: "Эта страница была заблокирована браузером Chrome")
export const getSafeViewerUrl = (rawUrl: string): string => {
  if (!rawUrl) return '';
  
  if (rawUrl.startsWith('data:')) {
    try {
      const parts = rawUrl.split(';base64,');
      const contentType = parts[0].replace('data:', '') || 'application/octet-stream';
      const base64Content = parts[1] || '';
      const raw = window.atob(base64Content);
      const rawLength = raw.length;
      const uInt8Array = new Uint8Array(rawLength);

      for (let i = 0; i < rawLength; ++i) {
        uInt8Array[i] = raw.charCodeAt(i);
      }

      const blob = new Blob([uInt8Array], { type: contentType });
      return URL.createObjectURL(blob);
    } catch (e) {
      console.error('Error converting base64 to Blob URL:', e);
      return rawUrl;
    }
  }
  return rawUrl;
};

// Standalone renderer for direct embedding
export const DocumentPreviewRenderer = ({ 
  url, 
  fileType, 
  title 
}: { 
  url: string; 
  fileType?: string; 
  title?: string 
}) => {
  const [blobUrl, setBlobUrl] = useState<string>('');

  useEffect(() => {
    let isCancelled = false;
    let createdBlob = '';

    const prepareSafeUrl = async () => {
      if (!url) {
        setBlobUrl('');
        return;
      }
      try {
        const accessibleUrl = await getAccessibleDocumentUrl(url);
        if (isCancelled) return;
        const safe = getSafeViewerUrl(accessibleUrl);
        if (safe.startsWith('blob:')) {
          createdBlob = safe;
        }
        setBlobUrl(safe);
      } catch (_) {
        if (!isCancelled) {
          setBlobUrl(getSafeViewerUrl(url));
        }
      }
    };

    prepareSafeUrl();

    // Cleanup Blob URL from memory on unmount
    return () => {
      isCancelled = true;
      if (createdBlob && createdBlob.startsWith('blob:')) {
        URL.revokeObjectURL(createdBlob);
      }
    };
  }, [url]);

  if (!blobUrl) return null;

  const isPdf = url.includes('pdf') || (fileType && fileType.toLowerCase().includes('pdf')) || blobUrl.includes('pdf');

  return (
    <div className="w-full h-full flex items-center justify-center bg-neutral-900 rounded-lg overflow-hidden">
      <object
        data={blobUrl}
        type={isPdf ? 'application/pdf' : undefined}
        className="w-full h-full border-0"
      >
        <div className="flex flex-col items-center justify-center text-center p-6 text-neutral-300 space-y-3">
          <FileText className="w-10 h-10 text-emerald-400" />
          <p className="text-sm">Встроенный просмотр заблокирован браузером.</p>
          <button
            type="button"
            onClick={() => downloadDocumentReliably(url, title || 'document')}
            className="px-4 py-2 bg-emerald-500 text-black font-semibold rounded-lg hover:bg-emerald-400 transition cursor-pointer text-xs flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Открыть / Скачать документ</span>
          </button>
        </div>
      </object>
    </div>
  );
};

export interface DocumentViewerProps {
  url: string; // Can be base64 data URL, Supabase storage URL, or external link
  fileType?: string; // 'pdf', 'png', 'jpg', 'docx', 'xlsx', etc.
  title: string;
  isOpen: boolean;
  onClose: () => void;
  onSendToAi?: (fileName: string, content: string) => void;
}

export const DocumentViewerModal: React.FC<DocumentViewerProps> = ({
  url,
  fileType = '',
  title,
  isOpen,
  onClose,
  onSendToAi
}) => {
  const [zoomLevel, setZoomLevel] = useState(100);
  const [rotation, setRotation] = useState<number>(0);
  const [isSavingRotated, setIsSavingRotated] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [imgLoadError, setImgLoadError] = useState(false);
  const [iframeError, setIframeError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [safeViewerUrl, setSafeViewerUrl] = useState<string>('');

  // Excel / CSV Viewer State
  const [excelSheets, setExcelSheets] = useState<{ [sheetName: string]: any[][] }>({});
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [currentSheet, setCurrentSheet] = useState<string>('');
  const [excelSearchQuery, setExcelSearchQuery] = useState('');
  const [isExcelLoading, setIsExcelLoading] = useState(false);

  // Convert Base64 data-URL or Supabase Storage URL into accessible Blob URL
  useEffect(() => {
    let isCancelled = false;
    let createdBlob = '';

    if (!isOpen || !url) {
      setSafeViewerUrl('');
      setRotation(0);
      return;
    }

    setRotation(0);

    const prepareSafeUrl = async () => {
      try {
        const accessibleUrl = await getAccessibleDocumentUrl(url);
        if (isCancelled) return;
        const safe = getSafeViewerUrl(accessibleUrl);
        if (safe.startsWith('blob:')) {
          createdBlob = safe;
        }
        setSafeViewerUrl(safe);
      } catch (_) {
        if (!isCancelled) {
          setSafeViewerUrl(getSafeViewerUrl(url));
        }
      }
    };

    prepareSafeUrl();

    return () => {
      isCancelled = true;
      if (createdBlob && createdBlob.startsWith('blob:')) {
        URL.revokeObjectURL(createdBlob);
      }
    };
  }, [isOpen, url]);

  // Helper to determine iframe/embed URL for Office files
  const getGoogleDocsViewerUrl = (fileUrl: string) =>
    `https://docs.google.com/gview?url=${encodeURIComponent(fileUrl)}&embedded=true`;

  // Detect normalized format
  const detectType = (): string => {
    const rawType = (fileType || '').toLowerCase().trim();
    if (['pdf', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'bmp', 'docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'txt', 'md'].includes(rawType)) {
      return rawType;
    }

    if (url.startsWith('data:image/')) return 'image';
    if (url.startsWith('data:application/pdf')) return 'pdf';
    if (url.startsWith('data:text/csv')) return 'csv';
    if (url.startsWith('data:text/')) return 'txt';

    const cleanUrl = url.split('?')[0].toLowerCase();
    const cleanTitle = (title || '').toLowerCase();

    if (cleanUrl.endsWith('.pdf') || cleanTitle.endsWith('.pdf')) return 'pdf';
    if (/\.(png|jpg|jpeg|webp|svg|gif|bmp|ico)$/.test(cleanUrl) || /\.(png|jpg|jpeg|webp|svg|gif|bmp|ico)$/.test(cleanTitle)) return 'image';
    if (/\.(docx|doc)$/.test(cleanUrl) || /\.(docx|doc)$/.test(cleanTitle)) return 'docx';
    if (/\.(xlsx|xls)$/.test(cleanUrl) || /\.(xlsx|xls)$/.test(cleanTitle)) return 'xlsx';
    if (cleanUrl.endsWith('.csv') || cleanTitle.endsWith('.csv')) return 'csv';
    if (/\.(pptx|ppt)$/.test(cleanUrl) || /\.(pptx|ppt)$/.test(cleanTitle)) return 'pptx';
    if (/\.(txt|json|sql|log)$/.test(cleanUrl) || /\.(txt|json|sql|log)$/.test(cleanTitle)) return 'txt';
    if (cleanUrl.endsWith('.md') || cleanTitle.endsWith('.md')) return 'md';

    if (rawType.includes('image') || rawType.includes('картинк') || rawType.includes('фото')) return 'image';
    if (rawType.includes('pdf')) return 'pdf';
    if (rawType.includes('word') || rawType.includes('doc')) return 'docx';
    if (rawType.includes('excel') || rawType.includes('смет') || rawType.includes('таблиц')) return 'xlsx';

    return rawType || 'unknown';
  };

  const detectedFormat = detectType();
  const isImageFormat = ['image', 'png', 'jpg', 'jpeg', 'webp', 'svg', 'gif', 'bmp', 'ico'].includes(detectedFormat) || url.startsWith('data:image/');
  const isPdfFormat = detectedFormat === 'pdf' || url.startsWith('data:application/pdf');
  const isOfficeFormat = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx'].includes(detectedFormat);
  const isExcelOrCsvFormat = ['xlsx', 'xls', 'csv'].includes(detectedFormat);
  const isTextOrMdFormat = ['txt', 'md'].includes(detectedFormat);

  // Parse Excel / CSV if data URL or remote file
  useEffect(() => {
    if (!isOpen) return;
    setZoomLevel(100);
    setImgLoadError(false);
    setIframeError(false);

    const targetUrl = safeViewerUrl || url;
    if (isExcelOrCsvFormat && targetUrl) {
      setIsExcelLoading(true);
      if (targetUrl.startsWith('data:')) {
        try {
          const base64Data = targetUrl.includes(',') ? targetUrl.split(',')[1] : targetUrl;
          const binaryString = atob(base64Data);
          const bytes = new Uint8Array(binaryString.length);
          for (let i = 0; i < binaryString.length; i++) {
            bytes[i] = binaryString.charCodeAt(i);
          }
          const workbook = XLSX.read(bytes, { type: 'array' });
          const sheetsMap: { [sheetName: string]: any[][] } = {};
          workbook.SheetNames.forEach(name => {
            const sheet = workbook.Sheets[name];
            sheetsMap[name] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
          });
          setSheetNames(workbook.SheetNames);
          if (workbook.SheetNames.length > 0) {
            setCurrentSheet(workbook.SheetNames[0]);
          }
          setExcelSheets(sheetsMap);
        } catch (err) {
          console.warn('Base64 Excel parse warning:', err);
        } finally {
          setIsExcelLoading(false);
        }
      } else {
        fetch(targetUrl)
          .then(res => res.arrayBuffer())
          .then(buffer => {
            const workbook = XLSX.read(buffer, { type: 'array' });
            const sheetsMap: { [sheetName: string]: any[][] } = {};
            workbook.SheetNames.forEach(name => {
              const sheet = workbook.Sheets[name];
              sheetsMap[name] = XLSX.utils.sheet_to_json(sheet, { header: 1 });
            });
            setSheetNames(workbook.SheetNames);
            if (workbook.SheetNames.length > 0) {
              setCurrentSheet(workbook.SheetNames[0]);
            }
            setExcelSheets(sheetsMap);
          })
          .catch(err => console.warn('Remote Excel parse warning:', err))
          .finally(() => setIsExcelLoading(false));
      }
    }
  }, [isOpen, url, safeViewerUrl, isExcelOrCsvFormat]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeViewerUrl = safeViewerUrl || url;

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
    const targetUrl = activeViewerUrl || url;
    if (!targetUrl || rotation === 0) return;

    setIsSavingRotated(true);
    try {
      const rotatedDataUrl = await createRotatedImageDataUrl(targetUrl, rotation);
      if (rotatedDataUrl) {
        setSafeViewerUrl(rotatedDataUrl);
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
    const targetUrl = activeViewerUrl || url;
    if (!targetUrl) return;

    if (rotation === 0) {
      await forceDownloadAnyFile(targetUrl, title || 'image.png');
      return;
    }

    try {
      const blob = await createRotatedImageBlob(targetUrl, rotation);
      if (blob) {
        const rotatedBlobUrl = URL.createObjectURL(blob);
        const ext = title.includes('.') ? title.split('.').pop() : 'png';
        const base = title.includes('.') ? title.slice(0, title.lastIndexOf('.')) : title;
        const rotatedName = `${base || 'image'}_rotated_${rotation}deg.${ext || 'png'}`;
        await forceDownloadAnyFile(rotatedBlobUrl, rotatedName);
        setTimeout(() => URL.revokeObjectURL(rotatedBlobUrl), 3000);
      } else {
        await forceDownloadAnyFile(targetUrl, title || 'image.png');
      }
    } catch (e) {
      console.error('Error downloading rotated image:', e);
      await forceDownloadAnyFile(targetUrl, title || 'image.png');
    }
  };

  const handleCopyLink = () => {
    if (url && url !== '#') {
      navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  // Excel filtered rows
  const activeSheetRows = excelSheets[currentSheet] || [];
  const headerRow = activeSheetRows[0] || [];
  const bodyRows = activeSheetRows.slice(1);
  const filteredBodyRows = bodyRows.filter(row => {
    if (!excelSearchQuery.trim()) return true;
    return row.some(cell => String(cell || '').toLowerCase().includes(excelSearchQuery.toLowerCase()));
  });

  return (
    <div 
      id="document-viewer-modal-overlay" 
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-2 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-5xl h-[88vh] bg-neutral-900 border border-neutral-800 rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        
        {/* Header Bar */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-3.5 border-b border-neutral-800 bg-neutral-900/95 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <span className="p-1.5 rounded-lg bg-neutral-800 border border-neutral-700 text-emerald-400 shrink-0">
              {isImageFormat ? <ImageIcon className="w-4 h-4" /> : isPdfFormat ? <FileText className="w-4 h-4" /> : isExcelOrCsvFormat ? <FileSpreadsheet className="w-4 h-4" /> : <Globe className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-white truncate max-w-xs sm:max-w-md lg:max-w-xl">
                {title || 'Просмотр документа'}
              </h3>
              <p className="text-[10px] font-mono text-neutral-400 uppercase tracking-wider">
                {detectedFormat !== 'unknown' ? detectedFormat : 'Файл'} {url.startsWith('data:') ? '• Локальный файл (Blob)' : '• Сетевой документ'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onSendToAi && (
              <button
                type="button"
                onClick={() => {
                  onSendToAi(title, activeViewerUrl);
                  onClose();
                }}
                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-purple-600/20 hover:bg-purple-600/30 text-purple-300 border border-purple-500/30 text-xs font-mono font-bold rounded-xl transition cursor-pointer"
                title="Отправить документ ИИ"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>ИИ Анализ</span>
              </button>
            )}

            {!url.startsWith('data:') && url !== '#' && (
              <button
                type="button"
                onClick={handleCopyLink}
                className="p-1.5 sm:px-2.5 sm:py-1.5 text-xs bg-neutral-800 hover:bg-neutral-750 text-neutral-300 border border-neutral-700 rounded-xl transition flex items-center gap-1 cursor-pointer"
                title="Скопировать ссылку"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span className="hidden md:inline">{copied ? 'Скопировано' : 'Ссылка'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => isImageFormat && rotation !== 0 ? handleDownloadRotatedImage() : forceDownloadAnyFile(activeViewerUrl || url, title || 'document')}
              className="px-3 py-1.5 text-xs bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/30 border border-emerald-500/30 rounded-xl transition font-mono font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
              title={isImageFormat && rotation !== 0 ? "Скачать повернутое изображение" : "Скачать документ"}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isImageFormat && rotation !== 0 ? 'Скачать пов.' : 'Скачать'}</span>
            </button>

            {url && url !== '#' && (
              <button
                type="button"
                onClick={() => openInNewTab(url)}
                className="px-2.5 py-1.5 text-xs bg-neutral-800 hover:bg-neutral-750 text-neutral-300 hover:text-white border border-neutral-700 rounded-xl transition flex items-center gap-1.5 cursor-pointer"
                title="Открыть в новой вкладке"
              >
                <ExternalLink className="w-3.5 h-3.5 text-neutral-400" />
                <span className="hidden sm:inline">В новой вкладке</span>
              </button>
            )}

            <button
              onClick={onClose}
              className="p-1.5 text-neutral-400 hover:text-white hover:bg-neutral-800 rounded-xl transition cursor-pointer"
              title="Закрыть (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Viewer Area */}
        <div className="flex-1 w-full h-full bg-neutral-950 flex flex-col items-center justify-center overflow-auto p-2 sm:p-4 relative">
          
          {/* 1. Images */}
          {isImageFormat && !imgLoadError ? (
            <div className="w-full h-full flex flex-col items-center justify-center">
              {/* Zoom & Rotation Controls Bar */}
              <div className="flex items-center gap-2 p-1.5 bg-neutral-900/90 border border-neutral-800 rounded-xl mb-3 shadow-lg shrink-0 flex-wrap justify-center">
                <button
                  type="button"
                  onClick={() => setZoomLevel(prev => Math.max(30, prev - 25))}
                  className="p-1.5 hover:bg-neutral-800 text-neutral-300 rounded-lg cursor-pointer"
                  title="Уменьшить"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-emerald-400 px-2 min-w-[50px] text-center">{zoomLevel}%</span>
                <button
                  type="button"
                  onClick={() => setZoomLevel(prev => Math.min(300, prev + 25))}
                  className="p-1.5 hover:bg-neutral-800 text-neutral-300 rounded-lg cursor-pointer"
                  title="Увеличить"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => { setZoomLevel(100); setRotation(0); }}
                  className="p-1.5 hover:bg-neutral-800 text-neutral-400 hover:text-white rounded-lg cursor-pointer"
                  title="Сбросить масштаб и поворот"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                <div className="h-4 w-px bg-neutral-800 mx-1 hidden sm:block" />

                <button
                  type="button"
                  onClick={() => setRotation(prev => (prev + 90) % 360)}
                  className="px-2 py-1.5 hover:bg-neutral-800 text-emerald-400 hover:text-emerald-300 rounded-lg cursor-pointer flex items-center gap-1.5 text-xs font-mono font-bold"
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

              <div className="flex-1 w-full overflow-auto flex items-center justify-center p-2 rounded-xl bg-neutral-950/60 border border-neutral-900">
                <img
                  src={activeViewerUrl}
                  alt={title}
                  onError={() => setImgLoadError(true)}
                  style={{ 
                    width: `${zoomLevel}%`,
                    transform: `rotate(${rotation}deg)`,
                    transition: 'transform 0.25s ease-in-out'
                  }}
                  className="max-h-[68vh] object-contain rounded-lg shadow-2xl"
                />
              </div>
            </div>
          ) : isImageFormat && imgLoadError ? (
            <div className="text-center p-8 space-y-4 max-w-md my-auto">
              <div className="w-16 h-16 bg-neutral-800 border border-neutral-700 rounded-2xl mx-auto flex items-center justify-center text-neutral-400">
                <ImageIcon className="w-8 h-8" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-neutral-200">{title}</h4>
                <p className="text-xs text-neutral-400 mt-1">
                  Не удалось отобразить изображение напрямую. Вы можете открыть или скачать его.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadDocumentReliably(activeViewerUrl || url, title)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-black text-xs font-mono font-bold rounded-xl transition cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Скачать изображение</span>
              </button>
            </div>
          ) : 

          /* 2. PDF & Base64 PDFs (Rendered via <object data={blobUrl}> WITHOUT <iframe> to prevent Chrome blocked navigation) */
          isPdfFormat ? (
            <div className="w-full h-full flex flex-col rounded-xl overflow-hidden bg-neutral-900 border border-neutral-800">
              <div className="bg-neutral-900 px-4 py-2 border-b border-neutral-800 flex items-center justify-between text-xs text-neutral-400 shrink-0">
                <span className="font-mono flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-emerald-400" /> Встроенный просмотрщик PDF
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadDocumentReliably(activeViewerUrl || url, title.endsWith('.pdf') ? title : `${title}.pdf`)}
                    className="text-emerald-400 hover:underline font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Открыть / Скачать PDF</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>

              <div className="flex-1 w-full h-full relative bg-neutral-950">
                <object
                  data={activeViewerUrl}
                  type="application/pdf"
                  className="w-full h-full border-0"
                >
                  {/* Clean pure DOM Fallback (NO <iframe> to prevent Chrome blocked navigation error) */}
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                    <FileText className="w-12 h-12 text-emerald-400" />
                    <p className="text-neutral-300 text-sm max-w-md">
                      Встроенный просмотр PDF заблокирован браузером.
                    </p>
                    <button
                      type="button"
                      onClick={() => downloadDocumentReliably(activeViewerUrl || url, title.endsWith('.pdf') ? title : `${title}.pdf`)}
                      className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-mono font-bold rounded-xl transition shadow-lg flex items-center gap-2 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>Открыть / Скачать документ</span>
                    </button>
                  </div>
                </object>
              </div>
            </div>
          ) : 

          /* 3. Base64 Excel / CSV Spreadsheet Viewer */
          (isExcelOrCsvFormat && Object.keys(excelSheets).length > 0) ? (
            <div className="w-full h-full flex flex-col space-y-3 bg-neutral-950 p-2 sm:p-4 rounded-xl border border-neutral-850">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-neutral-900 p-2.5 rounded-xl border border-neutral-800">
                <div className="flex items-center gap-1 overflow-x-auto">
                  <span className="text-[10px] font-mono text-neutral-400 uppercase mr-1 flex items-center gap-1">
                    <Layers className="w-3.5 h-3.5 text-emerald-400" /> Листы:
                  </span>
                  {sheetNames.map(sheetName => (
                    <button
                      key={sheetName}
                      type="button"
                      onClick={() => setCurrentSheet(sheetName)}
                      className={`px-3 py-1 rounded-lg text-xs font-mono transition cursor-pointer ${
                        currentSheet === sheetName
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                          : 'bg-neutral-800 hover:bg-neutral-750 text-neutral-400 border border-neutral-700'
                      }`}
                    >
                      {sheetName}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <input
                    type="text"
                    value={excelSearchQuery}
                    onChange={(e) => setExcelSearchQuery(e.target.value)}
                    placeholder="Поиск по ячейкам..."
                    className="w-full pl-8 pr-3 py-1.5 bg-neutral-950 border border-neutral-800 focus:border-emerald-500/50 rounded-xl text-xs text-neutral-200 placeholder-neutral-600 focus:outline-none"
                  />
                  <Search className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-2.5" />
                </div>
              </div>

              <div className="flex-1 overflow-auto rounded-xl border border-neutral-850 bg-neutral-900/60 custom-scrollbar">
                <table className="w-full border-collapse text-xs font-mono text-left">
                  {headerRow.length > 0 && (
                    <thead className="sticky top-0 bg-neutral-900 border-b border-neutral-800 shadow-md">
                      <tr>
                        {headerRow.map((cell, idx) => (
                          <th key={idx} className="p-2.5 text-emerald-400 font-bold whitespace-nowrap border-r border-neutral-800/60 last:border-r-0">
                            {String(cell || `Колонка ${idx + 1}`)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody className="divide-y divide-neutral-800/40">
                    {filteredBodyRows.map((row, rIdx) => (
                      <tr key={rIdx} className="hover:bg-neutral-800/30 transition">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="p-2 text-neutral-300 whitespace-nowrap border-r border-neutral-800/40 last:border-r-0">
                            {String(cell !== undefined && cell !== null ? cell : '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : 

          /* 4. External Office Documents (.docx, .xlsx, .pptx) via Google Docs Viewer */
          (url.startsWith('http') && isOfficeFormat) ? (
            <div className="w-full h-full flex flex-col rounded-xl overflow-hidden bg-neutral-900 border border-neutral-800 relative">
              <div className="bg-neutral-900 px-4 py-2 border-b border-neutral-800 flex items-center justify-between text-xs text-neutral-400 shrink-0">
                <span className="font-mono flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-blue-400" /> Google Docs Cloud Viewer
                </span>
                <button
                  type="button"
                  onClick={() => downloadDocumentReliably(url, title)}
                  className="text-emerald-400 hover:underline font-mono text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <span>Прямая ссылка на файл</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {!iframeError ? (
                <iframe
                  src={getGoogleDocsViewerUrl(url)}
                  title={title}
                  onError={() => setIframeError(true)}
                  className="w-full h-full border-0 bg-white"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center space-y-4">
                  <AlertCircle className="w-12 h-12 text-amber-400" />
                  <p className="text-neutral-300 text-sm max-w-md">
                    Не удалось загрузить документ через встроенный просмотрщик.
                  </p>
                  <button
                    type="button"
                    onClick={() => downloadDocumentReliably(url, title)}
                    className="px-5 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-mono font-bold rounded-xl transition shadow-lg flex items-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Скачать файл</span>
                  </button>
                </div>
              )}
            </div>
          ) : 

          /* 5. Text / Markdown files */
          isTextOrMdFormat ? (
            <div className="w-full h-full flex flex-col bg-neutral-900/90 border border-neutral-800 rounded-xl p-4 overflow-auto custom-scrollbar">
              <div className="prose prose-invert max-w-none text-xs sm:text-sm leading-relaxed text-neutral-200">
                {url.startsWith('data:') ? (
                  <pre className="p-3 bg-neutral-950 rounded-xl border border-neutral-800 text-neutral-300 whitespace-pre-wrap font-mono text-xs overflow-auto">
                    {atob(url.split(',')[1] || '')}
                  </pre>
                ) : (
                  <Markdown>{title}</Markdown>
                )}
              </div>
            </div>
          ) : (

          /* 6. Default Fallback / Unhandled Formats */
            <div className="text-center p-8 space-y-4 max-w-md my-auto">
              <div className="w-16 h-16 bg-neutral-800 border border-neutral-700 rounded-2xl mx-auto flex items-center justify-center text-neutral-400 shadow-xl">
                <FileText className="w-8 h-8 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <h4 className="text-base font-bold text-neutral-100">{title}</h4>
                <p className="text-xs text-neutral-400">
                  Формат файла: <span className="font-mono text-emerald-400 uppercase">{fileType || detectedFormat || 'неизвестно'}</span>
                </p>
                <p className="text-xs text-neutral-500 pt-2 leading-relaxed">
                  Прямой предпросмотр недоступен для данного формата в веб-интерфейсе. Вы можете скачать файл на устройство.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => downloadDocumentReliably(activeViewerUrl || url, title)}
                  className="w-full sm:w-auto px-5 py-2.5 bg-emerald-500 text-black font-bold font-mono text-xs rounded-xl hover:bg-emerald-400 transition shadow-lg flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Скачать и открыть файл</span>
                </button>
                {!url.startsWith('data:') && url !== '#' && (
                  <button
                    type="button"
                    onClick={() => openInNewTab(url)}
                    className="w-full sm:w-auto px-4 py-2.5 bg-neutral-800 hover:bg-neutral-750 text-neutral-200 font-mono text-xs rounded-xl border border-neutral-700 transition flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>Открыть ссылку</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default DocumentViewerModal;
