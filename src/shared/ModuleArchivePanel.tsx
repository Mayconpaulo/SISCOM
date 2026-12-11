import React, { useEffect, useMemo, useState } from 'react';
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

  useEffect(() => {
    return subscribeModuleArchive<TPayload>(moduleKind, uid, (snap) => {
      setFolders(snap.folders);
      setDocs(snap.docs);
    });
  }, [moduleKind, uid]);

  // If currently open folder was deleted, return to root
  useEffect(() => {
    if (currentFolderId && !folders.some((f) => f.id === currentFolderId)) {
      setCurrentFolderId('');
    }
  }, [currentFolderId, folders]);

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
      onActiveDocChange({ id: saved.id, title: saved.title, folderId: saved.folderId });
      onNotify?.(`"${saved.title}" atualizado com sucesso.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Não foi possível salvar.');
    } finally {
      setSaving(false);
    }
  };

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
      onActiveDocChange({ id: saved.id, title: saved.title, folderId: saved.folderId });
      setCurrentFolderId(saved.folderId);
      setShowSaveForm(false);
      onNotify?.(`"${saved.title}" salvo na pasta selecionada.`);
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
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Salvar e Continuar Depois
          </span>
          <span className="text-[10.5px] text-[#98A89F]">
            {docs.length} {docs.length === 1 ? 'salvo' : 'salvos'}
          </span>
        </div>

        {activeDocId && activeDocTitle ? (
          <div className="rounded-lg bg-[#224432]/45 border border-[#7CB698]/35 p-2 space-y-2">
            <div className="flex items-start justify-between gap-1.5">
              <div className="min-w-0">
                <div className="text-[10px] uppercase tracking-[0.06em] text-[#9BC9AE] font-semibold">
                  Aberto agora
                </div>
                <div className="text-[12px] font-medium text-white truncate" title={activeDocTitle}>
                  {activeDocTitle}
                </div>
                {activeDocFolderId && folderNameById.get(activeDocFolderId) && (
                  <div className="text-[10.5px] text-[#B6C8BE] flex items-center gap-1 mt-0.5">
                    <Folder className="w-3 h-3 text-[#D8B870] shrink-0" />
                    <span className="truncate">{folderNameById.get(activeDocFolderId)}</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => onActiveDocChange(null)}
                title="Desvincular deste documento salvo"
                className="p-1 rounded text-[#A6B8AE] hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleQuickUpdateActive()}
                className="siscom-btn-primary text-[11.5px] py-1.5 inline-flex items-center justify-center gap-1"
              >
                <Save className="w-3.5 h-3.5" />
                {saving ? 'Salvando...' : 'Atualizar'}
              </button>
              <button
                type="button"
                onClick={openSaveDialog}
                className="siscom-btn-secondary text-[11.5px] py-1.5 inline-flex items-center justify-center gap-1"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                Salvar cópia
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={openSaveDialog}
              className="siscom-btn-primary text-xs py-2 inline-flex items-center justify-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Salvar em pasta
            </button>
            <button
              type="button"
              onClick={() => {
                setShowNewFolderBox((v) => !v);
                setErrorMsg(null);
              }}
              className="siscom-btn-secondary text-xs py-2 inline-flex items-center justify-center gap-1.5"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#D8B870]" />
              Nova pasta
            </button>
          </div>
        )}

        {/* Save-in-folder dialog */}
        {showSaveForm && (
          <form
            onSubmit={(e) => void handleConfirmSaveAs(e)}
            className="rounded-lg bg-black/35 border border-[#D8B870]/35 p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold text-[#F3D797]">
                Salvar {itemLabelSingular.toLowerCase()}
              </span>
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="p-0.5 text-[#9AA8A0] hover:text-white cursor-pointer"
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

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-[10.5px] text-[#A8B8AF]">Pasta de destino</label>
                <button
                  type="button"
                  onClick={() => setShowInlineNewFolder((v) => !v)}
                  className="text-[10.5px] text-[#D8B870] hover:underline cursor-pointer"
                >
                  {showInlineNewFolder ? 'Cancelar' : '+ Nova pasta'}
                </button>
              </div>
              <select
                value={saveFolderId}
                onChange={(e) => setSaveFolderId(e.target.value)}
                className="siscom-input w-full text-xs"
              >
                <option value="">Raiz (sem pasta)</option>
                {allFolderOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>

              {showInlineNewFolder && (
                <div className="flex items-center gap-1 pt-1">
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
                    className="siscom-btn-secondary text-xs px-2.5 py-1.5 shrink-0"
                  >
                    Criar
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="submit"
                disabled={saving}
                className="siscom-btn-primary text-xs py-1.5 inline-flex items-center justify-center gap-1"
              >
                <Check className="w-3.5 h-3.5" />
                {saving ? 'Salvando...' : 'Confirmar'}
              </button>
              <button
                type="button"
                onClick={() => setShowSaveForm(false)}
                className="siscom-btn-secondary text-xs py-1.5"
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
            className="rounded-lg bg-black/35 border border-white/[0.14] p-2 space-y-1.5"
          >
            <div className="text-[10.5px] text-[#C8D4CD]">
              Nova pasta em{' '}
              <strong className="text-[#F3D797]">
                {breadcrumb.length > 0 ? breadcrumb[breadcrumb.length - 1].name : 'Raiz'}
              </strong>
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
              <button type="submit" className="siscom-btn-primary text-xs px-2.5 py-1.5 shrink-0">
                Criar
              </button>
            </div>
          </form>
        )}

        {errorMsg && (
          <div className="rounded-lg bg-red-950/60 border border-red-400/35 px-2.5 py-1.5 text-[11px] text-red-200">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Folder Explorer & Saved Docs List */}
      <div className="siscom-liquid-subcard rounded-xl p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#D8B870]">
            Pastas e {itemLabelPlural}
          </span>
          <button
            type="button"
            onClick={() => setShowNewFolderBox((v) => !v)}
            title="Criar pasta aqui"
            className="text-[11px] text-[#9BC9AE] hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            Pasta
          </button>
        </div>

        {/* Search */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#8E9F96] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Buscar pastas ou ${itemLabelPlural.toLowerCase()}...`}
            className="siscom-input w-full text-xs !pl-8 !pr-7"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9AA8A0] hover:text-white cursor-pointer"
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
        <div className="space-y-1.5 max-h-[340px] overflow-y-auto pr-0.5">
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

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingFolderId(folder.id);
                        setRenameFolderInput(folder.name);
                        setMovingFolderId(null);
                        setConfirmDeleteFolderId(null);
                      }}
                      title="Renomear pasta"
                      className="p-1 rounded hover:bg-white/10 text-[#9FB0A7] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovingFolderId(folder.id);
                        setMoveFolderTarget(folder.parentId || '');
                        setRenamingFolderId(null);
                        setConfirmDeleteFolderId(null);
                      }}
                      title="Mover pasta"
                      className="p-1 rounded hover:bg-white/10 text-[#9FB0A7] hover:text-white cursor-pointer"
                    >
                      <FolderInput className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteFolderId(folder.id);
                        setRenamingFolderId(null);
                        setMovingFolderId(null);
                      }}
                      title="Excluir pasta"
                      className="p-1 rounded hover:bg-red-900/40 text-red-300/80 hover:text-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {isRenaming && (
                  <div className="flex items-center gap-1 pt-1">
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
                      className="siscom-btn-primary text-[11px] px-2 py-1"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingFolderId(null)}
                      className="siscom-btn-secondary text-[11px] px-2 py-1"
                    >
                      X
                    </button>
                  </div>
                )}

                {isMoving && (
                  <div className="flex items-center gap-1 pt-1">
                    <select
                      value={moveFolderTarget}
                      onChange={(e) => setMoveFolderTarget(e.target.value)}
                      className="siscom-input flex-1 text-xs"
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
                      className="siscom-btn-primary text-[11px] px-2 py-1"
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingFolderId(null)}
                      className="siscom-btn-secondary text-[11px] px-2 py-1"
                    >
                      X
                    </button>
                  </div>
                )}

                {isConfirmDel && (
                  <div className="rounded bg-red-950/55 border border-red-400/35 p-2 space-y-1.5">
                    <p className="text-[10.5px] text-red-100">
                      Excluir pasta "{folder.name}" e todo o conteúdo dentro dela?
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCommitFolderDelete(folder.id)}
                        className="py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Excluir
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteFolderId(null)}
                        className="py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] cursor-pointer"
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
                className={`rounded-lg border px-2.5 py-2 space-y-1.5 transition-colors ${
                  isActive
                    ? 'bg-[#224432]/50 border-[#7CB698]/45'
                    : 'bg-black/28 border-white/[0.08] hover:border-white/[0.18]'
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenDoc(item)}
                    className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <FileText
                      className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${
                        isActive ? 'text-[#9BC9AE]' : 'text-[#A8B8AF]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-[12px] font-medium text-[#EEF3F0] truncate">
                        {item.title}
                      </div>
                      <div className="text-[10px] text-[#8FA197] truncate">
                        {formatArchiveTimestampPtBr(item.updatedAtMs)}
                        {item.summary ? ` • ${item.summary}` : ''}
                      </div>
                      {normalizedQuery && folderLabel && (
                        <div className="text-[10px] text-[#D8B870]/90 inline-flex items-center gap-1 mt-0.5">
                          <Folder className="w-2.5 h-2.5" />
                          <span>{folderLabel}</span>
                        </div>
                      )}
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onOpenDoc(item)}
                      title="Abrir para continuar editando"
                      className="p-1 rounded hover:bg-white/10 text-[#DCE6E0] cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingDocId(item.id);
                        setRenameDocInput(item.title);
                        setMovingDocId(null);
                        setConfirmDeleteDocId(null);
                      }}
                      title="Renomear"
                      className="p-1 rounded hover:bg-white/10 text-[#9FB0A7] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMovingDocId(item.id);
                        setMoveDocTarget(item.folderId || '');
                        setRenamingDocId(null);
                        setConfirmDeleteDocId(null);
                      }}
                      title="Mover para outra pasta"
                      className="p-1 rounded hover:bg-white/10 text-[#9FB0A7] hover:text-white cursor-pointer"
                    >
                      <FolderInput className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteDocId(item.id);
                        setRenamingDocId(null);
                        setMovingDocId(null);
                      }}
                      title="Excluir"
                      className="p-1 rounded hover:bg-red-900/40 text-red-300/80 hover:text-red-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {isRenaming && (
                  <div className="flex items-center gap-1 pt-1">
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
                      className="siscom-btn-primary text-[11px] px-2 py-1"
                    >
                      OK
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingDocId(null)}
                      className="siscom-btn-secondary text-[11px] px-2 py-1"
                    >
                      X
                    </button>
                  </div>
                )}

                {isMoving && (
                  <div className="flex items-center gap-1 pt-1">
                    <select
                      value={moveDocTarget}
                      onChange={(e) => setMoveDocTarget(e.target.value)}
                      className="siscom-input flex-1 text-xs"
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
                      className="siscom-btn-primary text-[11px] px-2 py-1"
                    >
                      Mover
                    </button>
                    <button
                      type="button"
                      onClick={() => setMovingDocId(null)}
                      className="siscom-btn-secondary text-[11px] px-2 py-1"
                    >
                      X
                    </button>
                  </div>
                )}

                {isConfirmDel && (
                  <div className="rounded bg-red-950/55 border border-red-400/35 p-2 space-y-1.5">
                    <p className="text-[10.5px] text-red-100">
                      Excluir "{item.title}" permanentemente?
                    </p>
                    <div className="grid grid-cols-2 gap-1">
                      <button
                        type="button"
                        onClick={() => void handleCommitDocDelete(item.id)}
                        className="py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Excluir
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteDocId(null)}
                        className="py-1 rounded bg-white/10 hover:bg-white/20 text-white text-[11px] cursor-pointer"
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
            <div className="rounded-lg border border-dashed border-white/[0.12] px-3 py-4 text-center space-y-1">
              <p className="text-[11.5px] text-[#9FB0A7]">
                {normalizedQuery
                  ? 'Nenhum item encontrado para esta busca.'
                  : `Nenhum(a) ${itemLabelSingular.toLowerCase()} salvo(a) nesta pasta.`}
              </p>
              {!normalizedQuery && (
                <p className="text-[10.5px] text-[#7E9187]">
                  Clique em "Salvar em pasta" acima para guardar seu rascunho e continuar depois.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
