import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AccessService } from '../access.service';
import type { AppPermission } from '../permissions';
import {
  PERMISSIONS_KEY,
  REQUIRE_MEMBERSHIP_KEY,
} from '../decorators/access.decorators';

@Injectable()
export class PlatformAuthGuard implements CanActivate {
  constructor(private readonly access: AccessService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Record<string, any>>();
    const authorization = req.headers?.authorization as string | undefined;
    req.platformPrincipal = await this.access.resolvePlatformPrincipal(authorization);
    if (['PATCH','POST','DELETE'].includes(req.method) && /\/(?:platform-admins|devices|center-admins|releases|organizations|venues)(?:\/|$)/.test(req.route?.path||req.path)) {
      await this.access.requireFresh(authorization,true);
    }
    return true;
  }
}

@Injectable()
export class CenterAuthGuard implements CanActivate {
  constructor(
    private readonly access: AccessService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Record<string, any>>();
    const requireMembership =
      this.reflector.getAllAndOverride<boolean>(REQUIRE_MEMBERSHIP_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? true;

    const authorization = req.headers?.authorization as string | undefined;
    const principal = await this.access.resolveCenterPrincipal(
      authorization,
      requireMembership,
    );
    req.centerPrincipal = principal;
    if (['PATCH','POST','DELETE'].includes(req.method) && /\/staff(?:\/|$)/.test(req.route?.path||req.path)) {
      await this.access.requireFresh(authorization,false);
    }

    const requiredPerms = this.reflector.getAllAndOverride<AppPermission[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (requiredPerms && requiredPerms.length > 0) {
      for (const perm of requiredPerms) {
        this.access.assertPermission(principal, perm);
      }
    }

    return true;
  }
}
