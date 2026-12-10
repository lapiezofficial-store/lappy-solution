import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { hasManagerOrAdminSession } from '@/lib/staffAuth';
import { writeAuditLog } from '@/lib/rbac';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const slug = searchParams.get('slug');
    const category = searchParams.get('category');
    const limit = searchParams.get('limit') ? Number(searchParams.get('limit')) : undefined;

    if (slug) {
      const blog = await prisma.blogPost.findUnique({
        where: { slug },
      });
      if (!blog) {
        return NextResponse.json({ error: 'Blog not found' }, { status: 404 });
      }
      return NextResponse.json({ blog });
    }

    const where: any = {};
    if (category && category !== 'All') {
      where.category = category;
    }

    const blogs = await prisma.blogPost.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json({ blogs });
  } catch (error) {
    console.error('Error fetching blog posts:', error);
    return NextResponse.json({ error: 'Failed to fetch blogs' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const sess = hasManagerOrAdminSession(request);
  if (!sess.authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    if (!body?.title || !String(body.title).trim()) {
      return NextResponse.json({ error: 'Blog title is required.' }, { status: 400 });
    }
    const slug = body.slug || body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

    const blog = await prisma.blogPost.create({
      data: {
        title: String(body.title).trim(),
        slug,
        excerpt: body.excerpt || '',
        content: body.content || '',
        coverImage: body.coverImage || 'https://images.unsplash.com/photo-1588872657578-7efd1f1555ed?w=1000',
        category: body.category || 'Hardware Guide',
        author: body.author || 'Lapiez Team',
        readTime: body.readTime || '4 min read',
        tags: body.tags || '',
        status: body.status || 'published',
      },
    });

    await writeAuditLog({
      actorRole: sess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: sess.staffId || 'ADMIN',
      actorName: sess.staffName || 'Manager',
      action: 'CREATE_BLOG',
      entityType: 'BLOG',
      entityId: blog.id,
      details: { title: blog.title, slug: blog.slug },
    });

    return NextResponse.json({ success: true, blog });
  } catch (error: any) {
    console.error('Error creating blog post:', error);
    return NextResponse.json({ error: 'Failed to create blog post' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  const sess = hasManagerOrAdminSession(request);
  if (!sess.authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await request.json();
    const { id, slug, title, excerpt, content, coverImage, category, author, readTime, tags, status } = body;

    const whereClause = id ? { id } : { slug };
    const existing = await prisma.blogPost.findUnique({ where: whereClause, select: { id: true, coverImage: true } }).catch(() => null);
    const blog = await prisma.blogPost.update({
      where: whereClause,
      data: {
        title: title !== undefined ? title : undefined,
        slug: slug !== undefined ? slug : undefined,
        excerpt: excerpt !== undefined ? excerpt : undefined,
        content: content !== undefined ? content : undefined,
        coverImage: coverImage !== undefined ? coverImage : undefined,
        category: category !== undefined ? category : undefined,
        author: author !== undefined ? author : undefined,
        readTime: readTime !== undefined ? readTime : undefined,
        tags: tags !== undefined ? tags : undefined,
        status: status !== undefined ? status : undefined,
      },
    });

    if (existing?.coverImage) {
      const { cleanupUnreferencedCloudinaryUrls, extractCloudinaryPublicId, extractCloudinaryUrls } = await import('@/lib/cloudinary');
      const newPid = extractCloudinaryPublicId(blog.coverImage || '');
      const removed = extractCloudinaryUrls(existing.coverImage).filter((u) => {
        const oldPid = extractCloudinaryPublicId(u);
        return oldPid ? oldPid !== newPid : false;
      });
      if (removed.length > 0) {
        await cleanupUnreferencedCloudinaryUrls(removed, { blogIds: [blog.id] }).catch(() => {});
      }
    }

    await writeAuditLog({
      actorRole: sess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: sess.staffId || 'ADMIN',
      actorName: sess.staffName || 'Manager',
      action: 'UPDATE_BLOG',
      entityType: 'BLOG',
      entityId: blog.id,
      details: { title: blog.title },
    });

    return NextResponse.json({ success: true, blog });
  } catch (error: any) {
    console.error('Error updating blog post:', error);
    return NextResponse.json({ error: error.message || 'Failed to update blog' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const sess = hasManagerOrAdminSession(request);
  if (!sess.authorized) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const slug = searchParams.get('slug');

    if (!id && !slug) {
      return NextResponse.json({ error: 'Missing id or slug' }, { status: 400 });
    }

    const whereClause = id ? { id } : { slug: slug! };
    const existing = await prisma.blogPost.findUnique({ where: whereClause, select: { id: true, coverImage: true } }).catch(() => null);
    await prisma.blogPost.delete({
      where: whereClause,
    });
    if (existing?.coverImage) {
      const { cleanupUnreferencedCloudinaryUrls } = await import('@/lib/cloudinary');
      await cleanupUnreferencedCloudinaryUrls([existing.coverImage], { blogIds: [existing.id] }).catch(() => {});
    }

    await writeAuditLog({
      actorRole: sess.role === 'ADMIN' ? 'ADMIN' : 'MANAGER',
      actorId: sess.staffId || 'ADMIN',
      actorName: sess.staffName || 'Manager',
      action: 'DELETE_BLOG',
      entityType: 'BLOG',
      entityId: String(id || slug),
    });

    return NextResponse.json({ success: true });
  } catch (error: any) {
    console.error('Error deleting blog post:', error);
    return NextResponse.json({ error: error.message || 'Failed to delete blog' }, { status: 500 });
  }
}
