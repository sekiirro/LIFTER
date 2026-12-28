/* The workspace owner's shell fades between pages with a view transition, and WebKit can end the whole page while it
   photographs this full-screen lab for it. React takes a missing startViewTransition as "not supported" and changes the
   page at once, as the owner's and the trainer's shells do. The lab gives it back when it is gone. */
export function leaveAtOnce() {
  Object.defineProperty(document, 'startViewTransition', {
    value: undefined,
    configurable: true,
    writable: true,
  });
}
