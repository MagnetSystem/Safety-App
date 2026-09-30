import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { AuthenticatedUser } from '../auth/types/jwt-payload.interface';
import { StorageService } from './storage.service';
import { RequestUploadUrlDto } from './dto/request-upload-url.dto';
import { ConfirmEvidenceDto } from './dto/confirm-evidence.dto';
import { IncidentsService } from '../incidents/incidents.service';

@Injectable()
export class EvidenceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly incidents: IncidentsService,
  ) {}

  private async getIncidentWithAccess(user: AuthenticatedUser, incidentId: string) {
    const incident = await this.prisma.incident.findUnique({ where: { id: incidentId } });
    if (!incident) throw new NotFoundException('Incident not found');
    await this.incidents.assertAccess(user, incident);
    return incident;
  }

  async requestUploadUrl(user: AuthenticatedUser, incidentId: string, dto: RequestUploadUrlDto) {
    await this.getIncidentWithAccess(user, incidentId);
    const storagePath = `${incidentId}/${randomUUID()}`;
    const signed = await this.storage.createSignedUploadUrl(storagePath);
    await this.prisma.evidenceUploadReservation.create({
      data: { incidentId, userId: user.id, storagePath, fileName: dto.fileName, type: dto.type,
        expiresAt: new Date(Date.now() + 2 * 60 * 60 * 1000) },
    });
    return { uploadUrl: signed.signedUrl, token: signed.token, storagePath };
  }

  async confirmUpload(user: AuthenticatedUser, incidentId: string, dto: ConfirmEvidenceDto) {
    const incident = await this.getIncidentWithAccess(user, incidentId);
    const reservation = await this.prisma.evidenceUploadReservation.findUnique({ where: { storagePath: dto.storagePath } });
    if (!reservation || reservation.userId !== user.id || reservation.incidentId !== incidentId ||
        reservation.fileName !== dto.fileName || reservation.type !== dto.type ||
        reservation.expiresAt <= new Date() || reservation.consumedAt) {
      throw new BadRequestException('Upload reservation is invalid, expired, or already used');
    }
    const object = await this.storage.verifyUploadedObject(reservation.storagePath);

    const evidence = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.evidenceUploadReservation.updateMany({
        where: { id: reservation.id, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) throw new BadRequestException('Upload reservation is expired or already used');
      return tx.incidentEvidence.create({
        data: {
          incidentId,
          type: reservation.type,
          storagePath: reservation.storagePath,
          fileName: reservation.fileName,
          mimeType: object.mimeType,
          sizeBytes: object.sizeBytes,
          uploadedById: user.id,
        },
      });
    });

    if (incident.organizationId && user.role === UserRole.MEMBER) {
      const staff = await this.prisma.orgStaff.findMany({
        where: {
          organizationId: incident.organizationId,
          orgRole: { in: ['OWNER', 'ADMIN'] },
        },
        select: { userId: true },
      });
      await this.notifications.createMany(
        staff.map((row) => ({
          userId: row.userId,
          type: 'NEW_EVIDENCE_UPLOADED',
          title: 'New evidence uploaded',
          body: `New evidence added to ${incident.code}`,
          data: { incidentId, evidenceId: evidence.id, complaintId: incidentId },
        })),
      );
    }

    return incident.isAnonymous ? { ...evidence, uploadedById: null } : evidence;
  }

  async list(user: AuthenticatedUser, incidentId: string) {
    const incident = await this.getIncidentWithAccess(user, incidentId);
    const rows = await this.prisma.incidentEvidence.findMany({
      where: { incidentId },
      orderBy: { createdAt: 'desc' },
    });

    return Promise.all(
      rows.map(async (row) => ({
        ...row,
        ...(incident.isAnonymous ? { uploadedById: null } : {}),
        downloadUrl: row.storagePath.startsWith(`${incidentId}/`) && !row.storagePath.split('/').includes('..')
          ? await this.storage.createSignedDownloadUrl(row.storagePath)
          : null,
      })),
    );
  }
}
