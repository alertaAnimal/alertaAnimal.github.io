export function commentCountLabel(count: number): string {
  if (count === 0) return 'Sin comentarios'
  return count === 1 ? '1 comentario' : `${count} comentarios`
}
