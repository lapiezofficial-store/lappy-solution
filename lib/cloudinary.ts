import { v2 as cloudinary } from 'cloudinary';

function configureCloudinary(): void {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Image uploads are not configured');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });
}

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  format: string;
  width: number;
  height: number;
  bytes: number;
}

/**
 * Uploads a base64 data URI, image buffer, or remote URL to Cloudinary
 */
export async function uploadToCloudinary(
  fileData: string,
  folder: string = 'lapiez-products'
): Promise<CloudinaryUploadResult> {
  configureCloudinary();

  try {
    const result = await cloudinary.uploader.upload(fileData, {
      folder: `lapiez/${folder}`,
      resource_type: 'image',
      transformation: [
        { quality: 'auto:good' },
        { fetch_format: 'auto' }
      ]
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      width: result.width,
      height: result.height,
      bytes: result.bytes,
    };
  } catch {
    console.error('Cloudinary upload failure');
    throw new Error('Failed to upload image to Cloudinary');
  }
}

/**
 * Uploads a raw Buffer directly to Cloudinary via upload_stream for lowest latency and zero base64 bloat
 */
export async function uploadBufferToCloudinary(
  buffer: Buffer,
  folder: string = 'lapiez-products'
): Promise<CloudinaryUploadResult> {
  configureCloudinary();

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `lapiez/${folder}`,
        resource_type: 'image',
        transformation: [
          { quality: 'auto:good' },
          { fetch_format: 'auto' }
        ]
      },
      (error, result) => {
        if (error || !result) {
          console.error('Cloudinary upload stream failed');
          reject(new Error('Failed to upload image buffer to Cloudinary'));
        } else {
          resolve({
            url: result.secure_url,
            publicId: result.public_id,
            format: result.format,
            width: result.width,
            height: result.height,
            bytes: result.bytes,
          });
        }
      }
    );
    stream.end(buffer);
  });
}

export default cloudinary;

