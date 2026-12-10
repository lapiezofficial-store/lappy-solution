import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasAdminSession } from '@/lib/adminAuth';
import { hasManagerOrAdminSession, hasStaffOrAdminSession } from '@/lib/staffAuth';
import {
  authorizeClaimOwner,
  extractVerifyPhoneFromRequest,
  getVerifiedCustomerSession,
  mergeAndSetCustomerSessionCookie,
  normalizePhone10,
  signClaimAccessToken,
} from '@/lib/customerAuth';
import { uploadToCloudinary } from '@/lib/cloudinary';
import { writeAuditLog } from '@/lib/rbac';
import { notifyOpsAlert } from '@/lib/notificationService';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const ALLOWED_DOCUMENT_HOST = 'res.cloudinary.com';

function detectSafeDocumentMime(buf: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif' | null {
  if (buf.length < 5) return null;
  if (buf.subarray(0, 5).toString('ascii') === '%PDF-') return 'application/pdf';
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  const gifHdr = buf.subarray(0, 6).toString('ascii');
  if (gifHdr === 'GIF87a' || gifHdr === 'GIF89a') return 'image/gif';
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function generateClaimId(): string {
  const yearSuffix = new Date().getFullYear().toString().slice(-2);
  const random = Math.floor(1000 + Math.random() * 9000);
  return `WAR-${yearSuffix}-${random}`;
}

async function uploadDocumentIfBase64(dataUriOrUrl?: string | null, folder: string = 'warranty-bills'): Promise<string | null> {
  if (!dataUriOrUrl || typeof dataUriOrUrl !== 'string') return null;
  const trimmed = dataUriOrUrl.trim();
  if (!trimmed) return null;

  if (!trimmed.startsWith('data:')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' && parsed.hostname === ALLOWED_DOCUMENT_HOST) {
        return trimmed;
      }
    } catch {
      // fall through to rejection
    }
    throw new Error('INVALID_DOCUMENT_URL');
  }

  const commaIdx = trimmed.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('INVALID_DOCUMENT_FORMAT');
  }

  const base64Body = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
  const buf = Buffer.from(base64Body, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    throw new Error('INVALID_DOCUMENT_SIZE');
  }

  const detectedMime = detectSafeDocumentMime(buf);
  if (!detectedMime) {
    throw new Error('UNSUPPORTED_DOCUMENT_TYPE');
  }

  const normalizedDataUri = `data:${detectedMime};base64,${base64Body}`;
  if (detectedMime === 'application/pdf') {
    return normalizedDataUri;
  }

  try {
    const res = await uploadToCloudinary(normalizedDataUri, folder);
    return res.url;
  } catch (err) {
    console.warn('Cloudinary upload fallback to inline storage:', err);
    return normalizedDataUri;
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const claimId = searchParams.get('claimId')?.trim();
    const query = searchParams.get('q')?.trim();
    const status = searchParams.get('status')?.trim();
    const channel = searchParams.get('channel')?.trim();

    // 1. Single claim lookup by claimId (owner, verified session, or staff/admin only)
    if (claimId) {
      const claim = await prisma.warrantyClaim.findUnique({
        where: { claimId },
      });
      if (!claim) {
        return NextResponse.json({ error: 'Warranty claim not found' }, { status: 404 });
      }
      const ownership = authorizeClaimOwner(request, claim);
      if (!ownership.authorized) {
        return NextResponse.json(
          { error: 'Unauthorized to access this warranty claim.' },
          { status: ownership.hasAnyCredentials ? 403 : 401 }
        );
      }
      const res = NextResponse.json({ success: true, claim });
      if (ownership.actor === 'TOKEN' || ownership.actor === 'POSSESSION') {
        mergeAndSetCustomerSessionCookie(res, request, { addClaimId: claim.claimId });
      }
      return res;
    }

    // 2. Customer lookup by claimId/serial/invoice/phone — strictly bound to verified owner or two-factor proof
    const isPublicSearch = searchParams.get('publicLookup') === 'true';
    if (isPublicSearch && query) {
      const staffAuth = hasStaffOrAdminSession(request);
      if (staffAuth.authorized) {
        const claims = await prisma.warrantyClaim.findMany({
          where: {
            OR: [
              { customerPhone: { contains: query } },
              { serialNumber: { equals: query, mode: 'insensitive' } },
              { claimId: { equals: query, mode: 'insensitive' } },
              { invoiceNumber: { equals: query, mode: 'insensitive' } },
              { orderId: { equals: query, mode: 'insensitive' } },
            ],
          },
          orderBy: { createdAt: 'desc' },
        });
        return NextResponse.json({ success: true, claims });
      }

      const custSession = getVerifiedCustomerSession(request);
      const verifyPhone = extractVerifyPhoneFromRequest(request);
      const queryIsPhoneOnly = /^\d{10}$/.test(query.replace(/\D/g, ''));

      if (!custSession && (!verifyPhone || queryIsPhoneOnly)) {
        return NextResponse.json(
          { error: 'Verification required to search warranty claims. Enter your Claim ID / Serial Number and registered mobile number or use your original browser session.' },
          { status: 401 }
        );
      }

      const ownershipFilters: any[] = [];
      if (custSession) {
        if (Array.isArray(custSession.claimIds) && custSession.claimIds.length > 0) {
          ownershipFilters.push({ claimId: { in: custSession.claimIds } });
        }
        if (Array.isArray(custSession.orderIds) && custSession.orderIds.length > 0) {
          ownershipFilters.push({ orderId: { in: custSession.orderIds } });
        }
        if (custSession.phone) {
          ownershipFilters.push({ customerPhone: { contains: normalizePhone10(custSession.phone) } });
        }
        if (custSession.email) {
          ownershipFilters.push({ customerEmail: { equals: custSession.email, mode: 'insensitive' } });
        }
      }
      if (verifyPhone && !queryIsPhoneOnly) {
        ownershipFilters.push({ customerPhone: { contains: verifyPhone } });
      }

      if (ownershipFilters.length === 0) {
        return NextResponse.json({ success: true, claims: [] });
      }

      const claims = await prisma.warrantyClaim.findMany({
        where: {
          AND: [
            { OR: ownershipFilters },
            {
              OR: [
                { customerPhone: { contains: query } },
                { serialNumber: { equals: query, mode: 'insensitive' } },
                { claimId: { equals: query, mode: 'insensitive' } },
                { invoiceNumber: { equals: query, mode: 'insensitive' } },
                { orderId: { equals: query, mode: 'insensitive' } },
              ],
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
      });
      return NextResponse.json({ success: true, claims });
    }

    // 3. Admin & Manager full management list
    const auth = hasManagerOrAdminSession(request);
    if (!auth.authorized) {
      return NextResponse.json({ error: 'Unauthorized: Manager or Admin access required' }, { status: 403 });
    }

    const whereClause: any = {};
    if (status && status !== 'ALL') {
      whereClause.status = status;
    }
    if (channel && channel !== 'ALL') {
      whereClause.purchaseChannel = channel;
    }
    if (query) {
      whereClause.OR = [
        { claimId: { contains: query, mode: 'insensitive' } },
        { customerName: { contains: query, mode: 'insensitive' } },
        { customerPhone: { contains: query } },
        { serialNumber: { contains: query, mode: 'insensitive' } },
        { productName: { contains: query, mode: 'insensitive' } },
        { brand: { contains: query, mode: 'insensitive' } },
        { invoiceNumber: { contains: query, mode: 'insensitive' } },
        { orderId: { contains: query, mode: 'insensitive' } },
      ];
    }

    const claims = await prisma.warrantyClaim.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
    });

    const allClaims = await prisma.warrantyClaim.findMany({
      select: { status: true, purchaseChannel: true, verificationStatus: true },
    });

    const metrics = {
      total: allClaims.length,
      onlineCount: allClaims.filter((c) => c.purchaseChannel === 'ONLINE_WEBSITE').length,
      offlineCount: allClaims.filter((c) => c.purchaseChannel === 'OFFLINE_STORE').length,
      pastCount: allClaims.filter((c) => c.purchaseChannel === 'PAST_LEGACY').length,
      pendingVerification: allClaims.filter((c) => c.verificationStatus === 'PENDING_VERIFICATION').length,
      received: allClaims.filter((c) => c.status === 'RECEIVED').length,
      underInspection: allClaims.filter((c) => c.status === 'UNDER_INSPECTION').length,
      sentToBrand: allClaims.filter((c) => c.status === 'SENT_TO_BRAND').length,
      repairedReady: allClaims.filter((c) => c.status === 'REPAIRED_READY').length,
      deliveredClosed: allClaims.filter((c) => c.status === 'DELIVERED_CLOSED').length,
      rejected: allClaims.filter((c) => c.status === 'REJECTED').length,
    };

    return NextResponse.json({ success: true, metrics, claims });
  } catch (error) {
    console.error('Error fetching warranty claims:', error);
    return NextResponse.json({ error: 'Failed to fetch warranty claims' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request data' }, { status: 400 });
    }

    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const rawPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    const customerPhone = rawPhone.replace(/\D/g, '').slice(-10);
    const productName = typeof body.productName === 'string' ? body.productName.trim() : '';
    const issueDescription = typeof body.issueDescription === 'string' ? body.issueDescription.trim() : '';
    const purchaseChannel = body.purchaseChannel || 'OFFLINE_STORE'; // ONLINE_WEBSITE | OFFLINE_STORE | PAST_LEGACY
    const serialNumber = typeof body.serialNumber === 'string' ? body.serialNumber.trim().toUpperCase() : null;
    const invoiceNumber = typeof body.invoiceNumber === 'string' ? body.invoiceNumber.trim() : null;
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : null;

    if (!customerName || customerName.length < 2) {
      return NextResponse.json({ error: 'Please enter customer name' }, { status: 400 });
    }
    if (!customerPhone || customerPhone.length !== 10) {
      return NextResponse.json({ error: 'Please enter a valid 10-digit mobile number' }, { status: 400 });
    }
    if (!productName) {
      return NextResponse.json({ error: 'Please enter product name' }, { status: 400 });
    }
    if (!issueDescription) {
      return NextResponse.json({ error: 'Please describe the fault or issue' }, { status: 400 });
    }

    // Required Proof Rules:
    // For Offline Showroom Purchase: Needs Invoice Number OR Uploaded Bill Copy
    if (purchaseChannel === 'OFFLINE_STORE' && !invoiceNumber && !body.billDocumentUrl) {
      return NextResponse.json({
        error: 'Showroom purchase requires Bill / Invoice Number or Bill Copy photo.'
      }, { status: 400 });
    }

    // For Past Customers: Needs Old Bill / Serial sticker photo OR Bill Number
    if (purchaseChannel === 'PAST_LEGACY' && !invoiceNumber && !body.billDocumentUrl && !serialNumber) {
      return NextResponse.json({
        error: 'Past customer claim requires Old Bill / Cash Memo photo or Device Serial Number.'
      }, { status: 400 });
    }

    const auth = hasManagerOrAdminSession(request);
    const isAdminOrStaff = auth.authorized;
    const staffName = body.staffName?.trim() || (isAdminOrStaff ? (auth.staffName || 'Manager Desk') : 'Customer Online');
    const verificationStatus = isAdminOrStaff ? 'VERIFIED' : 'PENDING_VERIFICATION';

    // Guard against excessively large base64 payloads (> 4.2MB raw string)
    if (
      (typeof body.billDocumentUrl === 'string' && body.billDocumentUrl.length > 4_400_000) ||
      (typeof body.devicePhotoUrl === 'string' && body.devicePhotoUrl.length > 4_400_000)
    ) {
      return NextResponse.json({
        error: 'Uploaded bill/photo is too large. Please upload a PDF under 3MB or a standard photo.',
      }, { status: 400 });
    }

    // Upload bill document & device photo if base64
    const [billDocumentUrl, devicePhotoUrl] = await Promise.all([
      uploadDocumentIfBase64(body.billDocumentUrl, 'warranty-bills'),
      uploadDocumentIfBase64(body.devicePhotoUrl, 'warranty-devices'),
    ]);

    // Generate unique claim ID with retry if collision
    let claimId = generateClaimId();
    let attempts = 0;
    while (attempts < 5) {
      const exists = await prisma.warrantyClaim.findUnique({ where: { claimId } });
      if (!exists) break;
      claimId = generateClaimId();
      attempts++;
    }

    const claim = await prisma.warrantyClaim.create({
      data: {
        claimId,
        customerName,
        customerPhone,
        customerEmail: typeof body.customerEmail === 'string' ? body.customerEmail.trim() : null,
        customerAddress: typeof body.customerAddress === 'string' ? body.customerAddress.trim() : null,
        productName,
        productCategory: body.productCategory || 'Laptop',
        brand: body.brand || 'Other',
        modelNumber: body.modelNumber?.trim() || null,
        serialNumber,
        orderId,
        invoiceNumber,
        purchaseDate: body.purchaseDate?.trim() || null,
        warrantyType: body.warrantyType || 'Brand Warranty',
        warrantyPeriod: body.warrantyPeriod || '1 Year',
        issueDescription,
        faultCategory: body.faultCategory || 'Hardware',
        physicalCondition: body.physicalCondition?.trim() || 'Normal wear & tear',
        accessoriesReceived: body.accessoriesReceived?.trim() || 'Device only',
        purchaseChannel,
        billDocumentUrl,
        devicePhotoUrl,
        verificationStatus,
        status: isAdminOrStaff ? (body.status || 'RECEIVED') : 'RECEIVED',
        serviceCost: isAdminOrStaff ? Math.max(0, Number(body.serviceCost) || 0) : 0,
        estimatedReadyDate: body.estimatedReadyDate?.trim() || null,
        resolutionNotes: body.resolutionNotes?.trim() || null,
        technicianNotes: body.technicianNotes?.trim() || null,
        staffName,
        brandRmaNumber: body.brandRmaNumber?.trim() || null,
      },
    });

    await Promise.race([
      notifyOpsAlert({
        type: 'SYSTEM',
        title: `New Warranty Claim #${claimId}`,
        message: `${customerName} (${customerPhone}) submitted warranty claim for ${productName}.`,
        link: '/admin?tab=warranty',
        metadata: {
          category: 'WARRANTY',
          claimId,
          customerName,
          customerPhone,
          productName,
          purchaseChannel,
        },
      }),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ]).catch(() => {});

    const claimAccessToken = signClaimAccessToken(claim.claimId);
    const res = NextResponse.json({
      success: true,
      claim,
      claimAccessToken,
      message: `Warranty claim #${claimId} registered successfully.`,
    }, { status: 201 });
    mergeAndSetCustomerSessionCookie(res, request, { addClaimId: claim.claimId });
    return res;
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'INVALID_DOCUMENT_URL' || msg === 'INVALID_DOCUMENT_FORMAT') {
      return NextResponse.json({ error: 'Invalid warranty document format.' }, { status: 400 });
    }
    if (msg === 'INVALID_DOCUMENT_SIZE') {
      return NextResponse.json({ error: 'Warranty document exceeds the 5MB limit.' }, { status: 400 });
    }
    if (msg === 'UNSUPPORTED_DOCUMENT_TYPE') {
      return NextResponse.json({ error: 'Only PDF, JPG, PNG, WEBP, and GIF warranty documents are allowed.' }, { status: 400 });
    }
    console.error('Error creating warranty claim:', error);
    return NextResponse.json({ error: 'Failed to register warranty claim' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const auth = hasManagerOrAdminSession(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized: Manager or Admin access required' }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object' || !body.id) {
      return NextResponse.json({ error: 'Invalid update payload' }, { status: 400 });
    }

    const existing = await prisma.warrantyClaim.findUnique({
      where: { id: body.id },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Warranty claim record not found' }, { status: 404 });
    }

    const dataToUpdate: any = {};
    if (body.status !== undefined) dataToUpdate.status = body.status;
    if (body.verificationStatus !== undefined) dataToUpdate.verificationStatus = body.verificationStatus;
    if (body.purchaseChannel !== undefined) dataToUpdate.purchaseChannel = body.purchaseChannel;
    if (body.status === 'DELIVERED_CLOSED' && !existing.handedOverDate) {
      dataToUpdate.handedOverDate = new Date();
    }
    if (body.technicianNotes !== undefined) dataToUpdate.technicianNotes = body.technicianNotes;
    if (body.resolutionNotes !== undefined) dataToUpdate.resolutionNotes = body.resolutionNotes;
    if (body.brandRmaNumber !== undefined) dataToUpdate.brandRmaNumber = body.brandRmaNumber;
    if (body.serviceCost !== undefined) dataToUpdate.serviceCost = Number(body.serviceCost) || 0;
    if (body.estimatedReadyDate !== undefined) dataToUpdate.estimatedReadyDate = body.estimatedReadyDate;
    if (body.accessoriesReceived !== undefined) dataToUpdate.accessoriesReceived = body.accessoriesReceived;
    if (body.physicalCondition !== undefined) dataToUpdate.physicalCondition = body.physicalCondition;
    if (body.serialNumber !== undefined) dataToUpdate.serialNumber = body.serialNumber.trim().toUpperCase();
    if (body.invoiceNumber !== undefined) dataToUpdate.invoiceNumber = body.invoiceNumber;
    if (body.purchaseDate !== undefined) dataToUpdate.purchaseDate = body.purchaseDate;
    if (body.staffName !== undefined) dataToUpdate.staffName = body.staffName;

    // Handle bill / device photo update
    if (typeof body.billDocumentUrl === 'string' && body.billDocumentUrl.startsWith('data:')) {
      dataToUpdate.billDocumentUrl = await uploadDocumentIfBase64(body.billDocumentUrl, 'warranty-bills');
    }
    if (typeof body.devicePhotoUrl === 'string' && body.devicePhotoUrl.startsWith('data:')) {
      dataToUpdate.devicePhotoUrl = await uploadDocumentIfBase64(body.devicePhotoUrl, 'warranty-devices');
    }

    const updated = await prisma.warrantyClaim.update({
      where: { id: body.id },
      data: dataToUpdate,
    });

    await writeAuditLog({
      actorRole: auth.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: auth.staffId || 'ADMIN',
      actorName: auth.staffName || 'Manager',
      action: 'UPDATE_WARRANTY_CLAIM',
      entityType: 'WARRANTY',
      entityId: updated.claimId,
      details: { status: updated.status, verificationStatus: updated.verificationStatus },
    });

    return NextResponse.json({
      success: true,
      claim: updated,
      message: `Claim #${updated.claimId} updated successfully.`,
    });
  } catch (error) {
    console.error('Error updating warranty claim:', error);
    return NextResponse.json({ error: 'Failed to update warranty claim' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const auth = hasManagerOrAdminSession(request);
  if (!auth.authorized && !hasAdminSession(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const id = searchParams.get('id');
  if (!id) {
    return NextResponse.json({ error: 'Warranty claim ID is required.' }, { status: 400 });
  }
  try {
    await prisma.warrantyClaim.delete({ where: { id } });
    await writeAuditLog({
      actorRole: auth.role || 'ADMIN',
      actorId: auth.staffId || 'ADMIN',
      actorName: auth.staffName || 'Admin',
      action: 'DELETE_WARRANTY_CLAIM',
      entityType: 'WarrantyClaim',
      entityId: id,
    }).catch(() => {});
    return NextResponse.json({ success: true, message: 'Warranty claim deleted' });
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to delete warranty claim.' }, { status: 500 });
  }
}
