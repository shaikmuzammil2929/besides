import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';

const getBucketName = () => process.env.AWS_S3_BUCKET || process.env.S3_BUCKET_NAME || '';
const getRegion = () => process.env.AWS_REGION || 'us-east-1';

export const isS3Configured = (): boolean => {
  return Boolean(getBucketName() && process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY);
};

let cachedClient: S3Client | null = null;

export const getS3Client = (): S3Client => {
  if (!cachedClient) {
    cachedClient = new S3Client({
      region: getRegion(),
      credentials:
        process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY
          ? {
              accessKeyId: process.env.AWS_ACCESS_KEY_ID,
              secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
            }
          : undefined,
    });
  }
  return cachedClient;
};

export const buildS3PublicUrl = (key: string): string => {
  const bucket = getBucketName();
  const region = getRegion();
  const customCdn = process.env.AWS_S3_PUBLIC_URL;
  if (customCdn) {
    return `${customCdn.replace(/\/$/, '')}/${key}`;
  }
  return `https://${bucket}.s3.${region}.amazonaws.com/${key}`;
};

/**
 * Uploads a Multer file to AWS S3 when configured, or falls back to local /uploads.
 */
export const uploadFileToStorage = async (
  file: Express.Multer.File,
  folder: 'videos' | 'thumbnails' | 'avatars' | 'stories' | 'voice' | 'chat' = 'videos'
): Promise<string> => {
  const ext = path.extname(file.originalname) || '.bin';
  const key = `${folder}/${uuidv4()}${ext}`;

  if (isS3Configured()) {
    const client = getS3Client();
    const body = file.buffer ?? fs.readFileSync(file.path);
    await client.send(
      new PutObjectCommand({
        Bucket: getBucketName(),
        Key: key,
        Body: body,
        ContentType: file.mimetype || 'application/octet-stream',
      })
    );
    if (file.path && fs.existsSync(file.path)) {
      fs.unlink(file.path, () => {});
    }
    return buildS3PublicUrl(key);
  }

  // Local disk fallback
  const baseUrl = (process.env.BASE_URL || 'http://localhost:5000').replace(/\/$/, '');
  if (file.filename) {
    return `${baseUrl}/uploads/${file.filename}`;
  }
  const uploadDir = path.resolve(process.env.UPLOAD_DIR || './uploads');
  if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
  }
  const localName = `${uuidv4()}${ext}`;
  fs.writeFileSync(path.join(uploadDir, localName), file.buffer);
  return `${baseUrl}/uploads/${localName}`;
};

/**
 * Generates a presigned PUT URL for direct client-to-S3 uploads.
 */
export const createPresignedUploadUrl = async (
  folder: string,
  filename: string,
  contentType: string
): Promise<{ uploadUrl: string; publicUrl: string; key: string }> => {
  if (!isS3Configured()) {
    throw new Error('AWS S3 is not configured on the server');
  }
  const ext = path.extname(filename) || '.bin';
  const key = `${folder}/${uuidv4()}${ext}`;
  const command = new PutObjectCommand({
    Bucket: getBucketName(),
    Key: key,
    ContentType: contentType,
  });
  const uploadUrl = await getSignedUrl(getS3Client(), command, { expiresIn: 300 });
  return {
    uploadUrl,
    publicUrl: buildS3PublicUrl(key),
    key,
  };
};

export const deleteFromS3ByUrl = async (url: string): Promise<void> => {
  if (!isS3Configured() || !url) return;
  const bucket = getBucketName();
  const match = url.match(/amazonaws\.com\/(.+)$/);
  const key = match?.[1];
  if (!key || !url.includes(bucket)) return;
  await getS3Client().send(
    new DeleteObjectCommand({
      Bucket: bucket,
      Key: key,
    })
  );
};
