/** App navigation contracts are data-only: importing them never loads a feature UI. */
import { getRuntimeCapabilities, type RuntimeCapabilities } from '../services/runtimeCapabilities';
export type WorkspaceId = 'live' | 'tune' | 'auto-tune' | 'sessions' | 'hud';
export type AppVariant = 'full' | 'lite';
export type AppSurface = 'settings' | 'appearance' | 'diagnostics' | 'about' | 'companion' | 'mcp';

export interface AppCapabilities {
  readonly hudOverlay: boolean;
  readonly tuning: boolean;
  readonly sessions: boolean;
  readonly launchTest: boolean;
}

export interface WorkspaceDefinition {
  readonly id: WorkspaceId;
  readonly label: string;
  readonly capability?: keyof AppCapabilities;
}

export const WORKSPACES: readonly WorkspaceDefinition[] = [
  { id: 'live', label: 'Live' },
  { id: 'tune', label: 'Tune', capability: 'tuning' },
  { id: 'auto-tune', label: 'Automated tuning', capability: 'tuning' },
  { id: 'sessions', label: 'Telemetry Analysis', capability: 'sessions' },
  { id: 'hud', label: 'HUD', capability: 'hudOverlay' },
];

const VARIANTS: Readonly<Record<AppVariant, AppCapabilities>> = {
  full: { tuning: true, sessions: true, launchTest: true, hudOverlay: true },
  lite: { tuning: false, sessions: false, launchTest: false, hudOverlay: true },
};

export function getAppCapabilities(variant: AppVariant, runtime: Pick<RuntimeCapabilities, 'hudOverlay'> = getRuntimeCapabilities()): AppCapabilities {
  return { ...VARIANTS[variant], hudOverlay: runtime.hudOverlay };
}

export function getWorkspaces(variant: AppVariant, runtime: Pick<RuntimeCapabilities, 'hudOverlay'> = getRuntimeCapabilities(), developerOptions = false): readonly WorkspaceDefinition[] {
  const capabilities = getAppCapabilities(variant, runtime);
  return WORKSPACES.filter(item => (item.id !== 'auto-tune' || developerOptions) && (!item.capability || capabilities[item.capability]));
}

/** Used at every entry point, including intents and stale stored selections. */
export function resolveWorkspace(variant: AppVariant, requested: unknown, runtime: Pick<RuntimeCapabilities, 'hudOverlay'> = getRuntimeCapabilities(), developerOptions = false): WorkspaceId {
  return getWorkspaces(variant, runtime, developerOptions).find(item => item.id === requested)?.id ?? 'live';
}

/** Different domain identifiers remain different intent alternatives. */
export type SessionIntent =
  | { readonly kind: 'latest-analysis' }
  | { readonly kind: 'analysis'; readonly filename: string }
  | { readonly kind: 'road'; readonly workflowId: string };

export type AppIntent =
  | { readonly kind: 'workspace'; readonly workspace: WorkspaceId }
  | { readonly kind: 'surface'; readonly surface: AppSurface }
  | { readonly kind: 'session'; readonly session: SessionIntent };

export function permitsIntent(variant: AppVariant, intent: AppIntent): boolean {
  if (intent.kind === 'session') return getAppCapabilities(variant).sessions;
  if (intent.kind === 'workspace') return resolveWorkspace(variant, intent.workspace) === intent.workspace;
  return true;
}
