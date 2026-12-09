export type CanonicalRole = 'SUPER_ADMIN' | 'OWNER' | 'CENTER_ADMIN' | 'STAFF';

export type AppPermission =
  | 'platform:admin'
  | 'business:manage_centers'
  | 'business:switch_center'
  | 'business:view_owner_reports'
  | 'team:manage'
  | 'center:manage_settings'
  | 'station:manage'
  | 'floor_plan:edit'
  | 'pricing:manage'
  | 'session:operate'
  | 'booking:operate'
  | 'billing:collect'
  | 'billing:refund_or_discount'
  | 'inventory:manage'
  | 'player:manage'
  | 'shift:operate'
  | 'reports:center_view';

const ROLE_PERMISSIONS: Record<CanonicalRole, readonly AppPermission[]> = {
  SUPER_ADMIN: ['platform:admin'],
  OWNER: [
    'business:manage_centers',
    'business:switch_center',
    'business:view_owner_reports',
    'team:manage',
    'center:manage_settings',
    'station:manage',
    'floor_plan:edit',
    'pricing:manage',
    'session:operate',
    'booking:operate',
    'billing:collect',
    'billing:refund_or_discount',
    'inventory:manage',
    'player:manage',
    'shift:operate',
    'reports:center_view',
  ],
  CENTER_ADMIN: [
    'center:manage_settings',
    'station:manage',
    'floor_plan:edit',
    'pricing:manage',
    'session:operate',
    'booking:operate',
    'billing:collect',
    'billing:refund_or_discount',
    'inventory:manage',
    'player:manage',
    'shift:operate',
    'reports:center_view',
  ],
  STAFF: [
    'session:operate',
    'booking:operate',
    'billing:collect',
    'player:manage',
    'shift:operate',
  ],
};

export function resolveCanonicalRole(params: {
  role?: string | null;
  canonicalRole?: string | null;
  email?: string | null;
  ownerEmail?: string | null;
}): CanonicalRole {
  const explicit = params.canonicalRole?.trim().toUpperCase();
  if (explicit === 'SUPER_ADMIN' || explicit === 'OWNER' || explicit === 'CENTER_ADMIN' || explicit === 'STAFF') {
    return explicit;
  }

  const raw = (params.role || '').trim();
  if (raw === 'SYSTEM_ADMIN' || raw === 'SUPPORT_L2' || raw === 'BILLING_OPS' || raw === 'SUPER_ADMIN') {
    return 'SUPER_ADMIN';
  }
  if (raw === 'OWNER') return 'OWNER';
  if (raw === 'CENTER_ADMIN' || raw === 'manager') return 'CENTER_ADMIN';
  if (raw === 'STAFF' || raw === 'staff') return 'STAFF';

  // Legacy 'center_admin' accounts preserve existing workspace access while ambiguous orgs remain flagged
  if (raw === 'center_admin') {
    return 'OWNER';
  }

  if (
    params.email &&
    params.ownerEmail &&
    params.email.trim().toLowerCase() === params.ownerEmail.trim().toLowerCase()
  ) {
    return 'OWNER';
  }

  return 'STAFF';
}

export function getPermissionsForRole(role: CanonicalRole): AppPermission[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

export function hasPermission(role: CanonicalRole, permission: AppPermission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
