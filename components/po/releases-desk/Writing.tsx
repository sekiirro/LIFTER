'use client';

/* The words and pictures of an update while they are being made. The update keeps its real form: only its words can be
   typed in, and its pictures can be dropped on. */
import { AimAs, type Shown } from '../../releases/message/Picture';
import { Aim } from './Aim';
import {
  createContext,
  useContext,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import type { Block, Lift } from '../../../lib/platform-owner/releases';
import type { Field, Lang } from '../../../lib/releases/model';
import { BlockAs, DropAs, WordsAs } from '../../releases/message/Message';
import { BLOCK, deskCopy } from './copy';
import { EditText } from './ui';

export type Spot = { block: string | null; field: Field | null };
export type Slot = {
  write: Lang;
  lang: Lang;
  onText: (b: Block, f: Field, v: string) => void;
  onFocus: (b: Block, f: Field) => void;
  reg: (b: Block, f: Field) => (el: HTMLElement | null) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>, b: Block, f: Field) => void;
  spot: Spot;
  pick: (b: Block) => void;
  onPicture: (b: Block, file: File) => void;
  /** Pictures on their way, by block. */
  adding: Record<string, number>;
  onLift: (b: Block, l: Lift | undefined) => void;
};
const SlotCtx = createContext<Slot | null>(null);

export function fieldsOf(b: Block): Field[] {
  switch (b.type) {
    case 'heading':
    case 'text':
      return ['text'];
    case 'highlights':
      return b.items.flatMap(
        (i) => [`item:${i.id}:title`, `item:${i.id}:body`] as Field[],
      );
    case 'buttons':
      return b.secondary ? ['primary', 'secondary'] : ['primary'];
    default:
      return [];
  }
}

function WordsSlot({
  block,
  field,
  value,
}: {
  block: Block;
  field: Field;
  value: { en: string; ar: string };
}) {
  const s = useContext(SlotCtx)!;
  const c = deskCopy(s.write);
  const far = s.write === 'ar' ? 'en' : 'ar';
  const hint =
    block.type === 'heading'
      ? c.ph_heading
      : block.type === 'text'
        ? c.ph_text
        : block.type === 'buttons'
          ? c.ph_primary
          : field.endsWith(':body')
            ? c.ph_more
            : c.ph_point;
  return (
    <EditText
      key={s.write}
      value={value[s.write]}
      onChange={(v) => s.onText(block, field, v)}
      label={`${BLOCK[block.type][s.lang]}: ${hint}`}
      placeholder={value[far].trim() || hint}
      ghost={value[far].trim() ? far : undefined}
      prompt={hint}
      lang={s.write}
      many={block.type === 'text'}
      refAs={s.reg(block, field)}
      onFocus={() => s.onFocus(block, field)}
      onKeyDown={(e) => s.onKeyDown(e, block, field)}
    />
  );
}

const hasFile = (e: DragEvent) => [...e.dataTransfer.types].includes('Files');
function BlockSlot({ block, children }: { block: Block; children: ReactNode }) {
  const s = useContext(SlotCtx)!;
  const [over, setOver] = useState(false);
  const plain = fieldsOf(block).length === 0;
  const takes = block.type === 'image' || block.type === 'compare';
  return (
    <div
      className="ms-block rd-block"
      data-type={block.type}
      data-block={block.id}
      data-on={s.spot.block === block.id || undefined}
      data-over={over || undefined}
      {...(plain
        ? {
            tabIndex: 0,
            role: 'group',
            'aria-label': BLOCK[block.type][s.lang],
            onFocus: () => s.pick(block),
          }
        : {})}
      onPointerDown={() => (plain ? s.pick(block) : undefined)}
      onDragOver={
        takes
          ? (e) => {
              if (hasFile(e)) {
                e.preventDefault();
                setOver(true);
              }
            }
          : undefined
      }
      onDragLeave={takes ? () => setOver(false) : undefined}
      onDrop={
        takes
          ? (e) => {
              e.preventDefault();
              setOver(false);
              const file = e.dataTransfer.files[0];
              if (file) s.onPicture(block, file);
            }
          : undefined
      }
    >
      {children}
      {over || s.adding[block.id] ? (
        <span
          className="rd-over"
          data-busy={s.adding[block.id] ? '' : undefined}
          role="status"
        >
          {over ? deskCopy(s.lang).dropHere : deskCopy(s.lang).uploading}
        </span>
      ) : null}
    </div>
  );
}

function DropSlot({ block, children }: { block: Block; children: ReactNode }) {
  const s = useContext(SlotCtx)!;
  const input = useRef<HTMLInputElement>(null);
  if (block.type === 'compare') return <>{children}</>;
  return (
    <label className="rd-drop">
      {children}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        aria-label={deskCopy(s.lang).choose}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) s.onPicture(block, file);
          e.target.value = '';
        }}
      />
    </label>
  );
}

function AimSlot({
  block,
  busy,
}: {
  block: Shown;
  busy: (on: boolean) => void;
}) {
  const s = useContext(SlotCtx)!;
  return (
    <Aim
      over
      value={block.lift}
      lang={s.lang}
      onBusy={busy}
      onChange={(l) => s.onLift(block, l)}
    />
  );
}

const words = (p: Parameters<typeof WordsSlot>[0]) => <WordsSlot {...p} />;
const around = (block: Block, inside: ReactNode) => (
  <BlockSlot key={block.id} block={block}>
    {inside}
  </BlockSlot>
);
const drop = (block: Block, inside: ReactNode) => (
  <DropSlot block={block}>{inside}</DropSlot>
);
const aim = (block: Shown, busy: (on: boolean) => void) => (
  <AimSlot block={block} busy={busy} />
);

/** The same tree whether it is written or read, so nothing in it starts again when one becomes the other. */
export function Writing({
  slot,
  children,
}: {
  slot: Slot | null;
  children: ReactNode;
}) {
  return (
    <SlotCtx.Provider value={slot}>
      <WordsAs.Provider value={slot ? words : null}>
        <BlockAs.Provider value={slot ? around : null}>
          <DropAs.Provider value={slot ? drop : null}>
            <AimAs.Provider value={slot ? aim : null}>
              {children}
            </AimAs.Provider>
          </DropAs.Provider>
        </BlockAs.Provider>
      </WordsAs.Provider>
    </SlotCtx.Provider>
  );
}
