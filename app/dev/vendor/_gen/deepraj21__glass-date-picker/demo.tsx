// @ts-nocheck
import GlassDatePicker from "./src/components/ui/glass-date-picker";

export default function GlassDatePickerDemo() {
  return (
    <div className="flex min-h-[420px] w-full items-center justify-center bg-background p-10 text-foreground">
      <GlassDatePicker defaultValue={new Date()} />
    </div>
  );
}
