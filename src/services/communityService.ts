import { supabase } from '../lib/supabase';

export type CommunityTopic = 'Pertemanan' | 'Kuliner' | 'Travel & Aktivitas' | 'Hobi' | 'Gaming';

export interface CommunityComment {
  id: string;
  author_display_name: string;
  body: string;
  created_at: string;
}

export interface CommunityMedia { type: 'image' | 'video'; path: string; url: string; mimeType: string; size: number; }

export interface CommunityPost {
  id: string;
  author_display_name: string;
  body: string;
  media: CommunityMedia[];
  topic: CommunityTopic;
  created_at: string;
  likes_count: number;
  comments_count: number;
  likedByMe: boolean;
  comments: CommunityComment[];
}

type PostRow = Omit<CommunityPost, 'likedByMe' | 'comments' | 'media'> & {
  community_comments: CommunityComment[] | null;
  media?: CommunityMedia[] | null;
};

export async function loadCommunityPosts(currentUserId: string | null): Promise<CommunityPost[]> {
  const { data, error } = await supabase
    .from('community_posts')
    .select('id, author_display_name, body, media, topic, created_at, likes_count, comments_count, community_comments(id, author_display_name, body, created_at)')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) throw error;

  const rows = (data || []) as unknown as PostRow[];
  const postIds = rows.map((post) => post.id);
  let likedPostIds = new Set<string>();

  if (currentUserId && postIds.length > 0) {
    const { data: likes, error: likesError } = await supabase
      .from('community_likes')
      .select('post_id')
      .eq('user_id', currentUserId)
      .in('post_id', postIds);

    if (likesError) throw likesError;
    likedPostIds = new Set((likes || []).map((like) => like.post_id));
  }

  return rows.map((post) => ({
    ...post,
    media: (post.media || []).map((item) => ({ ...item, url: supabase.storage.from('community-media').getPublicUrl(item.path).data.publicUrl })),
    likes_count: post.likes_count || 0,
    comments_count: post.comments_count || 0,
    likedByMe: likedPostIds.has(post.id),
    comments: post.community_comments || [],
  }));
}

export async function uploadCommunityMedia(userId: string, files: File[]): Promise<CommunityMedia[]> {
  const uploaded: CommunityMedia[] = [];
  try {
    for (const file of files) {
      const isVideo = file.type.startsWith('video/');
      const extension = file.name.split('.').pop()?.toLowerCase() || (isVideo ? 'mp4' : 'jpg');
      const path = `${userId}/${crypto.randomUUID()}.${extension}`;
      const { error } = await supabase.storage.from('community-media').upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      const { data } = supabase.storage.from('community-media').getPublicUrl(path);
      uploaded.push({ type: isVideo ? 'video' : 'image', path, url: data.publicUrl, mimeType: file.type, size: file.size });
    }
    return uploaded;
  } catch (error) {
    await removeCommunityMedia(uploaded);
    throw error;
  }
}

export async function removeCommunityMedia(media: CommunityMedia[]) {
  if (!media.length) return;
  const { error } = await supabase.storage.from('community-media').remove(media.map((item) => item.path));
  if (error) throw error;
}

export async function createCommunityPost(userId: string, body: string, topic: CommunityTopic, media: CommunityMedia[] = []) {
  const { error } = await supabase.from('community_posts').insert({
    author_id: userId,
    body: body.trim(),
    media,
    topic,
  });
  if (error) throw error;
}

export async function toggleCommunityLike(postId: string, userId: string, currentlyLiked: boolean) {
  if (currentlyLiked) {
    const { error } = await supabase.from('community_likes').delete()
      .eq('post_id', postId).eq('user_id', userId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('community_likes').insert({
    post_id: postId,
    user_id: userId,
  });
  if (error) throw error;
}

export async function createCommunityComment(postId: string, userId: string, body: string) {
  const { error } = await supabase.from('community_comments').insert({
    post_id: postId,
    author_id: userId,
    body: body.trim(),
  });
  if (error) throw error;
}

export async function reportCommunityPost(postId: string, userId: string, reason: string) {
  const { error } = await supabase.from('community_reports').insert({
    post_id: postId,
    reporter_id: userId,
    reason,
  });
  if (error) throw error;
}

export async function reportCommunityComment(commentId: string, userId: string, reason: string) {
  const { error } = await supabase.from('community_reports').insert({
    comment_id: commentId,
    reporter_id: userId,
    reason,
  });
  if (error) throw error;
}


export interface CommunityReport {
  id: string;
  reason: string;
  details: string | null;
  status: 'pending' | 'reviewed' | 'dismissed';
  created_at: string;
  post_id: string | null;
  comment_id: string | null;
  community_posts: { body: string; author_display_name: string; status: string } | null;
  community_comments: { body: string; author_display_name: string; status: string } | null;
}

export async function loadPendingCommunityReports(): Promise<CommunityReport[]> {
  const { data, error } = await supabase
    .from('community_reports')
    .select('id, reason, details, status, created_at, post_id, comment_id, community_posts(body, author_display_name, status), community_comments(body, author_display_name, status)')
    .eq('status', 'pending')
    .order('created_at', { ascending: true })
    .limit(30);

  if (error) throw error;
  return (data || []) as unknown as CommunityReport[];
}

export async function processCommunityReport(reportId: string, action: 'hide' | 'remove' | 'dismiss', adminNotes?: string) {
  const { error } = await supabase.rpc('process_community_report', {
    p_report_id: reportId,
    p_action: action,
    p_admin_notes: adminNotes || null,
  });
  if (error) throw error;
}
