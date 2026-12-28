/** A made-up workspace design for the showcase, drawn in this browser: no file is needed and nothing is sent. */
import type { ArtworkPage } from '../../../lib/documents/types';
import type { OwnDesign } from './port';

const W = 1425;
const H = 2375;
const drawn = (paint: (g: CanvasRenderingContext2D) => void) =>
  new Promise<string>((done) => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');
    if (g) paint(g);
    canvas.toBlob((b) => done(b ? URL.createObjectURL(b) : ''), 'image/webp');
  });
const arcs = (g: CanvasRenderingContext2D, x: number, y: number, n: number) => {
  g.lineWidth = 26;
  for (let i = 0; i < n; i++) {
    g.strokeStyle = ['#E4572E', '#F2B134', '#2F6F73'][i % 3]!;
    g.beginPath();
    g.arc(x, y, 120 + i * 62, 0, Math.PI * 2);
    g.stroke();
  }
};
const paper = (g: CanvasRenderingContext2D, colour: string) => {
  g.fillStyle = colour;
  g.fillRect(0, 0, W, H);
};
let made: Promise<OwnDesign> | null = null;
export const stageDesign = () =>
  (made ??= Promise.all([
    drawn((g) => {
      paper(g, '#173B3F');
      arcs(g, W, 0, 14);
    }),
    drawn((g) => {
      paper(g, '#FBF7EF');
      arcs(g, W / 2, 0, 7);
    }),
    drawn((g) => {
      paper(g, '#FBF7EF');
      arcs(g, W, H, 3);
    }),
  ]).then(([cover, opening, inside]) => {
    const page = (
      role: ArtworkPage['role'],
      src: string,
      area: ArtworkPage['area'],
      ink: ArtworkPage['ink'],
    ): ArtworkPage => ({ role, src, area, ink });
    return {
      id: '00000000-0000-4000-8000-0000000000aa',
      fileName: 'nile-arcs.pdf',
      addedAt: '2026-12-20T10:00:00Z',
      original: null,
      artwork: {
        id: '00000000-0000-4000-8000-0000000000aa',
        pages: [
          page('cover', cover, [8, 88, 104, 103], 'light'),
          page('opening', opening, [8, 50, 104, 141], 'dark'),
          page('inside', inside, [8, 9, 104, 160], 'dark'),
        ],
      },
    };
  }));
