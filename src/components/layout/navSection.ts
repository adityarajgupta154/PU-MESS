/** `/reviews/today` opens today's meal under another address, so compare only the first part. */
export function isInSection(pathname: string, link: string): boolean {
  return pathname.split('/')[1] === link.split('/')[1];
}
