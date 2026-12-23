import React, { useRef, useState } from 'react';
import {
  Archive,
  Download,
  FileBox,
  FolderArchive,
  Upload,
  X,
} from 'lucide-react';
import { ProjectData } from '../types/editor';
import {
  buildBf3Manifest,
  convertBf3ToZip,
  decodeBf3Bytes,
  encodeProjectToBf3,
  ParsedBf3Package,
  triggerBlobDownload,
} from '../engine/bf3';

interface BuildToolsModalProps {
  open: boolean;
  onClose: () => void;
  project: ProjectData;
  onImportProject: (project: ProjectData) => void;
  onImport3DFile: (file: File) => void;
  onToast: (msg: string) => void;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export const BuildToolsModal: React.FC<BuildToolsModalProps> = ({
  open,
  onClose,
  project,
  onImportProject,
  onImport3DFile,
  onToast,
}) => {
  const [converterPkg, setConverterPkg] = useState<ParsedBf3Package | null>(null);
  const [converterError, setConverterError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [includeBf3, setIncludeBf3] = useState(true);
  const [includeHtml, setIncludeHtml] = useState(true);

  const bf3ImportRef = useRef<HTMLInputElement | null>(null);
  const bf3ConvertRef = useRef<HTMLInputElement | null>(null);
  const modelImportRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const liveManifest = buildBf3Manifest(project);

  const handleExportBf3 = () => {
    const bytes = encodeProjectToBf3(project);
    const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/octet-stream' });
    const name = project.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'game';
    triggerBlobDownload(blob, `${name}.bf3`);
    onToast(`Exported ${name}.bf3 (${formatBytes(bytes.byteLength)})`);
  };

  const handleImportBf3 = async (file: File) => {
    try {
      const buf = await file.arrayBuffer();
      const parsed = decodeBf3Bytes(new Uint8Array(buf));
      onImportProject(parsed.project);
      onToast(`Loaded "${parsed.manifest.name}" from .BF3`);
      onClose();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Invalid .BF3 file');
    }
  };

  const handleLoadForConvert = async (file: File) => {
    setConverterError(null);
    try {
      const buf = await file.arrayBuffer();
      const parsed = decodeBf3Bytes(new Uint8Array(buf));
      setConverterPkg(parsed);
    } catch (err) {
      setConverterPkg(null);
      setConverterError(err instanceof Error ? err.message : 'Could not parse .BF3 file.');
    }
  };

  const handleLoadCurrentForConvert = () => {
    setConverterError(null);
    const bytes = encodeProjectToBf3(project);
    setConverterPkg(decodeBf3Bytes(bytes));
  };

  const handleConvertZip = async () => {
    if (!converterPkg) return;
    setBusy(true);
    try {
      const blob = await convertBf3ToZip(converterPkg, {
        includeOriginalBf3: includeBf3,
        includeHtmlSummary: includeHtml,
      });
      const safe = converterPkg.manifest.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-') || 'game';
      triggerBlobDownload(blob, `${safe}.zip`);
      onToast(`Converted ${safe}.bf3 → ${safe}.zip (${formatBytes(blob.size)})`);
    } catch (err) {
      setConverterError(err instanceof Error ? err.message : 'ZIP conversion failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-white/12 bg-[#181b23] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/8 bg-[#1f232e] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <FolderArchive className="h-4 w-4 text-amber-400" />
            <div>
              <h2 className="text-sm font-semibold text-white">Game Files, 3D Import & BF3 → ZIP Converter</h2>
              <p className="text-[11px] text-slate-400">
                Export .BF3 game packages, import standard 3D models, or convert .BF3 archives into ZIP folders.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-white/8 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Top Row: .BF3 Export/Import & Standard 3D Model Import */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="rounded-lg border border-white/10 bg-[#13161c] p-4">
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-white">
                <FileBox className="h-4 w-4 text-amber-400" />
                .BF3 Game Package
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
                Binary package storing all scenes, reshaped models, embedded 3D imports, node graphs, and event rules.
              </p>
              <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                <span>{liveManifest.sceneCount} scenes</span>
                <span className="text-slate-600">·</span>
                <span>{liveManifest.objectCount} objects</span>
                <span className="text-slate-600">·</span>
                <span>{liveManifest.customModelCount} models</span>
                <span className="text-slate-600">·</span>
                <span>{liveManifest.importedAssetCount} 3D files</span>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleExportBf3}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded bg-amber-500 px-3 py-1.5 text-xs font-semibold text-[#14161b] hover:bg-amber-400"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export .BF3
                </button>
                <button
                  onClick={() => bf3ImportRef.current?.click()}
                  className="flex flex-1 items-center justify-center gap-1.5 rounded border border-white/12 bg-[#222633] px-3 py-1.5 text-xs text-slate-200 hover:bg-[#2c3244]"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Open .BF3
                </button>
                <input
                  ref={bf3ImportRef}
                  type="file"
                  accept=".bf3,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportBf3(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <div className="rounded-lg border border-white/10 bg-[#13161c] p-4">
              <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-white">
                <Upload className="h-4 w-4 text-sky-400" />
                Import Standard 3D Model
              </div>
              <p className="mb-3 text-[11px] leading-relaxed text-slate-400">
                Load external 3D meshes directly into your scene and embed them inside your .BF3 and .ZIP exports.
              </p>
              <div className="mb-3 text-[11px] text-slate-400">
                Supported formats: <span className="font-mono text-slate-200">.GLB · .GLTF · .OBJ · .STL · .FBX</span>
              </div>
              <button
                onClick={() => {
                  modelImportRef.current?.click();
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-500/25"
              >
                <Upload className="h-3.5 w-3.5" />
                Choose 3D Model File
              </button>
              <input
                ref={modelImportRef}
                type="file"
                accept=".glb,.gltf,.obj,.stl,.fbx"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    onImport3DFile(f);
                    onClose();
                  }
                  e.target.value = '';
                }}
              />
            </div>
          </div>

          {/* Built-in .BF3 -> .ZIP Converter */}
          <div className="rounded-lg border border-white/10 bg-[#13161c] p-4">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Archive className="h-4 w-4 text-emerald-400" />
                Built-In BF3 → ZIP Converter
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleLoadCurrentForConvert}
                  className="rounded border border-white/12 bg-[#222633] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-[#2c3244]"
                >
                  Use Current Project
                </button>
                <button
                  onClick={() => bf3ConvertRef.current?.click()}
                  className="rounded border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  Pick .BF3 File
                </button>
                <input
                  ref={bf3ConvertRef}
                  type="file"
                  accept=".bf3,.json"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleLoadForConvert(f);
                    e.target.value = '';
                  }}
                />
              </div>
            </div>

            <p className="mb-3 text-[11px] text-slate-400">
              Unpacks a .BF3 archive into a structured ZIP containing <span className="font-mono text-slate-300">manifest.json</span>, <span className="font-mono text-slate-300">project.json</span>, <span className="font-mono text-slate-300">models/</span>, <span className="font-mono text-slate-300">scenes/</span>, restored <span className="font-mono text-slate-300">assets/</span>, and <span className="font-mono text-slate-300">scripts/events.js</span>.
            </p>

            {converterError && (
              <div className="mb-3 rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {converterError}
              </div>
            )}

            {converterPkg ? (
              <div className="space-y-3 rounded-md border border-white/10 bg-[#181c26] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      {converterPkg.manifest.name}
                    </div>
                    <div className="text-[11px] text-slate-400 tabular-nums">
                      {formatBytes(converterPkg.sizeBytes)} · {converterPkg.manifest.sceneCount} scenes · {converterPkg.manifest.objectCount} objects · {converterPkg.manifest.customModelCount} models · {converterPkg.manifest.importedAssetCount} 3D assets
                    </div>
                  </div>
                  <button
                    disabled={busy}
                    onClick={handleConvertZip}
                    className="flex items-center gap-1.5 rounded bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-[#071911] hover:bg-emerald-400 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {busy ? 'Converting…' : 'Download .ZIP'}
                  </button>
                </div>
                <div className="flex flex-wrap gap-4 border-t border-white/8 pt-2.5 text-[11px] text-slate-300">
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeBf3}
                      onChange={(e) => setIncludeBf3(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Include original .BF3 file
                  </label>
                  <label className="flex cursor-pointer items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={includeHtml}
                      onChange={(e) => setIncludeHtml(e.target.checked)}
                      className="accent-emerald-500"
                    />
                    Include offline summary HTML
                  </label>
                </div>
              </div>
            ) : (
              <div className="rounded border border-dashed border-white/12 py-6 text-center text-xs text-slate-500">
                Click <span className="text-slate-300">Use Current Project</span> or <span className="text-slate-300">Pick .BF3 File</span> to inspect and convert to ZIP.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
