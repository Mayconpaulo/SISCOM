import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  History,
  KeyRound,
  Power,
  Search,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../core/auth/AuthContext';
import {
  ALL_MODULE_KEYS,
  MODULE_LABELS,
  MODULE_PERM_FIELD,
  ModuleKey,
  ModulePermissions,
  UserAccount,
  createManagedUserAccount,
  formatAuthErrorPtBr,
  isFirebaseAuthOperationNotAllowed,
  removeManagedUser,
  resolveModulePermissionFlag,
  toggleUserActiveStatus,
  toggleUserModulePermission,
  updateOwnAdminProfile,
} from '../../core/auth/authService';
import {
  ACTIVITY_MODULE_LABELS,
  ActivityLogRecord,
  ActivityModule,
  subscribeActivityLogs,
} from '../../core/audit/activityLogger';
import { FIREBASE_PROJECT_ID } from '../../core/auth/firebase';
import {
  TabletWorkspaceDrawer,
  WorkspaceSplitLayout,
} from '../../shared/WorkspaceSplitLayout';
import {
  TabletRibbonButton,
  TabletRibbonDivider,
  TabletRibbonGroup,
  TabletRibbonRow,
  TabletRibbonSegment,
} from '../../shared/TabletRibbonPrimitives';
import {
  BlurSwapIcon,
  ElasticScrollContainer,
  SiscomActionMenu,
  SiscomAlert,
  SiscomElasticSwitch,
  SiscomEmptyState,
  SiscomLoadReveal,
  SiscomPulseButton,
  SiscomRollingNumber,
  SiscomSectionHeader,
  SiscomSegmentedTabs,
  useSavePulse,
} from '../../shared/ui';

type AdminMainTab = 'contas' | 'historico';

const HISTORY_MODULES: ActivityModule[] = [
  'auth',
  'admin',
  'relatorio',
  'crachas',
  'prismas',
  'cartoes',
  'alteracao',
  'referencia',
  'roteiros',
  'documentos',
  'agenda',
  'arquivo',
  'carometro',
];

function formatActivityTimestamp(log: ActivityLogRecord): string {
  const date = log.createdAt?.toDate?.();
  if (!date) return 'Agora';
  return date.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeSearchText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const DEFAULT_NEW_USER_PERMS: ModulePermissions = {
  permPrismas: true,
  permCrachas: true,
  permAlteracao: false,
  permReferencia: true,
  permRoteiros: true,
  permDocumentos: false,
  permCartoes: false,
  permRelatorio: true,
  permAgenda: true,
  permArquivo: true,
  permCarometro: true,
};

export function AdminPanel() {
  const { firebaseUser, account, managedUsers } = useAuth();

  const isGoogleAdminSession = Boolean(
    firebaseUser?.providerData.some((p) => p.providerId === 'google.com') &&
      !firebaseUser?.email?.endsWith('@siscom.app')
  );

  // Admin self-profile form
  const [ownUsername, setOwnUsername] = useState(
    isGoogleAdminSession ? 'admin' : account?.username || 'admin'
  );
  const [ownDisplayName, setOwnDisplayName] = useState(account?.displayName || 'Administrador');
  const [ownCurrentPassword, setOwnCurrentPassword] = useState('');
  const [ownNewPassword, setOwnNewPassword] = useState('');
  const [savingOwn, setSavingOwn] = useState(false);

  // Create new login form (4 questions: Posto/graduação, Nome de guerra, Senha, Perfil)
  const [newRank, setNewRank] = useState('');
  const [newWarName, setNewWarName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'user' | 'admin'>('user');
  const [newPerms, setNewPerms] = useState<ModulePermissions>(DEFAULT_NEW_USER_PERMS);
  const [creatingUser, setCreatingUser] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsEmailSetup, setNeedsEmailSetup] = useState(false);
  const [pendingPerms, setPendingPerms] = useState<Record<string, boolean>>({});
  const [pendingActive, setPendingActive] = useState<Record<string, boolean>>({});

  // Admin main tab & real-time activity history
  const [activeTab, setActiveTab] = useState<AdminMainTab>('contas');
  const [activityLogs, setActivityLogs] = useState<ActivityLogRecord[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [filterAccount, setFilterAccount] = useState<string>('all');
  const [filterModule, setFilterModule] = useState<string>('all');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [tabletDrawer, setTabletDrawer] = useState<'own' | 'create' | null>(null);
  const [expandedUserUid, setExpandedUserUid] = useState<string | null>(null);
  const { pulsed: ownSavedPulse, triggerPulse: triggerOwnSavedPulse } = useSavePulse(1500);
  const { pulsed: userCreatedPulse, triggerPulse: triggerUserCreatedPulse } = useSavePulse(1500);

  useEffect(() => {
    if (!account) return;
    if (!isGoogleAdminSession) {
      setOwnUsername(account.username);
    }
    setOwnDisplayName(account.displayName);
  }, [account, isGoogleAdminSession]);

  useEffect(() => {
    if (!firebaseUser || account?.role !== 'admin') {
      setActivityLogs([]);
      setLoadingLogs(false);
      return;
    }

    setLoadingLogs(true);
    setLogsError(null);
    const unsub = subscribeActivityLogs(
      (logs) => {
        setActivityLogs(logs);
        setLoadingLogs(false);
      },
      () => {
        setLogsError('Não foi possível carregar o histórico de ações.');
        setLoadingLogs(false);
      },
      300
    );

    return () => unsub();
  }, [firebaseUser, account?.role]);

  const accountFilterOptions = useMemo(() => {
    const map = new Map<string, { uid: string; label: string; username: string }>();
    for (const u of managedUsers) {
      map.set(u.uid, {
        uid: u.uid,
        label: u.displayName || u.username,
        username: u.username,
      });
    }
    for (const log of activityLogs) {
      if (!map.has(log.actorUid)) {
        map.set(log.actorUid, {
          uid: log.actorUid,
          label: log.actorDisplayName || log.actorUsername,
          username: log.actorUsername,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
  }, [managedUsers, activityLogs]);

  const filteredLogs = useMemo(() => {
    const q = normalizeSearchText(historySearch);
    const myUid = firebaseUser?.uid || '';
    return activityLogs.filter((log) => {
      if (filterAccount === 'others' && log.actorUid === myUid) return false;
      if (filterAccount !== 'all' && filterAccount !== 'others' && log.actorUid !== filterAccount) {
        return false;
      }
      if (filterModule !== 'all' && log.module !== filterModule) return false;
      if (q) {
        const hay = normalizeSearchText(
          [
            log.actorDisplayName,
            log.actorUsername,
            ACTIVITY_MODULE_LABELS[log.module] || log.module,
            log.summary,
            log.detail,
          ].join(' ')
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activityLogs, filterAccount, filterModule, historySearch, firebaseUser?.uid]);

  if (!firebaseUser || !account || account.role !== 'admin') {
    return null;
  }

  const handleSaveOwnProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingOwn(true);
    setNotice(null);
    setErrorMsg(null);
    setNeedsEmailSetup(false);
    try {
      const result = await updateOwnAdminProfile({
        currentUser: firebaseUser,
        currentAccount: account,
        newUsername: ownUsername,
        newDisplayName: ownDisplayName,
        currentPassword: ownCurrentPassword,
        newPassword: ownNewPassword,
      });
      setOwnCurrentPassword('');
      setOwnNewPassword('');
      triggerOwnSavedPulse();
      if (result.mode === 'created_secondary') {
        setNotice(`Login admin "${result.username}" criado. Já pode entrar com usuário e senha.`);
      } else if (result.mode === 'migrated_username') {
        setNotice(`Usuário atualizado para "${result.username}".`);
      }
      setTabletDrawer(null);
    } catch (err) {
      if (isFirebaseAuthOperationNotAllowed(err)) {
        setNeedsEmailSetup(true);
      }
      setErrorMsg(formatAuthErrorPtBr(err));
    } finally {
      setSavingOwn(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingUser(true);
    setNotice(null);
    setErrorMsg(null);
    setNeedsEmailSetup(false);
    try {
      const rankClean = newRank.trim();
      const warClean = newWarName.trim();
      const displayName = rankClean ? `${rankClean} ${warClean}` : warClean;
      const created = await createManagedUserAccount({
        adminUser: firebaseUser,
        adminAccount: account,
        username: warClean,
        displayName,
        password: newPassword,
        role: newRole,
        permissions: newPerms,
      });
      setNewRank('');
      setNewWarName('');
      setNewPassword('');
      setNewRole('user');
      setNewPerms(DEFAULT_NEW_USER_PERMS);
      triggerUserCreatedPulse();
      setNotice(`Login criado: ${created.displayName} (entrar com "${warClean}" ou "${created.username}").`);
      setTabletDrawer(null);
    } catch (err) {
      if (isFirebaseAuthOperationNotAllowed(err)) {
        setNeedsEmailSetup(true);
      }
      setErrorMsg(formatAuthErrorPtBr(err));
    } finally {
      setCreatingUser(false);
    }
  };

  const handleTogglePerm = async (target: UserAccount, mod: ModuleKey, checked: boolean) => {
    const key = `${target.uid}:${mod}`;
    setErrorMsg(null);
    setPendingPerms((prev) => ({ ...prev, [key]: checked }));
    try {
      await toggleUserModulePermission(target, mod, checked);
    } catch (err) {
      setErrorMsg(formatAuthErrorPtBr(err));
    } finally {
      setPendingPerms((prev) => {
        if (!(key in prev)) return prev;
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleToggleActive = async (target: UserAccount) => {
    const nextActive = !target.active;
    setErrorMsg(null);
    setPendingActive((prev) => ({ ...prev, [target.uid]: nextActive }));
    try {
      await toggleUserActiveStatus(target, nextActive);
    } catch (err) {
      setErrorMsg(formatAuthErrorPtBr(err));
    } finally {
      setPendingActive((prev) => {
        if (!(target.uid in prev)) return prev;
        const next = { ...prev };
        delete next[target.uid];
        return next;
      });
    }
  };

  const handleDeleteUser = async (target: UserAccount) => {
    setErrorMsg(null);
    try {
      await removeManagedUser(target);
      setNotice(`Login "${target.username}" removido.`);
    } catch (err) {
      setErrorMsg(formatAuthErrorPtBr(err));
    }
  };

  const ownAdminFormContent = (
    <form onSubmit={handleSaveOwnProfile} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label htmlFor="admin-own-user" className="siscom-field-label !text-[11px]">
            Usuário / Nome de guerra
          </label>
          <input
            id="admin-own-user"
            type="text"
            value={ownUsername}
            onChange={(e) => setOwnUsername(e.target.value)}
            placeholder="admin"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="admin-own-name" className="siscom-field-label !text-[11px]">
            Posto/graduação + Nome de guerra
          </label>
          <input
            id="admin-own-name"
            type="text"
            value={ownDisplayName}
            onChange={(e) => setOwnDisplayName(e.target.value)}
            placeholder="ex: Sgt Paulo Silva"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>

        {!isGoogleAdminSession && (
          <div className="space-y-1.5">
            <label htmlFor="admin-curr-pass" className="siscom-field-label !text-[11px]">
              Senha atual (ao alterar login/senha)
            </label>
            <input
              id="admin-curr-pass"
              type="password"
              value={ownCurrentPassword}
              onChange={(e) => setOwnCurrentPassword(e.target.value)}
              placeholder="••••••"
              className="siscom-input !min-h-[40px] text-xs"
            />
          </div>
        )}

        <div className={`space-y-1.5 ${isGoogleAdminSession ? 'sm:col-span-2' : ''}`}>
          <label htmlFor="admin-new-pass" className="siscom-field-label !text-[11px]">
            {isGoogleAdminSession ? 'Definir senha (mín. 6 caracteres)' : 'Nova senha (opcional)'}
          </label>
          <input
            id="admin-new-pass"
            type="password"
            value={ownNewPassword}
            onChange={(e) => setOwnNewPassword(e.target.value)}
            placeholder="••••••"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>
      </div>

      <SiscomPulseButton
        type="submit"
        loading={savingOwn}
        confirmed={ownSavedPulse}
        icon={<Shield className="w-3.5 h-3.5" />}
        label="Salvar login admin"
        loadingLabel="Salvando..."
        confirmedLabel="Salvo"
        className="siscom-btn siscom-btn-primary text-xs"
      />
    </form>
  );

  const createUserFormContent = (
    <form onSubmit={handleCreateUser} className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <label htmlFor="new-user-rank" className="siscom-field-label !text-[11px]">
            1. Posto/graduação
          </label>
          <input
            id="new-user-rank"
            type="text"
            required
            value={newRank}
            onChange={(e) => setNewRank(e.target.value)}
            placeholder="ex: Sgt"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-user-warname" className="siscom-field-label !text-[11px]">
            2. Nome de guerra
          </label>
          <input
            id="new-user-warname"
            type="text"
            required
            value={newWarName}
            onChange={(e) => setNewWarName(e.target.value)}
            placeholder="ex: Paulo Silva"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-user-pass" className="siscom-field-label !text-[11px]">
            3. Senha
          </label>
          <input
            id="new-user-pass"
            type="password"
            required
            minLength={6}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="mín. 6 caracteres"
            className="siscom-input !min-h-[40px] text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="new-user-role" className="siscom-field-label !text-[11px]">
            4. Perfil
          </label>
          <select
            id="new-user-role"
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as 'user' | 'admin')}
            className="siscom-select text-xs"
          >
            <option value="user">Usuário</option>
            <option value="admin">Administrador</option>
          </select>
        </div>
      </div>

      <div className="space-y-2 pt-0.5">
        <span className="siscom-field-label !text-[11px]">Funções liberadas</span>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {ALL_MODULE_KEYS.map((mod) => {
            const field = MODULE_PERM_FIELD[mod];
            const checked = Boolean(newPerms[field]);
            return (
              <div
                key={mod}
                onClick={() =>
                  setNewPerms((prev) => ({ ...prev, [field]: !checked }))
                }
                className="min-h-[34px] inline-flex items-center gap-2 text-xs text-[#E4EAE6] cursor-pointer select-none"
              >
                <SiscomElasticSwitch
                  size="sm"
                  checked={checked}
                  onChange={(next) =>
                    setNewPerms((prev) => ({ ...prev, [field]: next }))
                  }
                  ariaLabel={`Liberar ${MODULE_LABELS[mod]}`}
                />
                <span>{MODULE_LABELS[mod]}</span>
              </div>
            );
          })}
        </div>
      </div>

      <SiscomPulseButton
        type="submit"
        loading={creatingUser}
        confirmed={userCreatedPulse}
        spinnerTone="gold"
        icon={<UserPlus className="w-3.5 h-3.5" />}
        label="Criar login"
        loadingLabel="Criando..."
        confirmedLabel="Login criado"
        className="siscom-btn siscom-btn-gold text-xs"
      />
    </form>
  );

  const activeTabletDrawer: TabletWorkspaceDrawer | null =
    tabletDrawer === 'own'
      ? {
          title: isGoogleAdminSession ? 'Criar / Configurar Login Admin' : 'Meu Login Admin',
          position: 'top',
          onClose: () => setTabletDrawer(null),
          content: ownAdminFormContent,
        }
      : tabletDrawer === 'create'
        ? {
            title: 'Criar Novo Login',
            position: 'top',
            onClose: () => setTabletDrawer(null),
            content: createUserFormContent,
          }
        : null;

  return (
    <WorkspaceSplitLayout
      sidebarWidthClass="lg:w-[400px] xl:w-[435px]"
      tabletSingleBarPosition="top"
      tabletDrawer={activeTabletDrawer}
      tabletTopBar={
        <TabletRibbonRow>
          <TabletRibbonGroup>
            <TabletRibbonButton
              icon={<KeyRound className="w-4 h-4 text-[#E5C17B]" />}
              variant={tabletDrawer === 'own' ? 'active' : 'default'}
              chevron
              open={tabletDrawer === 'own'}
              onClick={() => setTabletDrawer((prev) => (prev === 'own' ? null : 'own'))}
            >
              {isGoogleAdminSession ? 'Login Admin' : 'Meu Login'}
            </TabletRibbonButton>
            <TabletRibbonButton
              icon={<UserPlus className="w-4 h-4" />}
              variant={tabletDrawer === 'create' ? 'active' : 'gold'}
              chevron
              open={tabletDrawer === 'create'}
              onClick={() => setTabletDrawer((prev) => (prev === 'create' ? null : 'create'))}
            >
              Novo Login
            </TabletRibbonButton>
          </TabletRibbonGroup>

          <TabletRibbonDivider />

          <TabletRibbonGroup>
            <TabletRibbonSegment
              ariaLabel="Seções do painel administrativo"
              options={[
                { value: 'contas', label: `Contas (${managedUsers.length})` },
                { value: 'historico', label: `Histórico (${activityLogs.length})` },
              ]}
              value={activeTab}
              onChange={(val) => setActiveTab(val as AdminMainTab)}
            />
          </TabletRibbonGroup>
        </TabletRibbonRow>
      }
      sidebar={
        <div className="space-y-5">
          {/* Meu Login de Administrador */}
          <section className="metal-surface rounded-xl p-4 sm:p-5 space-y-4">
            <SiscomSectionHeader
              divider
              icon={<KeyRound className="w-4 h-4" />}
              title={isGoogleAdminSession ? 'Criar / Configurar Login Admin' : 'Meu Login Admin'}
              description="Atualize suas credenciais de acesso administrativo."
            />

            {ownAdminFormContent}
          </section>

          {/* Novo Login */}
          <section className="metal-surface rounded-xl p-5 sm:p-6 space-y-4">
            <SiscomSectionHeader
              divider
              icon={<UserPlus className="w-4 h-4 text-[#83B499]" />}
              title="Criar Novo Login"
              description="Cadastre uma conta e defina quais módulos ela poderá acessar."
            />

            {createUserFormContent}
          </section>
        </div>
      }
    >
      <div className="space-y-5">
        <AnimatePresence>
          {(notice || errorMsg) && (
            <SiscomAlert
              tone={errorMsg ? 'error' : 'success'}
              onDismiss={() => {
                setNotice(null);
                setErrorMsg(null);
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{errorMsg || notice}</span>
                {needsEmailSetup && (
                  <a
                    href={`https://console.firebase.google.com/project/${FIREBASE_PROJECT_ID}/authentication/providers`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#E5C17B] underline font-medium"
                  >
                    <span>Ativar E-mail/senha no Firebase</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </SiscomAlert>
          )}
        </AnimatePresence>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <SiscomSegmentedTabs
            layoutId="admin-panel-tabs"
            ariaLabel="Seções do painel administrativo"
            options={[
              {
                value: 'contas',
                label: (
                  <span className="inline-flex items-baseline gap-1">
                    <span>Contas</span>
                    <span className="opacity-80 font-mono text-[11px]">
                      (<SiscomRollingNumber value={managedUsers.length} />)
                    </span>
                  </span>
                ),
              },
              {
                value: 'historico',
                label: (
                  <span className="inline-flex items-baseline gap-1">
                    <span>Histórico</span>
                    <span className="opacity-80 font-mono text-[11px]">
                      (<SiscomRollingNumber value={activityLogs.length} />)
                    </span>
                  </span>
                ),
              },
            ]}
            value={activeTab}
            onChange={(val) => setActiveTab(val as AdminMainTab)}
          />
        </div>

        {activeTab === 'contas' ? (
          /* Lista em Tempo Real com Checkboxes */
          <section className="metal-surface rounded-xl p-5 sm:p-6 space-y-4">
          <SiscomSectionHeader
            divider
            icon={<Users className="w-4 h-4" />}
            title="Logins e Permissões"
            description="Ative ou revogue o acesso de cada conta aos módulos em tempo real."
            meta={
              <span className="inline-flex items-baseline gap-1">
                <SiscomRollingNumber value={managedUsers.length} />
                <span>conta{managedUsers.length === 1 ? '' : 's'}</span>
              </span>
            }
          />

          {/* Mobile Compact Account Cards (Rules 4, 8, 9 — 44px targets + overflow menu) */}
          <ElasticScrollContainer
            className="md:hidden max-h-[65vh] overflow-y-auto pr-0.5"
            innerClassName="space-y-2.5"
          >
            {managedUsers.map((u) => {
              const isSelf = u.uid === firebaseUser.uid;
              const isActive = u.uid in pendingActive ? pendingActive[u.uid] : u.active;
              const isExpanded = expandedUserUid === u.uid;
              const enabledCount = ALL_MODULE_KEYS.filter((mod) => {
                const permKey = `${u.uid}:${mod}`;
                return permKey in pendingPerms
                  ? pendingPerms[permKey]
                  : resolveModulePermissionFlag(u, mod);
              }).length;

              return (
                <div
                  key={u.uid}
                  className="rounded-xl border border-white/[0.1] bg-white/[0.025] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-semibold text-[#EEF3F0] truncate">
                          {u.displayName}
                        </span>
                        {u.role === 'admin' && (
                          <span className="text-[10px] font-mono uppercase text-[#E5C17B]">
                            · Admin
                          </span>
                        )}
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            isActive
                              ? 'bg-[#2D5A43]/30 text-[#A7D3BA] border-[#83B499]/35'
                              : 'bg-red-950/40 text-red-200 border-red-400/30'
                          }`}
                        >
                          {isActive ? 'Ativa' : 'Inativa'}
                        </span>
                      </div>
                      <p className="text-[11px] font-mono text-[#98A89F] mt-0.5">
                        @{u.username}
                      </p>
                    </div>

                    {!isSelf && (
                      <SiscomActionMenu
                        ariaLabel={`Ações para ${u.username}`}
                        items={[
                          {
                            id: 'toggle-active',
                            label: isActive ? 'Desativar conta' : 'Ativar conta',
                            icon: <Power className="w-3.5 h-3.5 text-[#E5C17B]" />,
                            onSelect: () => void handleToggleActive(u),
                          },
                          {
                            id: 'delete',
                            label: 'Remover conta',
                            icon: <Trash2 className="w-3.5 h-3.5" />,
                            tone: 'danger',
                            dividerBefore: true,
                            holdToConfirm: true,
                            onSelect: () => void handleDeleteUser(u),
                          },
                        ]}
                      />
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedUserUid((prev) => (prev === u.uid ? null : u.uid))}
                    className="w-full min-h-[44px] px-3 rounded-lg border border-white/[0.08] bg-black/25 flex items-center justify-between text-xs text-[#C6D4CC] hover:text-white cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <SlidersHorizontal className="w-3.5 h-3.5 text-[#83B499]" />
                      <span className="inline-flex items-baseline">
                        Permissões (<SiscomRollingNumber value={enabledCount} />/{ALL_MODULE_KEYS.length})
                      </span>
                    </span>
                    <BlurSwapIcon iconKey={isExpanded ? 'open' : 'closed'}>
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4 text-[#98A89F]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#98A89F]" />
                      )}
                    </BlurSwapIcon>
                  </button>

                  {isExpanded && (
                    <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/[0.06]">
                      {ALL_MODULE_KEYS.map((mod) => {
                        const permKey = `${u.uid}:${mod}`;
                        const checked =
                          permKey in pendingPerms
                            ? pendingPerms[permKey]
                            : resolveModulePermissionFlag(u, mod);
                        return (
                          <div
                            key={mod}
                            onClick={() => handleTogglePerm(u, mod, !checked)}
                            className="min-h-[44px] px-2.5 rounded-lg bg-white/[0.025] border border-white/[0.06] inline-flex items-center justify-between gap-2 text-xs text-[#E4EAE6] cursor-pointer select-none"
                          >
                            <span className="truncate">{MODULE_LABELS[mod]}</span>
                            <SiscomElasticSwitch
                              size="sm"
                              checked={checked}
                              onChange={(next) => handleTogglePerm(u, mod, next)}
                              ariaLabel={`${MODULE_LABELS[mod]} para ${u.username}`}
                            />
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </ElasticScrollContainer>

          {/* Desktop Permission Matrix with Discreet Action Menu (Rule 9) */}
          <div className="hidden md:block overflow-x-auto -mx-2 px-2">
            <table className="siscom-table min-w-[680px]">
              <thead>
                <tr>
                  <th className="pr-3">Usuário</th>
                  <th className="px-2 text-center">Ativo</th>
                  {ALL_MODULE_KEYS.map((mod) => (
                    <th key={mod} className="px-2 text-center">
                      {MODULE_LABELS[mod]}
                    </th>
                  ))}
                  <th className="pl-2 text-right">Ações</th>
                </tr>
              </thead>
              <tbody>
                {managedUsers.map((u) => {
                  const isSelf = u.uid === firebaseUser.uid;
                  const isActive = u.uid in pendingActive ? pendingActive[u.uid] : u.active;
                  return (
                    <tr key={u.uid}>
                      <td className="py-3 pr-3">
                        <div className="flex items-baseline gap-2 flex-wrap">
                          <span className="font-semibold text-[#E4EAE6]">{u.displayName}</span>
                          {u.role === 'admin' && (
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C17B]">
                              · Admin
                            </span>
                          )}
                          {(u.mustChangePassword === true || u.securityQuestionSetup === false) && (
                            <span className="text-[10px] font-mono uppercase tracking-wider text-[#98A89F]">
                              · 1º acesso
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-[#98A89F] mt-0.5">
                          @{u.username}
                        </div>
                      </td>

                      <td className="py-2 px-2 text-center">
                        <div className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center">
                          <SiscomElasticSwitch
                            size="sm"
                            tone="gold"
                            checked={isActive}
                            disabled={isSelf}
                            ariaLabel={`Ativo para ${u.username}`}
                            onChange={() => void handleToggleActive(u)}
                          />
                        </div>
                      </td>

                      {ALL_MODULE_KEYS.map((mod) => {
                        const permKey = `${u.uid}:${mod}`;
                        const checked =
                          permKey in pendingPerms
                            ? pendingPerms[permKey]
                            : resolveModulePermissionFlag(u, mod);
                        return (
                          <td key={mod} className="py-2 px-2 text-center">
                            <div className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center">
                              <SiscomElasticSwitch
                                size="sm"
                                checked={checked}
                                ariaLabel={`${MODULE_LABELS[mod]} para ${u.username}`}
                                onChange={(next) => handleTogglePerm(u, mod, next)}
                              />
                            </div>
                          </td>
                        );
                      })}

                      <td className="py-2 pl-2 text-right">
                        {!isSelf && (
                          <SiscomActionMenu
                            ariaLabel={`Ações para ${u.username}`}
                            items={[
                              {
                                id: 'toggle-active',
                                label: isActive ? 'Desativar conta' : 'Ativar conta',
                                icon: <Power className="w-3.5 h-3.5 text-[#E5C17B]" />,
                                onSelect: () => void handleToggleActive(u),
                              },
                              {
                                id: 'delete',
                                label: 'Remover conta',
                                icon: <Trash2 className="w-3.5 h-3.5" />,
                                tone: 'danger',
                                dividerBefore: true,
                                holdToConfirm: true,
                                onSelect: () => void handleDeleteUser(u),
                              },
                            ]}
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </section>
        ) : (
          /* Histórico de Ações das Contas */
          <section className="metal-surface rounded-xl p-5 sm:p-6 space-y-4">
            <SiscomSectionHeader
              divider
              icon={<History className="w-4 h-4" />}
              title="Histórico de Ações"
              description="Consulte acessos, criações, edições e exportações realizadas pelas contas."
              meta={
                <span className="inline-flex items-baseline gap-1">
                  <SiscomRollingNumber value={filteredLogs.length} />
                  <span>registro{filteredLogs.length === 1 ? '' : 's'}</span>
                </span>
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <select
                aria-label="Filtrar por conta"
                value={filterAccount}
                onChange={(e) => setFilterAccount(e.target.value)}
                className="siscom-select text-xs"
              >
                <option value="all">Todas as contas</option>
                <option value="others">Outras contas</option>
                {accountFilterOptions.map((opt) => (
                  <option key={opt.uid} value={opt.uid}>
                    {opt.label} (@{opt.username})
                  </option>
                ))}
              </select>

              <select
                aria-label="Filtrar por módulo"
                value={filterModule}
                onChange={(e) => setFilterModule(e.target.value)}
                className="siscom-select text-xs"
              >
                <option value="all">Todos os módulos</option>
                {HISTORY_MODULES.map((mod) => (
                  <option key={mod} value={mod}>
                    {ACTIVITY_MODULE_LABELS[mod]}
                  </option>
                ))}
              </select>

              <div className="relative flex items-center">
                <Search className="w-3.5 h-3.5 text-[#83B499] absolute left-3 pointer-events-none" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Pesquisar no histórico..."
                  aria-label="Pesquisar no histórico de ações"
                  className="siscom-input w-full !pl-9 !pr-8 text-xs"
                />
                {historySearch.trim() !== '' && (
                  <button
                    type="button"
                    onClick={() => setHistorySearch('')}
                    aria-label="Limpar busca"
                    className="absolute right-2 h-6 w-6 inline-flex items-center justify-center rounded text-[#98A89F] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {logsError && <SiscomAlert tone="error">{logsError}</SiscomAlert>}

            <SiscomLoadReveal loading={loadingLogs} rows={6} variant="row">
              {filteredLogs.length === 0 ? (
                <SiscomEmptyState
                  icon={<History className="w-4 h-4" />}
                  title="Nenhuma ação encontrada"
                  description="Ajuste os filtros de conta, módulo ou pesquisa para visualizar outros registros."
                />
              ) : (
                <ElasticScrollContainer
                  className="max-h-[60vh] overflow-y-auto pr-1"
                  innerClassName="divide-y divide-white/[0.07]"
                >
                  {filteredLogs.map((log) => (
                    <div
                      key={log.id}
                      className="py-3 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-4"
                    >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[#E4EAE6]">
                          {log.actorDisplayName}
                        </span>
                        <span className="text-[11px] font-mono text-[#98A89F]">
                          @{log.actorUsername}
                        </span>
                        {log.actorRole === 'admin' && (
                          <span className="text-[10px] font-mono uppercase tracking-wider text-[#E5C17B]">
                            · Admin
                          </span>
                        )}
                        <span className="text-[10px] font-mono uppercase tracking-wider text-[#83B499]">
                          · {ACTIVITY_MODULE_LABELS[log.module] || log.module}
                        </span>
                      </div>
                      <p className="text-xs text-[#C6D4CC] break-words">{log.summary}</p>
                      {log.detail && (
                        <p className="text-[11px] font-mono text-[#8A9A91] break-words">
                          {log.detail}
                        </p>
                      )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#8A9A91] shrink-0">
                      <Clock className="w-3 h-3 text-[#83B499]" />
                      <span>{formatActivityTimestamp(log)}</span>
                    </div>
                    </div>
                  ))}
                </ElasticScrollContainer>
              )}
            </SiscomLoadReveal>
          </section>
        )}
      </div>
    </WorkspaceSplitLayout>
  );
}
