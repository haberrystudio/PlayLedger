import { SetMetadata, createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AppPermission } from '../permissions';

export const PERMISSIONS_KEY = 'playledger_required_permissions';
export const REQUIRE_MEMBERSHIP_KEY = 'playledger_require_membership';

export const RequirePermissions = (...permissions: AppPermission[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const AllowUnpurchasedMembership = () =>
  SetMetadata(REQUIRE_MEMBERSHIP_KEY, false);

export const CurrentCenterPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Record<string, any>>();
    return req.centerPrincipal;
  },
);

export const CurrentPlatformPrincipal = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Record<string, any>>();
    return req.platformPrincipal;
  },
);

export const RequestOperationId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Record<string, any>>();
    return req.operationId as string | undefined;
  },
);
