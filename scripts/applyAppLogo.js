const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { v2: cloudinary } = require('cloudinary');
const { PrismaClient } = require('@prisma/client');

const SOURCE_PATH = 'C:/Users/LAPPY PLUS/.gemini/antigravity/brain/25dadacf-70bc-4849-9397-a29e506d46fd/.user_uploaded/media_1796036295445_aa5ae953.webp';

async function main() {
  console.log('🖼️ Starting App Logo integration...');

  if (!fs.existsSync(SOURCE_PATH)) {
    throw new Error(`Source image not found at ${SOURCE_PATH}`);
  }

  const publicDir = path.resolve(__dirname, '..', 'public');
  const imagesDir = path.join(publicDir, 'images');

  if (!fs.existsSync(imagesDir)) {
    fs.mkdirSync(imagesDir, { recursive: true });
  }

  // 1. Process and generate all responsive image assets
  console.log('📐 Generating app logo and icon assets...');

  // 1024x1024 app logo (PNG and WebP)
  await sharp(SOURCE_PATH)
    .resize(1024, 1024, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png({ quality: 100 })
    .toFile(path.join(imagesDir, 'app-logo.png'));

  await sharp(SOURCE_PATH)
    .resize(1024, 1024, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .webp({ quality: 95 })
    .toFile(path.join(imagesDir, 'app-logo.webp'));

  // 512x512 PWA & Android app icon
  await sharp(SOURCE_PATH)
    .resize(512, 512, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'icon-512.png'));

  // 512x512 Main logo.png
  await sharp(SOURCE_PATH)
    .resize(512, 512, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(imagesDir, 'logo.png'));

  // 192x192 PWA icon
  await sharp(SOURCE_PATH)
    .resize(192, 192, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'icon-192.png'));

  // 180x180 Apple touch icon
  await sharp(SOURCE_PATH)
    .resize(180, 180, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  // 64x64 Favicon PNG
  await sharp(SOURCE_PATH)
    .resize(64, 64, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'favicon.png'));

  // 32x32 Favicon ICO / PNG
  await sharp(SOURCE_PATH)
    .resize(32, 32, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
    .png()
    .toFile(path.join(publicDir, 'favicon.ico'));

  console.log('✅ Generated public assets: icon-512.png, icon-192.png, apple-touch-icon.png, favicon.ico, logo.png, app-logo.png');

  // 2. Upload to Cloudinary for CDN delivery
  console.log('☁️ Uploading new app logo to Cloudinary...');
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME || 'ydugu2xq',
    api_key: process.env.CLOUDINARY_API_KEY || '825948682878493',
    api_secret: process.env.CLOUDINARY_API_SECRET || '5TWFbLWdkLS_rD8lMGTSM7KdOGM',
    secure: true,
  });

  const uploadResult = await cloudinary.uploader.upload(path.join(imagesDir, 'app-logo.png'), {
    folder: 'lapiez/branding',
    resource_type: 'image',
    public_id: `lapiez-app-logo-${Date.now()}`,
    transformation: [
      { quality: 'auto:good' },
      { fetch_format: 'auto' }
    ]
  });

  console.log('✅ Cloudinary URL:', uploadResult.secure_url);

  // 3. Update database SiteSettings
  console.log('🗄️ Updating SiteSettings in database...');
  const prisma = new PrismaClient();
  try {
    const updated = await prisma.siteSettings.upsert({
      where: { id: 'default' },
      update: {
        logo: uploadResult.secure_url,
        favicon: '/favicon.ico',
        whatsapp: '919471152304'
      },
      create: {
        id: 'default',
        siteName: 'Lapiez Solution',
        tagline: 'Technology • Security • Solutions',
        logo: uploadResult.secure_url,
        favicon: '/favicon.ico',
        phone: '+91 9471152304 / +91 9608828288',
        whatsapp: '919471152304',
        email: 'lapiezofficial@gmail.com',
        address: 'Chiniya Rd, Bishunpur, Opp G P Plaza, Garhwa - 822114',
      }
    });
    console.log('✅ SiteSettings updated with new App Logo:', updated.logo);
  } finally {
    await prisma.$disconnect();
  }

  console.log('🎉 App Logo successfully installed across all platforms!');
}

main().catch(err => {
  console.error('❌ Error applying app logo:', err);
  process.exit(1);
});
