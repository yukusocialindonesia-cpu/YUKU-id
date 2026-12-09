import { supabase } from '../lib/supabase';

export type CommunityTopic = 'Pertemanan' | 'Kuliner' | 'Travel & Aktivitas' | 'Hobi' | 'Gaming';

export interface CommunityComment {
  id: string;
  author_display_name: string;
  body: string;
  created_at: string;
  canDelete: boolean;
}

export interface CommunityPost {
  id: string;
  author_display_name: string;
  body: string;
  topic: CommunityTopic;
  created_at: string;
  likes_count: number;
  comments_count: number;
  likedByMe: boolean;
  comments: CommunityComment[];
  canDelete: boolean;
}

type PostRow = Omit<CommunityPost, 'likedByMe' | 'comments' | 'canDelete'> & {
  community_comments: Array<CommunityComment & { status: string }> | null;
};

export async function loadCommunityPosts(currentUserId: string | null): Promise<CommunityPost[]> {
  const { data, error } = await supabase
    .from('community_posts')
    .select('id, author_display_name, body, topic, created_at, likes_count, comments_count, community_comments(id, author_display_name, body, created_at, status)')
    .eq('status', 'published')
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) throw error;

  const rows = (data || []) as unknown as PostRow[];
  const deletableIds = new Set<string>();
  if (currentUserId) {
    const { data: permissions, error: permissionError } = await supabase.rpc('get_my_community_deletable_content');
    if (permissionError) throw permissionError;
    for (const item of (permissions || []) as Array<{ content_id: string }>) {
      deletableIds.add(item.content_id);
    }
  }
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
    likes_count: post.likes_count || 0,
    comments_count: post.comments_count || 0,
    likedByMe: likedPostIds.has(post.id),
    canDelete: deletableIds.has(post.id),
    comments: (post.community_comments || [])
      .filter((comment) => comment.status === 'published')
      .map((comment) => ({ ...comment, canDelete: deletableIds.has(comment.id) })),
  }));
}

export async function createCommunityPost(userId: string, body: string, topic: CommunityTopic) {
  const { error } = await supabase.from('community_posts').insert({
    author_id: userId,
    body: body.trim(),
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


export async function deleteCommunityPost(postId: string) {
  const { error } = await supabase.rpc('delete_community_post', { p_post_id: postId });
  if (error) throw error;
}

export async function deleteCommunityComment(commentId: string) {
  const { error } = await supabase.rpc('delete_community_comment', { p_comment_id: commentId });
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
