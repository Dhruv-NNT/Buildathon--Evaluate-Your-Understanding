import { useState, type ChangeEvent, type DragEvent } from 'react';
import { ArrowRight, Image as ImageIcon, Loader2, Sparkles, UploadCloud } from 'lucide-react';

interface IntakeLandingScreenProps {
  badgeText: string;
  maxPdfSizeMb: number;
  maxPdfPages: number;
  isGenerating: boolean;
  errorMessage: string | null;
  hasExistingGraph: boolean;
  onReturnToGraph: () => void;
  onGenerateFromUpload: (payload: {
    pdfFile: File | null;
    imageFile: File | null;
    text: string;
    title: string;
  }) => void;
}

export function IntakeLandingScreen({
  badgeText,
  maxPdfSizeMb,
  maxPdfPages,
  isGenerating,
  errorMessage,
  hasExistingGraph,
  onReturnToGraph,
  onGenerateFromUpload,
}: IntakeLandingScreenProps) {
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [notesText, setNotesText] = useState('');
  const [topicTitle, setTopicTitle] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const handleDrop = (e: DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) return;
    if (dropped.type === 'application/pdf' || dropped.name.toLowerCase().endsWith('.pdf')) {
      setPdfFile(dropped);
    } else if (dropped.type.startsWith('image/')) {
      setImageFile(dropped);
    }
  };

  const handlePdfInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) setPdfFile(file);
  };

  const handleImageInput = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (file) setImageFile(file);
  };

  const canSubmit = !isGenerating && (Boolean(pdfFile) || Boolean(imageFile) || notesText.trim().length >= 20);

  return (
    <div className="min-h-[calc(100vh-64px)] bg-[#0B1016] text-[#F1F5F9] px-4 sm:px-6 py-10 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl space-y-6">
        {/* Minimal Generic Header */}
        <div className="text-center space-y-2.5">
          {badgeText && (
            <p className="text-xs font-medium text-amber-400">{badgeText}</p>
          )}
          <h1
            className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-white mx-auto max-w-xl"
            style={{ textWrap: 'balance' }}
          >
            Turn any study material into an interactive concept graph
          </h1>
          <p className="text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
            Upload a PDF, attach a diagram, or paste notes from any subject. Click any node to expand ideas, review hints, and test your understanding with the live voice evaluator.
          </p>
        </div>

        {hasExistingGraph && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onReturnToGraph}
              className="px-4 py-2 rounded-lg border border-[#2C3A4E] bg-[#141B24] text-xs font-semibold text-white hover:border-amber-500/60 transition-colors inline-flex items-center gap-2"
            >
              <span>Return to Active Graph</span>
              <ArrowRight className="w-3.5 h-3.5 text-amber-400" />
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/50 text-xs text-rose-200 leading-relaxed">
            {errorMessage}
          </div>
        )}

        {/* Single Clean Generic Upload Card */}
        <form
          className="rounded-2xl border border-[#243040] bg-[#141B24] p-6 sm:p-7 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!canSubmit) return;
            onGenerateFromUpload({
              pdfFile,
              imageFile,
              text: notesText,
              title: topicTitle,
            });
          }}
        >
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`cursor-pointer rounded-xl border-2 border-dashed p-6 transition-colors flex flex-col items-center justify-center text-center gap-2 ${
              isDragging
                ? 'border-amber-400 bg-amber-500/10'
                : pdfFile
                  ? 'border-sky-400/60 bg-sky-950/25'
                  : 'border-[#2A374A] bg-[#0F151D] hover:border-amber-400/50'
            }`}
          >
            <UploadCloud className="w-7 h-7 text-amber-400" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-white">
                {pdfFile ? pdfFile.name : 'Drop a PDF here, or click to browse'}
              </p>
              <p className="text-xs text-slate-400">
                {pdfFile
                  ? `${(pdfFile.size / (1024 * 1024)).toFixed(2)} MB · Ready to map concepts`
                  : `Up to ${maxPdfPages} pages · Max ${maxPdfSizeMb} MB`}
              </p>
            </div>
            <input type="file" accept="application/pdf" className="sr-only" onChange={handlePdfInput} />
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="upload-topic" className="block text-xs font-medium text-slate-300 mb-1">
                Title (Optional)
              </label>
              <input
                id="upload-topic"
                type="text"
                value={topicTitle}
                onChange={(e) => setTopicTitle(e.target.value)}
                placeholder="Optional topic or chapter title"
                className="w-full px-3 py-2 rounded-lg border border-[#263242] bg-[#0B1016] text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <label className="cursor-pointer rounded-lg border border-[#263242] bg-[#0B1016] px-3 py-2 hover:border-amber-400/50 transition-colors flex items-center justify-between gap-2 self-end h-[38px]">
              <span className="text-xs text-slate-300 truncate flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-slate-400 shrink-0" />
                <span className="truncate">{imageFile ? imageFile.name : 'Attach diagram image'}</span>
              </span>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">PNG/JPG</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="sr-only"
                onChange={handleImageInput}
              />
            </label>
          </div>

          {(pdfFile || imageFile) && (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {pdfFile && (
                <button
                  type="button"
                  onClick={() => setPdfFile(null)}
                  className="px-2.5 py-1 rounded-md border border-[#263242] bg-[#0B1016] text-slate-300 hover:text-white"
                >
                  Remove PDF ×
                </button>
              )}
              {imageFile && (
                <button
                  type="button"
                  onClick={() => setImageFile(null)}
                  className="px-2.5 py-1 rounded-md border border-[#263242] bg-[#0B1016] text-slate-300 hover:text-white"
                >
                  Remove image ×
                </button>
              )}
            </div>
          )}

          <div>
            <label htmlFor="upload-notes" className="block text-xs font-medium text-slate-300 mb-1">
              Paste Study Notes (Optional)
            </label>
            <textarea
              id="upload-notes"
              rows={3}
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Paste text, excerpts, or definitions from any subject..."
              className="w-full px-3 py-2 rounded-lg border border-[#263242] bg-[#0B1016] text-sm text-white placeholder:text-slate-500 leading-relaxed"
            />
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="w-full py-3 px-4 rounded-xl bg-amber-500 text-[#0B1016] text-sm font-bold hover:bg-amber-400 transition-colors disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Building Concept Graph...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Generate Concept Graph</span>
              </>
            )}
          </button>
        </form>

        <p className="text-center text-xs text-slate-500">
          Need coursework? Open <span className="text-slate-300">Classroom</span> in the top bar to sync Google Classroom inside the app.
        </p>
      </div>
    </div>
  );
}
