import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';
import { notifyOpsAlert } from '@/lib/notificationService';
import {
  checkRateLimit,
  getClientIp,
  rateLimitErrorResponse,
  recordRateLimitFailure,
} from '@/lib/security';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const LEADS_SLUG = '_system_leads';

export interface StoredLead {
  id: string;
  name: string;
  phone: string;
  email?: string;
  interest: string;
  notes: string;
  source: string;
  status: 'NEW' | 'CONTACTED' | 'CLOSED';
  createdAt: string;
}

async function getStoredLeads(): Promise<StoredLead[]> {
  try {
    const rec = await prisma.customPage.findUnique({ where: { slug: LEADS_SLUG } });
    if (rec?.content) {
      const parsed = JSON.parse(rec.content);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('[Leads] Failed to read leads:', err);
  }
  return [];
}

async function saveStoredLeads(leads: StoredLead[]) {
  await prisma.customPage.upsert({
    where: { slug: LEADS_SLUG },
    update: {
      title: 'System Customer Leads & Inquiries',
      content: JSON.stringify(leads.slice(-200)),
      status: 'draft',
    },
    create: {
      slug: LEADS_SLUG,
      title: 'System Customer Leads & Inquiries',
      content: JSON.stringify(leads.slice(-200)),
      status: 'draft',
    },
  });
}

export async function GET(request: NextRequest) {
  const auth = hasManagerOrAdminSession(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const leads = await getStoredLeads();
  return NextResponse.json({ success: true, leads: [...leads].reverse() });
}

export async function POST(request: NextRequest) {
  const clientIp = getClientIp(request);
  const preCheck = await checkRateLimit(`leads:${clientIp}`, 12, 15 * 60 * 1000, false);
  if (preCheck.isBlocked) {
    return rateLimitErrorResponse(preCheck.retryAfterSeconds);
  }
  await recordRateLimitFailure(`leads:${clientIp}`, 15 * 60 * 1000, false);

  try {
    const body = await request.json().catch(() => null);
    if (!body || !body.name || !body.phone) {
      return NextResponse.json({ error: 'Name and phone are required' }, { status: 400 });
    }

    const leads = await getStoredLeads();
    const newLead: StoredLead = {
      id: `lead-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      name: String(body.name).trim(),
      phone: String(body.phone).trim(),
      email: body.email ? String(body.email).trim() : '',
      interest: String(body.interest || 'General Inquiry').trim(),
      notes: String(body.notes || '').trim(),
      source: String(body.source || 'Website').trim(),
      status: 'NEW',
      createdAt: new Date().toISOString(),
    };

    leads.push(newLead);
    await saveStoredLeads(leads);

    await Promise.race([
      notifyOpsAlert({
        type: 'SYSTEM',
        title: `New Inquiry / Support: ${newLead.interest}`,
        message: `${newLead.name} (${newLead.phone}) via ${newLead.source}${newLead.notes ? ` — ${newLead.notes.slice(0, 90)}` : ''}`,
        link: '/admin?tab=leads',
        metadata: {
          category: 'LEAD',
          leadId: newLead.id,
          name: newLead.name,
          phone: newLead.phone,
          interest: newLead.interest,
          source: newLead.source,
        },
      }),
      new Promise((resolve) => setTimeout(resolve, 1800)),
    ]).catch(() => {});

    return NextResponse.json({ success: true, lead: newLead }, { status: 201 });
  } catch (err: any) {
    console.error('[Leads] POST error:', err);
    return NextResponse.json({ error: 'Failed to save inquiry' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const auth = hasManagerOrAdminSession(request);
  if (!auth.authorized) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json().catch(() => null);
    const id = body?.id;
    const status = body?.status;
    if (!id || !['NEW', 'CONTACTED', 'CLOSED'].includes(status)) {
      return NextResponse.json({ error: 'Invalid lead update' }, { status: 400 });
    }
    const leads = await getStoredLeads();
    const targetLead = leads.find((l) => l.id === id);
    const updated = leads.map((l) => (l.id === id ? { ...l, status } : l));
    await saveStoredLeads(updated);
    await writeAuditLog({
      actorRole: auth.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: auth.staffId || 'ADMIN',
      actorName: auth.staffName || 'Admin',
      action: 'UPDATE_LEAD_STATUS',
      entityType: 'LEAD',
      entityId: String(id),
      details: {
        customerName: targetLead?.name || null,
        status,
        summary: `Lead ${targetLead?.name || id} marked ${status}`,
      },
    }).catch(() => {});
    return NextResponse.json({ success: true, leads: [...updated].reverse() });
  } catch (err: any) {
    return NextResponse.json({ error: 'Failed to update lead' }, { status: 500 });
  }
}
