'use client';

/*
 * Takes the colour out of a page, except in one opening. Four panes around the opening, because browsers apply a
 * backdrop filter to the whole box and do not cut a hole in it. The rounded corners belong to the veil on top.
 */
import { motion, useTransform, type MotionValue } from 'motion/react';

const px = (v: number) => Math.max(0, v);

export function Drain({
  x,
  y,
  width,
  height,
  opacity,
}: {
  x: MotionValue<number>;
  y: MotionValue<number>;
  width: MotionValue<number>;
  height: MotionValue<number>;
  opacity: MotionValue<number>;
}) {
  const top = useTransform(y, px);
  const bottom = useTransform([y, height], (v: number[]) => px(v[0]! + v[1]!));
  const tall = useTransform([top, bottom], (v: number[]) => px(v[1]! - v[0]!));
  const left = useTransform(x, px);
  const right = useTransform([x, width], (v: number[]) => px(v[0]! + v[1]!));
  return (
    <>
      <motion.div
        className="tr-drain"
        aria-hidden
        style={{ inset: '0 0 auto 0', height: top, opacity }}
      />
      <motion.div
        className="tr-drain"
        aria-hidden
        style={{ left: 0, right: 0, bottom: 0, top: bottom, opacity }}
      />
      <motion.div
        className="tr-drain"
        aria-hidden
        style={{ left: 0, top, width: left, height: tall, opacity }}
      />
      <motion.div
        className="tr-drain"
        aria-hidden
        style={{ right: 0, left: right, top, height: tall, opacity }}
      />
    </>
  );
}
