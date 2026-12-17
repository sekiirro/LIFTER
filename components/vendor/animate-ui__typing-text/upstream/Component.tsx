"use client"

import {
  TypingText,
  TypingTextCursor,
} from "@animate-ui/react/primitives/texts/typing"

export default function TypingTextDemo({
  delay = 0,
  holdDelay = 1000,
  loop = false,
  cursor = true,
}: {
  delay?: number
  holdDelay?: number
  loop?: boolean
  cursor?: boolean
}) {
  return (
    <TypingText
      key={`${delay}-${holdDelay}-${loop}-${cursor}`}
      className="text-4xl font-semibold"
      text="Typing Text component made with Motion. Highly customizable and easy to use."
      delay={delay}
      holdDelay={holdDelay}
      loop={loop}
    >
      {cursor && <TypingTextCursor className="ml-1 h-8! w-1! rounded-full" />}
    </TypingText>
  )
}