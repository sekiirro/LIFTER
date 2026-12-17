import { Greeting } from './Greeting';

export function TypingTextFidelityDemo() {
  return (
    <section className="surface p-6" aria-label="Typing text demo">
      <h1 className="m-0 font-display text-3xl font-semibold">
        <Greeting locale="en" text="Hi, Test" />
      </h1>
    </section>
  );
}
