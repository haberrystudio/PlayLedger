import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { resolveCanonicalRole } from '../access/permissions';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async findCenterAccountByEmail(email: string) {
    const normalized = email.trim().toLowerCase();
    return this.prisma.centerAdmin.findUnique({
      where: { email: normalized },
      include: {
        venue: { select: { id: true, name: true, status: true } },
        organization: {
          select: {
            id: true,
            name: true,
            status: true,
            ownerEmail: true,
            ownershipStatus: true,
            subscription: { select: { status: true, plan: true, maxCenters: true, features: true } },
          },
        },
      },
    });
  }

  async findCenterAccountById(id: string) {
    return this.prisma.centerAdmin.findUnique({
      where: { id },
      include: {
        venue: { select: { id: true, name: true, status: true } },
        organization: {
          select: {
            id: true,
            name: true,
            status: true,
            ownerEmail: true,
            ownershipStatus: true,
            subscription: { select: { status: true, plan: true, maxCenters: true, features: true } },
          },
        },
      },
    });
  }

  async findPlatformAdminByEmail(email: string) {
    return this.prisma.platformAdmin.findUnique({
      where: { email: email.trim().toLowerCase(), enabled: true },
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
  }

  async findPlatformAdminById(id: bigint) {
    return this.prisma.platformAdmin.findUnique({
      where: { id, enabled: true },
      select: { id: true, email: true, name: true, role: true, passwordHash: true },
    });
  }

  async emailExistsInCenterAccounts(email: string): Promise<boolean> {
    const found = await this.prisma.centerAdmin.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: { id: true },
    });
    return Boolean(found);
  }

  getCanonicalRole(admin: {
    role: string;
    canonicalRole?: string | null;
    email: string;
    organization?: { ownerEmail?: string | null } | null;
  }) {
    return resolveCanonicalRole({
      role: admin.role,
      canonicalRole: admin.canonicalRole,
      email: admin.email,
      ownerEmail: admin.organization?.ownerEmail,
    });
  }
}
