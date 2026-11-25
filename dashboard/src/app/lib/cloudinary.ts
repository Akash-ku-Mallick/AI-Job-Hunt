import { v2 as cloudinary } from 'cloudinary';
import path from 'path';
import dotenv from 'dotenv';

dotenv.config({ path: path.join(process.cwd(), '..', '.env') });
dotenv.config({ path: path.join(process.cwd(), '.env') });
dotenv.config({ path: path.join(process.cwd(), '.env.local') });

const cloudName = (process.env.CLOUDINARY_CLOUD_NAME || '').replace(/['"]/g, '').trim();
const apiKey = (process.env.CLOUDINARY_API_KEY || '').replace(/['"]/g, '').trim();
const apiSecret = (process.env.CLOUDINARY_API_SECRET || '').replace(/['"]/g, '').trim();

cloudinary.config({
  cloud_name: cloudName,
  api_key: apiKey,
  api_secret: apiSecret,
  secure: true,
  urlAnalytics: false,
  analytics: false
});

export { cloudinary };

export interface CloudinaryResumeResult {
  url: string;
  publicId: string;
  format: string;
  bytes: number;
  originalFilename: string;
  previewUrl: string;
  uploadedAt: Date;
}

/**
 * Uploads a PDF buffer to Cloudinary.
 * Using resource_type 'image' with format 'pdf' enables Cloudinary to generate
 * page-1 PNG/JPG previews dynamically via CDN.
 */
export async function uploadPdfBufferToCloudinary(
  buffer: Buffer,
  originalFilename: string,
  userId: string,
  folder: 'resumes' | 'tailored_resumes' = 'resumes'
): Promise<CloudinaryResumeResult> {
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) are missing or invalid in environment.');
  }

  return new Promise((resolve, reject) => {
    const sanitizedName = originalFilename
      .replace(/\.[^/.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]/g, '_');
    const publicId = `ai_job_hunt/${folder}/${userId}/${sanitizedName}_${Date.now()}`;

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        format: 'pdf',
        public_id: publicId,
        overwrite: true
      },
      (error, result) => {
        if (error || !result) {
          console.error('Cloudinary upload stream error:', error);
          return reject(error || new Error('Upload to Cloudinary failed'));
        }

        // Generate a crisp first-page thumbnail preview using Cloudinary transformations
        let previewUrl = '';
        try {
          previewUrl = cloudinary.url(result.public_id, {
            format: 'png',
            page: 1,
            width: 800,
            crop: 'scale',
            quality: 'auto',
            secure: true,
            urlAnalytics: false,
            analytics: false
          });
        } catch (urlErr) {
          console.warn('Could not generate dynamic Cloudinary preview url:', urlErr);
          previewUrl = result.secure_url ? result.secure_url.replace(/\.pdf$/i, '.png') : '';
        }

        resolve({
          url: result.secure_url,
          publicId: result.public_id,
          format: result.format || 'pdf',
          bytes: result.bytes,
          originalFilename,
          previewUrl: previewUrl || result.secure_url.replace(/\.pdf$/i, '.png'),
          uploadedAt: new Date()
        });
      }
    );

    uploadStream.end(buffer);
  });
}

/**
 * Downloads a stored PDF (e.g. a resume) from Cloudinary.
 * This account blocks public PDF delivery (plain secure_url returns 401), so the
 * file is fetched through a short-lived signed API download URL instead.
 */
export async function downloadPdfFromCloudinary(publicId: string, format = 'pdf'): Promise<Buffer> {
  const url = cloudinary.utils.private_download_url(publicId, format, {
    resource_type: 'image',
    type: 'upload',
    expires_at: Math.floor(Date.now() / 1000) + 300,
  });
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Cloudinary download failed (${res.status})`);
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.subarray(0, 5).toString() !== '%PDF-') {
    throw new Error('Cloudinary download did not return a PDF');
  }
  return buffer;
}

/**
 * Deletes a previously uploaded resume asset from Cloudinary by publicId.
 */
export async function deleteFromCloudinary(publicId: string): Promise<boolean> {
  if (!publicId) return true;
  try {
    const res = await cloudinary.uploader.destroy(publicId, { resource_type: 'image' });
    return res.result === 'ok' || res.result === 'not found';
  } catch (err) {
    console.warn('Warning: Could not delete asset from Cloudinary:', err);
    return false;
  }
}
