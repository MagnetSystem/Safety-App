import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

const UPLOAD_URL_TTL_SECONDS = 2 * 60 * 60; // matches the upload reservation lifetime

/**
 * Thin wrapper around an S3-compatible private bucket (Cloudflare R2 in production).
 * The backend never touches raw file bytes — it only issues short-lived presigned
 * URLs that clients upload to / download from directly.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private client: S3Client | null = null;
  private readonly bucket: string;

  constructor(private readonly configService: ConfigService) {
    this.bucket =
      this.configService.get<string>('S3_EVIDENCE_BUCKET') ?? 'evidence';
  }

  private getClient(): S3Client {
    if (this.client) return this.client;

    const endpoint = this.configService.get<string>('S3_ENDPOINT');
    const accessKeyId = this.configService.get<string>('S3_ACCESS_KEY_ID');
    const secretAccessKey = this.configService.get<string>(
      'S3_SECRET_ACCESS_KEY',
    );
    if (!endpoint || !accessKeyId || !secretAccessKey) {
      throw new InternalServerErrorException(
        'File storage is not configured yet — set S3_ENDPOINT, S3_ACCESS_KEY_ID and S3_SECRET_ACCESS_KEY',
      );
    }
    this.client = new S3Client({
      endpoint,
      region: this.configService.get<string>('S3_REGION') || 'auto',
      credentials: { accessKeyId, secretAccessKey },
      // R2 rejects the checksum query params newer SDKs add to presigned URLs by default.
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
      forcePathStyle: true,
    });
    return this.client;
  }

  async createSignedUploadUrl(path: string) {
    try {
      const signedUrl = await getSignedUrl(
        this.getClient(),
        new PutObjectCommand({ Bucket: this.bucket, Key: path }),
        { expiresIn: UPLOAD_URL_TTL_SECONDS },
      );
      // `token` kept for API compatibility with clients built against Supabase Storage.
      return { signedUrl, path, token: '' };
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      this.logger.error((err as Error).message);
      throw new InternalServerErrorException('Could not create an upload URL');
    }
  }

  async createSignedDownloadUrl(path: string, expiresInSeconds = 300) {
    try {
      return await getSignedUrl(
        this.getClient(),
        new GetObjectCommand({ Bucket: this.bucket, Key: path }),
        { expiresIn: expiresInSeconds },
      );
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      this.logger.error((err as Error).message);
      throw new InternalServerErrorException('Could not create a download URL');
    }
  }

  /** Deletes files for good. Never throws: returns the paths that could not be deleted. */
  async deleteObjects(paths: string[]): Promise<string[]> {
    const failed: string[] = [];
    for (let i = 0; i < paths.length; i += 10) {
      await Promise.all(
        paths.slice(i, i + 10).map(async (path) => {
          try {
            await this.getClient().send(
              new DeleteObjectCommand({ Bucket: this.bucket, Key: path }),
            );
          } catch (err) {
            this.logger.error(
              `Could not delete file ${path}: ${(err as Error).message}`,
            );
            failed.push(path);
          }
        }),
      );
    }
    return failed;
  }

  async verifyUploadedObject(path: string) {
    try {
      const head = await this.getClient().send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: path }),
      );
      return { sizeBytes: head.ContentLength, mimeType: head.ContentType };
    } catch (err) {
      if (err instanceof InternalServerErrorException) throw err;
      throw new BadRequestException(
        'Upload is not complete or the object is unavailable',
      );
    }
  }
}
