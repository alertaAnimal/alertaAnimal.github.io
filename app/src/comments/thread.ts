import { DELETED_PLACEHOLDER, type Comment } from './schema'

// Pure thread logic: ordering, one level of replies, merging live events, deleted placeholder.

export type ThreadNode = { comment: Comment; replies: Comment[] }

const chronological = (a: Comment, b: Comment) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

/** Top-level comments in chronological order, each with its replies in chronological order. */
export function buildThread(comments: Comment[]): ThreadNode[] {
  const ids = new Set(comments.map((comment) => comment.id))
  const sorted = [...comments].sort(chronological)
  // A reply whose parent is not here (not loaded yet) is shown as a top-level comment rather than lost.
  const top = sorted.filter((comment) => comment.parent_id === null || !ids.has(comment.parent_id))
  return top.map((comment) => ({ comment, replies: sorted.filter((reply) => reply.parent_id === comment.id) }))
}

/** The text to show: the placeholder for a deleted comment, whatever its body says. */
export function displayBody(comment: Comment): string {
  return comment.deleted_at === null ? comment.body : DELETED_PLACEHOLDER
}

/** Adds or replaces (by id) one comment. A deleted comment never comes back from an older copy. */
export function mergeComment(list: Comment[], incoming: Comment): Comment[] {
  const index = list.findIndex((comment) => comment.id === incoming.id)
  if (index === -1) return [...list, incoming]
  if (list[index].deleted_at !== null && incoming.deleted_at === null) return list
  return list.map((comment, i) => (i === index ? incoming : comment))
}

export function mergeComments(list: Comment[], incoming: Comment[]): Comment[] {
  return incoming.reduce(mergeComment, list)
}

/** Comments and replies that are not deleted. */
export function countComments(list: Comment[]): number {
  return list.filter((comment) => comment.deleted_at === null).length
}
