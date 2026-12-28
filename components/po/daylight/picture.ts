/** A chosen picture, made ready to be a logo: whole, on nothing, and small enough to be kept with a draft. */
const SIDE = 512;
const MOST = 300_000;
const TAKES = ['image/png', 'image/webp', 'image/jpeg'];
export const ACCEPT = TAKES.join(',');
export async function prepare(
  file: File,
): Promise<{ url: string } | { bad: 'type' | 'big' | 'read' }> {
  if (!TAKES.includes(file.type)) return { bad: 'type' };
  if (file.size > 20 * 1024 * 1024) return { bad: 'big' };
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return { bad: 'read' };
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIDE;
    const draw = canvas.getContext('2d')!;
    draw.imageSmoothingQuality = 'high';
    const by = SIDE / Math.max(w, h);
    draw.drawImage(
      img,
      (SIDE - w * by) / 2,
      (SIDE - h * by) / 2,
      w * by,
      h * by,
    );
    for (const quality of [0.92, 0.82, 0.68, 0.5]) {
      const blob = await new Promise<Blob | null>((ok) =>
        canvas.toBlob(ok, 'image/webp', quality),
      );
      if (blob?.type === 'image/webp' && blob.size <= MOST)
        return { url: await asText(blob) };
      /* Safari draws no WebP. It is then a PNG, which the server takes as well. */
      if (blob && blob.type !== 'image/webp')
        return blob.size <= MOST * 1.4
          ? { url: await asText(blob) }
          : { url: await smaller(canvas) };
    }
    return { bad: 'big' };
  } catch {
    return { bad: 'read' };
  } finally {
    URL.revokeObjectURL(src);
  }
}
const asText = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = () => no(r.error);
    r.readAsDataURL(blob);
  });
function smaller(from: HTMLCanvasElement) {
  const c = document.createElement('canvas');
  c.width = c.height = SIDE / 2;
  const draw = c.getContext('2d')!;
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(from, 0, 0, SIDE / 2, SIDE / 2);
  return new Promise<string>((ok, no) =>
    c.toBlob(
      (b) => (b ? asText(b).then(ok, no) : no(new Error())),
      'image/png',
    ),
  );
}
