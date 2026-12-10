import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { prisma } from '@/lib/prisma';

const VAULT_SLUG = '_system_credential_vault';

export interface CredentialVaultData {
  adminPassword?: string;
  staffPin?: string;
  ownerMasterPin?: string;
  ownerCoPin?: string;
  staffPasswords: Record<string, string>;
  riderPasswords: Record<string, string>;
}

function getVaultKey(): Buffer {
  const secret =
    process.env.ADMIN_SESSION_SECRET ||
    process.env.DEVICE_SECURITY_SECRET ||
    (process.env.NODE_ENV === 'production' ? '' : 'lappy-solution-super-secure-secret-key-32chars-min-2026');
  if (!secret || secret.trim().length < 16) {
    throw new Error('Vault encryption secret is not configured in production.');
  }
  return createHash('sha256').update(secret).digest();
}

function encryptVaultJson(plainJson: string): string {
  const key = getVaultKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainJson, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return JSON.stringify({
    v: 1,
    iv: iv.toString('base64url'),
    tag: tag.toString('base64url'),
    data: encrypted.toString('base64url'),
  });
}

function decryptVaultPayload(rawContent: string): CredentialVaultData {
  try {
    const parsed = JSON.parse(rawContent);
    if (parsed?.v === 1 && parsed.iv && parsed.tag && parsed.data) {
      const key = getVaultKey();
      const iv = Buffer.from(parsed.iv, 'base64url');
      const tag = Buffer.from(parsed.tag, 'base64url');
      const data = Buffer.from(parsed.data, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, iv);
      decipher.setAuthTag(tag);
      const decrypted = Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
      const obj = JSON.parse(decrypted);
      return {
        adminPassword: typeof obj.adminPassword === 'string' ? obj.adminPassword : undefined,
        staffPin: typeof obj.staffPin === 'string' ? obj.staffPin : undefined,
        ownerMasterPin: typeof obj.ownerMasterPin === 'string' ? obj.ownerMasterPin : undefined,
        ownerCoPin: typeof obj.ownerCoPin === 'string' ? obj.ownerCoPin : undefined,
        staffPasswords: obj.staffPasswords && typeof obj.staffPasswords === 'object' ? obj.staffPasswords : {},
        riderPasswords: obj.riderPasswords && typeof obj.riderPasswords === 'object' ? obj.riderPasswords : {},
      };
    }
  } catch (err) {
    console.warn('[CREDENTIAL_VAULT] Decrypt failed:', err);
  }
  return { staffPasswords: {}, riderPasswords: {} };
}

export async function loadCredentialVault(): Promise<CredentialVaultData> {
  try {
    const rec = await prisma.customPage.findUnique({ where: { slug: VAULT_SLUG } });
    if (rec?.content) {
      return decryptVaultPayload(rec.content);
    }
  } catch (err) {
    console.warn('[CREDENTIAL_VAULT] Load error:', err);
  }
  return { staffPasswords: {}, riderPasswords: {} };
}

export async function saveVaultEntries(patch: {
  adminPassword?: string;
  staffPin?: string;
  ownerMasterPin?: string;
  ownerCoPin?: string;
  staffPasswords?: Record<string, string>;
  riderPasswords?: Record<string, string>;
}): Promise<CredentialVaultData> {
  const current = await loadCredentialVault();
  const next: CredentialVaultData = {
    adminPassword: patch.adminPassword !== undefined ? patch.adminPassword : current.adminPassword,
    staffPin: patch.staffPin !== undefined ? patch.staffPin : current.staffPin,
    ownerMasterPin: patch.ownerMasterPin !== undefined ? patch.ownerMasterPin : current.ownerMasterPin,
    ownerCoPin: patch.ownerCoPin !== undefined ? patch.ownerCoPin : current.ownerCoPin,
    staffPasswords: {
      ...current.staffPasswords,
      ...(patch.staffPasswords || {}),
    },
    riderPasswords: {
      ...current.riderPasswords,
      ...(patch.riderPasswords || {}),
    },
  };

  const encrypted = encryptVaultJson(JSON.stringify(next));
  await prisma.customPage.upsert({
    where: { slug: VAULT_SLUG },
    update: { content: encrypted, status: 'draft' },
    create: {
      slug: VAULT_SLUG,
      title: 'System Encrypted Credential Vault',
      content: encrypted,
      status: 'draft',
    },
  });

  return next;
}
