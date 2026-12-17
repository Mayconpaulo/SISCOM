import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronRight,
  FileText,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Home,
  Pencil,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ArchiveModuleKind,
  ModuleArchiveDoc,
  ModuleArchiveFolder,
  buildModuleFolderBreadcrumb,
  buildModuleFolderTreeOptions,
  createModuleFolder,
  deleteModuleArchiveDoc,
  deleteModuleFolderCascade,
  formatArchiveTimestampPtBr,
  getDescendantModuleFolderIds,
  moveModuleArchiveDoc,
  moveModuleFolder,
  renameModuleArchiveDoc,
  renameModuleFolder,
  saveModuleArchiveDoc,
  subscribeModuleArchive,
} from './moduleArchiveService';
import {
  ElasticScrollContainer,
  SiscomActionMenu,
  SiscomAlert,
  SiscomEmptyState,
  SiscomHoldConfirmButton,
  SiscomLoadReveal,
  SiscomPulseButton,
  SiscomSectionHeader,
  useSavePulse,
} from './ui';
import { useSiscomSaveShortcut, useUnsavedLeaveGuard } from './UndoToastContext';

interface ModuleArchivePanelProps<TPayload> {
  moduleKind: ArchiveModuleKind;
  uid: string | null | undefined;
  itemLabelSingular: string;
  itemLabelPlural: string;
  activeDocId: string | null;
  activeDocTitle: string | null;
  activeDocFolderId: string;
  getSuggestedTitle: () => string;
  getSummary: () => string;
  getCurrentPayload: () => TPayload;
  onOpenDoc: (doc: ModuleArchiveDoc<TPayload>) => void;
  onActiveDocChange: (meta: { id: string; title: string; folderId: string } | null) => void;
  onNotify?: (message: string) => void;
}

export function ModuleArchivePanel<TPayload>({
  moduleKind,
  uid,
  itemLabelSingular,
  itemLabelPlural,
  activeDocId,
  activeDocTitle,
  activeDocFolderId,
  getSuggestedTitle,
  getSummary,
  getCurrentPayload,
  onOpenDoc,
  onActiveDocChange,
  onNotify,
}: ModuleArchivePanelProps<TPayload>) {
  const [folders, setFolders] = useState<ModuleArchiveFolder[]>([]);
  const [docs, setDocs] = useState<ModuleArchiveDoc<TPayload>[]>([]);
  const [currentFolderId, setCurrentFolderId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Save form state
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveTitle, setSaveTitle] = useState('');
  const [saveFolderId, setSaveFolderId] = useState('');
  const [inlineNewFolderName, setInlineNewFolderName] = useState('');
  const [showInlineNewFolder, setShowInlineNewFolder] = useState(false);
  const [saving, setSaving] = useState(false);

  const { pulsed: quickSavedPulse, triggerPulse: triggerQuickSavedPulse } = useSavePulse(1500);
  const {
    pulsed: saveAsPulse,
    triggerPulse: triggerSaveAsPulse,
    resetPulse: resetSaveAsPulse,
  } = useSavePulse(1500);

  // Create folder inside current directory
  const [showNewFolderBox, setShowNewFolderBox] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  // Inline rename / move / delete states
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameFolderInput, setRenameFolderInput] = useState('');
  const [movingFolderId, setMovingFolderId] = useState<string | null>(null);
  const [moveFolderTarget, setMoveFolderTarget] = useState('');
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);

  const [renamingDocId, setRenamingDocId] = useState<string | null>(null);
  const [renameDocInput, setRenameDocInput] = useState('');
  const [movingDocId, setMovingDocId] = useState<string | null>(null);
  const [moveDocTarget, setMoveDocTarget] = useState('');
  const [confirmDeleteDocId, setConfirmDeleteDocId] = useState<string | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loadingArchive, setLoadingArchive] = useState(Boolean(uid));

  useEffect(() => {
    setLoadingArchive(Boolean(uid));
    return subscribeModuleArchive<TPayload>(moduleKind, uid, (snap) => {
      setFolders(snap.folders);
      setDocs(snap.docs);
      setLoadingArchive(false);
    });
  }, [moduleKind, uid]);

  // If currently open folder was deleted, return to root
  useEffect(() => {
    if (currentFolderId && !folders.some((f) => f.id === currentFolderId)) {
      setCurrentFolderId('');
    }
  }, [currentFolderId, folders]);

  // Subtle dirty-state tracking for currently open saved document
  const currentPayloadSnapshot = (() => {
    try {
      return JSON.stringify(getCurrentPayload());
    } catch {
      return '';
    }
  })();

  const [savedSnapshot, setSavedSnapshot] = useState<string | null>(null);
  const lastTrackedDocIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!activeDocId) {
      lastTrackedDocIdRef.current = null;
      setSavedSnapshot(null);
      return;
    }
    if (lastTrackedDocIdRef.current !== activeDocId) {
      lastTrackedDocIdRef.current = activeDocId;
      setSavedSnapshot(currentPayloadSnapshot);
    }
  }, [activeDocId, currentPayloadSnapshot]);

  const hasUnsavedChanges = Boolean(
    activeDocId && savedSnapshot !== null && savedSnapshot !== currentPayloadSnapshot
  );

  useUnsavedLeaveGuard(hasUnsavedChanges);

  const breadcrumb = useMemo(
    () => buildModuleFolderBreadcrumb(folders, currentFolderId),
    [folders, currentFolderId]
  );

  const allFolderOptions = useMemo(() => buildModuleFolderTreeOptions(folders), [folders]);

  const folderNameById = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const visibleFolders = useMemo(() => {
    if (normalizedQuery) {
      return folders.filter((f) => f.name.toLowerCase().includes(normalizedQuery));
    }
    return folders.filter((f) => (f.parentId || '') === currentFolderId);
  }, [folders, currentFolderId, normalizedQuery]);

  const visibleDocs = useMemo(() => {
    if (normalizedQuery) {
      return docs.filter(
        (d) =>
          d.title.toLowerCase().includes(normalizedQuery) ||
          d.summary.toLowerCase().includes(normalizedQuery)
      );
    }
    return docs.filter((d) => (d.folderId || '') === currentFolderId);
  }, [docs, currentFolderId, normalizedQuery]);

  const countItemsInFolder = (folderId: string): { subFolders: number; docCount: number } => {
    const subIds = getDescendantModuleFolderIds(folders, folderId);
    const subFolders = Math.max(0, subIds.size - 1);
    const docCount = docs.filter((d) => d.folderId && subIds.has(d.folderId)).length;
    return { subFolders, docCount };
  };

  const openSaveDialog = () => {
    setErrorMsg(null);
    resetSaveAsPulse();
    setSaveTitle(activeDocTitle || getSuggestedTitle());
    setSaveFolderId(activeDocId ? activeDocFolderId : currentFolderId);
    setShowInlineNewFolder(false);
    setInlineNewFolderName('');
    setShowSaveForm(true);
  };

  const handleQuickUpdateActive = async () => {
    if (!activeDocId) {
      openSaveDialog();
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await saveModuleArchiveDoc<TPayload>(moduleKind, uid, {
        existingDocId: activeDocId,
        folderId: activeDocFolderId,
        title: activeDocTitle || getSuggestedTitle(),
        summary: getSummary(),
        payload: getCurrentPayload(),
      });
      setSavedSnapshot(currentPayloadSnapshot);
      onActiveDocChange({ id: saved.id, title: saved.title, folderId: saved.folderId });
      triggerQuickSavedPulse();
      onNotify?.(`"${saved.title}" atualizado com sucesso.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  useSiscomSaveShortcut(() => {
    if (saving) return;
    void handleQuickUpdateActive();
  }, !showSaveForm);

  const handleConfirmSaveAs = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = saveTitle.trim() || getSuggestedTitle();
    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await saveModuleArchiveDoc<TPayload>(moduleKind, uid, {
        folderId: saveFolderId,
        title,
        summary: getSummary(),
        payload: getCurrentPayload(),
      });
      lastTrackedDocIdRef.current = saved.id;
      setSavedSnapshot(currentPayloadSnapshot);
      onActiveDocChange({ id: saved.id, title: saved.title, folderId: saved.folderId });
      setCurrentFolderId(saved.folderId);
      triggerSaveAsPulse();
      onNotify?.(`"${saved.title}" salvo na pasta selecionada.`);
      window.setTimeout(() => {
        setShowSaveForm(false);
      }, 360);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateInlineFolder = async () => {
    const clean = inlineNewFolderName.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const created = await createModuleFolder(moduleKind, uid, clean, saveFolderId);
      setSaveFolderId(created.id);
      setInlineNewFolderName('');
      setShowInlineNewFolder(false);
      onNotify?.(`Pasta "${created.name}" criada.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar pasta.');
    }
  };

  const handleCreateFolderHere = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const created = await createModuleFolder(moduleKind, uid, clean, currentFolderId);
      setNewFolderName('');
      setShowNewFolderBox(false);
      onNotify?.(`Pasta "${created.name}" criada.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao criar pasta.');
    }
  };

  const handleCommitFolderRename = async (folderId: string) => {
    if (!renameFolderInput.trim()) return;
    try {
      await renameModuleFolder(moduleKind, uid, folderId, renameFolderInput);
      setRenamingFolderId(null);
      onNotify?.('Pasta renomeada.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao renomear pasta.');
    }
  };

  const handleCommitFolderMove = async (folderId: string) => {
    try {
      await moveModuleFolder(moduleKind, uid, folderId, moveFolderTarget);
      setMovingFolderId(null);
      onNotify?.('Pasta movida.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao mover pasta.');
    }
  };

  const handleCommitFolderDelete = async (folderId: string) => {
    try {
      const desc = getDescendantModuleFolderIds(folders, folderId);
      if (activeDocFolderId && desc.has(activeDocFolderId)) {
        onActiveDocChange(null);
      }
      await deleteModuleFolderCascade(moduleKind, uid, folderId, folders, docs);
      setConfirmDeleteFolderId(null);
      onNotify?.('Pasta excluída.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir pasta.');
    }
  };

  const handleCommitDocRename = async (docId: string) => {
    if (!renameDocInput.trim()) return;
    try {
      await renameModuleArchiveDoc(moduleKind, uid, docId, renameDocInput);
      if (activeDocId === docId) {
        onActiveDocChange({
          id: docId,
          title: renameDocInput.trim(),
          folderId: activeDocFolderId,
        });
      }
      setRenamingDocId(null);
      onNotify?.('Documento renomeado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao renomear.');
    }
  };

  const handleCommitDocMove = async (docId: string) => {
    try {
      await moveModuleArchiveDoc(moduleKind, uid, docId, moveDocTarget);
      if (activeDocId === docId && activeDocTitle) {
        onActiveDocChange({ id: docId, title: activeDocTitle, folderId: moveDocTarget });
      }
      setMovingDocId(null);
      onNotify?.('Movido para a pasta selecionada.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao mover.');
    }
  };

  const handleCommitDocDelete = async (docId: string) => {
    try {
      await deleteModuleArchiveDoc(moduleKind, uid, docId);
      if (activeDocId === docId) {
        onActiveDocChange(null);
      }
      setConfirmDeleteDocId(null);
      onNotify?.(`${itemLabelSingular} excluído(a).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao excluir.');
    }
  };

  return (
    <div className="space-y-3">
      {/* Active saved doc indicator + quick actions */}
      <div className="siscom-liquid-subcard p-3.5 space-y-3">
        <SiscomSectionHeader
          title="Salvar e Continuar Depois"
          description="Guarde rascunhos em pastas para retomar quando precisar."
          meta={`${docs.length} ${docs.length === 1 ? 'salvo' : 'salvos'}`}
        />

        {activeDocId && activeDocTitle ? (
          <div className="rounded-xl bg-[#1A3828]/50 border border-[#7CB698]/35 p-2.5 space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.06em] font-semibold">
                  <span className="text-[#9BC9AE]">Aberto agora</span>
                  {hasUnsavedChanges && (
                    <span className="inline-flex items-center gap-1 normal-case tracking-normal font-medium text-[#E7C580]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#E7C580]" aria-hidden="true" />
                      Não salvo
                    </span>
                  )}
                </div>
                <div className="text-xs font-medium text-white truncate mt-0.5" title={activeDocTitle}>
                  {activeDocTitle}
                </div>
                {activeDocFolderId && folderNameById.get(activeDocFolderId) && (
                  <div className="text-[11px] text-[#B6C8BE] flex items-center gap-1 mt-0.5">
                    <Folder className="w-3 h-3 text-[#D8B870] shrink-0" />
                    <span className="truncate">{folderNameById.get(activeDocFolderId)}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onActiveDocChange(null)}
                title="Desvincular deste documento salvo"
                aria-label="Desvincular deste documento salvo"
                className="siscom-btn-ghost siscom-btn-icon sm:!w-7 sm:!h-7 sm:!min-w-[28px] sm:!min-h-[28px]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <SiscomPulseButton
                type="button"
                disabled={saving}
                loading={saving}
                confirmed={quickSavedPulse}
                spinnerTone={hasUnsavedChanges ? 'olive' : 'light'}
                icon={<Save className="w-3.5 h-3.5 shrink-0" />}
                label={hasUnsavedChanges ? 'Salvar' : 'Atualizar'}
                loadingLabel="Salvando..."
                confirmedLabel="Atualizado"
                onClick={() => void handleQuickUpdateActive()}
                className={`${hasUnsavedChanges ? 'siscom-btn-gold' : 'siscom-btn-primary'} siscom-btn-sm`}
              />
              <button
                type="button"
                onClick={openSaveDialog}
                className="siscom-btn-secondary siscom-btn-sm"
              >
                <FolderPlus className="w-3.5 h-3.5 shrink-0" />
                <span>Salvar cópia</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={openSaveDialog}
              className="siscom-btn-primary siscom-btn-sm"
            >
              <Save className="w-3.5 h-3.5 shrink-0" />
              <span>Salvar em pasta</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolderBox((v) => !v);
                setErrorMsg(null);
              }}
              className="siscom-btn-secondary siscom-btn-sm"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#D8B870] shrink-0" />
              <span>Nova pasta</span>
            </button>
          </div>
        )}

        {/* Save-in-folder dialog */}
        {showSaveForm && (
          <form
            onSubmit={(e) => void handleConfirmSaveAs(e)}
            className="rounded-xl bg-black/35 border border-[#D8B870]/35 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F3D797]">
                Salvar {itemLabelSingular.toLowerCase()}
              </span>
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                aria-label="Fechar formulário de salvamento"
                className="siscom-btn-ghost siscom-btn-icon sm:!w-7 sm:!h-7 sm:!min-w-[28px] sm:!min-h-[28px]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <input
              type="text"
              value={saveTitle}
              onChange={(e) => setSaveTitle(e.target.value)}
              placeholder={`Nome d${itemLabelSingular.toLowerCase().endsWith('a') ? 'a' : 'o'} ${itemLabelSingular.toLowerCase()}`}
              className="siscom-input w-full text-xs"
              autoFocus
            />

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-medium text-[#A8B8AF]">Pasta de destino</label>
                <button
                  type="button"
                  onClick={() => setShowInlineNewFolder((v) => !v)}
                  className="text-[11px] font-medium text-[#DFBC75] hover:text-[#F6DF9F] cursor-pointer transition-colors"
                >
                  {showInlineNewFolder ? 'Cancelar' : '+ Nova pasta'}
                </button>
              </div>
              <select
                value={saveFolderId}
                onChange={(e) => setSaveFolderId(e.target.value)}
                className="siscom-select w-full text-xs"
              >
                <option value="">Raiz (sem pasta)</option>
                {allFolderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {showInlineNewFolder && (
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={inlineNewFolderName}
                    onChange={(e) => setInlineNewFolderName(e.target.value)}
                    placeholder="Nome da nova pasta"
                    className="siscom-input flex-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateInlineFolder()}
                    className="siscom-btn-secondary siscom-btn-sm shrink-0"
                  >
                    Criar
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <SiscomPulseButton
                type="submit"
                disabled={saving}
                loading={saving}
                confirmed={saveAsPulse}
                icon={<Check className="w-3.5 h-3.5 shrink-0" />}
                label="Confirmar"
                loadingLabel="Salvando..."
                confirmedLabel="Salvo"
                className="siscom-btn-primary siscom-btn-sm"
              />
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="siscom-btn-secondary siscom-btn-sm"
              >
                Cancelar
              </button>
            </div>
          </form>
        )}

        {/* Create folder here box */}
        {showNewFolderBox && (
          <form
            onSubmit={(e) => void handleCreateFolderHere(e)}
            className="rounded-xl bg-black/35 border border-white/[0.14] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-[#C8D4CD]">
                Nova pasta em{' '}
                <strong className="text-[#F3D797]">
                  {breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1].name : 'Raiz'}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setShowNewFolderBox(false)}
                aria-label="Fechar nova pasta"
                className="siscom-btn-ghost siscom-btn-icon sm:!w-7 sm:!h-7 sm:!min-w-[28px] sm:!min-h-[28px]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                placeholder="Ex.: 2026, Apresentações, Despedidas..."
                className="siscom-input flex-1 text-xs"
                autoFocus
              />
              <button type="submit" className="siscom-btn-primary siscom-btn-sm shrink-0">
                Criar
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <SiscomAlert tone="error" onDismiss={() => setErrorMsg(null)}>
            {errorMsg}
          </SiscomAlert>
        )}
      </div>

      {/* Folder Explorer & Saved Docs List */}
      <div className="siscom-liquid-subcard p-3.5 space-y-3">
        <SiscomSectionHeader
          title={`Pastas e ${itemLabelPlural}`}
          action={
            <button
              type="button"
              onClick={() => setShowNewFolderBox((v) => !v)}
              title="Criar pasta aqui"
              className="siscom-btn-ghost siscom-btn-sm !px-2.5 text-[#9BC9AE] hover:text-white"
            >
              <FolderPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Pasta</span>
            </button>
          }
        />

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8E9F96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Buscar pastas ou ${itemLabelPlural.toLowerCase()}...`}
            className="siscom-input w-full text-xs !pl-9 !pr-8"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Limpar busca"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded text-[#9AA8A0] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Breadcrumb */}
        {!normalizedQuery && (
          <div className="flex items-center flex-wrap gap-1 text-[11px] text-[#A8B8AF]">
            <button
              type="button"
              onClick={() => setCurrentFolderId('')}
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded cursor-pointer ${
                currentFolderId === ''
                  ? 'bg-white/[0.1] text-white font-medium'
                  : 'hover:bg-white/[0.06] hover:text-white'
              }`}
            >
              <Home className="w-3 h-3" />
              Raiz
            </button>
            {breadcrumb.map((crumb, idx) => {
              const isLast = idx === breadcrumb.length - 1;
              return (
                <React.Fragment key={crumb.id}>
                  <ChevronRight className="w-3 h-3 opacity-50" />
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(crumb.id)}
                    className={`px-1.5 py-0.5 rounded max-w-[130px] truncate cursor-pointer ${
                      isLast
                        ? 'bg-white/[0.1] text-white font-medium'
                        : 'hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {crumb.name}
                  </button>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Folders list */}
        <SiscomLoadReveal loading={loadingArchive} rows={4} variant="compact">
        <ElasticScrollContainer className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
          {visibleFolders.map((folder) => {
            const counts = countItemsInFolder(folder.id);
            const isRenaming = renamingFolderId === folder.id;
            const isMoving = movingFolderId === folder.id;
            const isConfirmDel = confirmDeleteFolderId === folder.id;
            const excludeForMove = getDescendantModuleFolderIds(folders, folder.id);
            const moveOptions = buildModuleFolderTreeOptions(folders, excludeForMove);

            return (
              <div
                key={folder.id}
                className="rounded-lg bg-black/28 border border-white/[0.09] px-2.5 py-2 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentFolderId(folder.id);
                      setSearchQuery('');
                    }}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer group"
                  >
                    <Folder className="w-4 h-4 text-[#D8B870] shrink-0 group-hover:scale-105 transition-transform" />
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-[#EEF3F0] truncate">
                        {folder.name}
                      </div>
                      <div className="text-[10px] text-[#8FA197]">
                        {counts.docCount} {counts.docCount === 1 ? 'item' : 'itens'}
                        {counts.subFolders > 0
                          ? ` • ${counts.subFolders} ${counts.subFolders === 1 ? 'subpasta' : 'subpastas'}`
                          : ''}
                      </div>
                    </div>
                  </button>

                  <SiscomActionMenu
                    ariaLabel={`Opções da pasta ${folder.name}`}
                    triggerClassName="sm:!w-8 sm:!h-8 sm:!min-w-[32px] sm:!min-h-[32px]"
                    items={[
                      {
                        id: 'rename',
                        label: 'Renomear pasta',
                        icon: <Pencil className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setRenamingFolderId(folder.id);
                          setRenameFolderInput(folder.name);
                          setMovingFolderId(null);
                          setConfirmDeleteFolderId(null);
                        },
                      },
                      {
                        id: 'move',
                        label: 'Mover pasta',
                        icon: <FolderInput className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setMovingFolderId(folder.id);
                          setMoveFolderTarget(folder.parentId || '');
                          setRenamingFolderId(null);
                          setConfirmDeleteFolderId(null);
                        },
                      },
                      {
                        id: 'delete',
                        label: 'Excluir pasta',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        tone: 'danger',
                        dividerBefore: true,
                        holdToConfirm: true,
                        onSelect: () => void handleCommitFolderDelete(folder.id),
                      },
                    ]}
                  />
                </div>

                {isRenaming && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={renameFolderInput}
                      onChange={(e) => setRenameFolderInput(e.target.value)}
                      className="siscom-input flex-1 text-xs"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void handleCommitFolderRename(folder.id)}
                      className="siscom-btn-primary siscom-btn-sm shrink-0"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingFolderId(null)}
                      aria-label="Cancelar renomeação"
                      className="siscom-btn-secondary siscom-btn-icon shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {isMoving && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      value={moveFolderTarget}
                      onChange={(e) => setMoveFolderTarget(e.target.value)}
                      className="siscom-select flex-1 text-xs"
                    >
                      <option value="">Raiz</option>
                      {moveOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCommitFolderMove(folder.id)}
                      className="siscom-btn-primary siscom-btn-sm shrink-0"
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingFolderId(null)}
                      aria-label="Cancelar movimentação"
                      className="siscom-btn-secondary siscom-btn-icon shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {isConfirmDel && (
                  <div className="rounded-lg bg-red-950/55 border border-red-400/35 p-2.5 space-y-2">
                    <p className="text-[11px] text-red-100 leading-relaxed">
                      Excluir pasta "{folder.name}" e todo o conteúdo dentro dela?
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <SiscomHoldConfirmButton
                        onConfirm={() => void handleCommitFolderDelete(folder.id)}
                        label="Segure p/ excluir"
                        holdingLabel="Solte p/ cancelar"
                        className="siscom-btn-danger siscom-btn-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFolderId(null)}
                        className="siscom-btn-secondary siscom-btn-sm"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {/* Saved docs list */}
          {visibleDocs.map((item) => {
            const isActive = activeDocId === item.id;
            const isRenaming = renamingDocId === item.id;
            const isMoving = movingDocId === item.id;
            const isConfirmDel = confirmDeleteDocId === item.id;
            const folderLabel = item.folderId ? folderNameById.get(item.folderId) : null;

            return (
              <div
                key={item.id}
                className={`rounded-xl border px-2.5 py-2 space-y-1.5 transition-colors ${
                  isActive
                    ? 'bg-[#1D3E2D]/55 border-[#7CB698]/45'
                    : 'bg-black/28 border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenDoc(item)}
                    className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer py-0.5"
                  >
                    <FileText
                      className={`w-4 h-4 mt-0.5 shrink-0 ${
                        isActive ? 'text-[#9BC9AE]' : 'text-[#A8B8AF]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-[#EEF3F0] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10.5px] text-[#8FA197] truncate mt-0.5">
                        {formatArchiveTimestampPtBr(item.updatedAtMs)}
                        {item.summary ? ` • ${item.summary}` : ''}
                      </div>
                      {normalizedQuery && folderLabel && (
                        <div className="text-[10.5px] text-[#D8B870]/90 inline-flex items-center gap-1 mt-0.5">
                          <Folder className="w-3 h-3" />
                          <span>{folderLabel}</span>
                        </div>
                      )}
                    </div>
                  </button>

                  <SiscomActionMenu
                    ariaLabel={`Opções de ${item.title}`}
                    triggerClassName="sm:!w-8 sm:!h-8 sm:!min-w-[32px] sm:!min-h-[32px]"
                    items={[
                      {
                        id: 'open',
                        label: 'Abrir para editar',
                        icon: <FolderOpen className="w-3.5 h-3.5" />,
                        onSelect: () => onOpenDoc(item),
                      },
                      {
                        id: 'rename',
                        label: 'Renomear',
                        icon: <Pencil className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setRenamingDocId(item.id);
                          setRenameDocInput(item.title);
                          setMovingDocId(null);
                          setConfirmDeleteDocId(null);
                        },
                      },
                      {
                        id: 'move',
                        label: 'Mover para pasta',
                        icon: <FolderInput className="w-3.5 h-3.5" />,
                        onSelect: () => {
                          setMovingDocId(item.id);
                          setMoveDocTarget(item.folderId || '');
                          setRenamingDocId(null);
                          setConfirmDeleteDocId(null);
                        },
                      },
                      {
                        id: 'delete',
                        label: 'Excluir',
                        icon: <Trash2 className="w-3.5 h-3.5" />,
                        tone: 'danger',
                        dividerBefore: true,
                        holdToConfirm: true,
                        onSelect: () => void handleCommitDocDelete(item.id),
                      },
                    ]}
                  />
                </div>

                {isRenaming && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      value={renameDocInput}
                      onChange={(e) => setRenameDocInput(e.target.value)}
                      className="siscom-input flex-1 text-xs"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => void handleCommitDocRename(item.id)}
                      className="siscom-btn-primary siscom-btn-sm shrink-0"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingDocId(null)}
                      aria-label="Cancelar renomeação"
                      className="siscom-btn-secondary siscom-btn-icon shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {isMoving && (
                  <div className="flex items-center gap-1.5 pt-1">
                    <select
                      value={moveDocTarget}
                      onChange={(e) => setMoveDocTarget(e.target.value)}
                      className="siscom-select flex-1 text-xs"
                    >
                      <option value="">Raiz (sem pasta)</option>
                      {allFolderOptions.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleCommitDocMove(item.id)}
                      className="siscom-btn-primary siscom-btn-sm shrink-0"
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingDocId(null)}
                      aria-label="Cancelar movimentação"
                      className="siscom-btn-secondary siscom-btn-icon shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {isConfirmDel && (
                  <div className="rounded-lg bg-red-950/55 border border-red-400/35 p-2.5 space-y-2">
                    <p className="text-[11px] text-red-100 leading-relaxed">
                      Excluir "{item.title}" permanentemente?
                    </p>
                    <div className="grid grid-cols-2 gap-1.5">
                      <SiscomHoldConfirmButton
                        onConfirm={() => void handleCommitDocDelete(item.id)}
                        label="Segure p/ excluir"
                        holdingLabel="Solte p/ cancelar"
                        className="siscom-btn-danger siscom-btn-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDocId(null)}
                        className="siscom-btn-secondary siscom-btn-sm"
                      >
                        Cancelar
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {visibleFolders.length === 0 && visibleDocs.length === 0 && (
            <SiscomEmptyState
              compact
              icon={<FolderOpen className="w-4 h-4" />}
              title={
                normalizedQuery
                  ? 'Nenhum item encontrado'
                  : `Nenhum(a) ${itemLabelSingular.toLowerCase()} nesta pasta`
              }
              description={
                normalizedQuery
                  ? 'Tente ajustar o termo pesquisado.'
                  : 'Clique em "Salvar em pasta" acima para guardar seu rascunho e continuar depois.'
              }
            />
          )}
        </ElasticScrollContainer>
        </SiscomLoadReveal>
      </div>
    </div>
  );
}
