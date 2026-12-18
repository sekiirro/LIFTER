import { KeyValueList } from "@/components/ui/key-value-list";

export default function KeyValueListDemo() {
  return (
    <div className="mx-auto w-full max-w-md p-6">
      <KeyValueList
        variant="bordered"
        items={[
          { label: "Name", value: "key-value-list" },
          { label: "Type", value: "registry:component" },
          {
            label: "Author",
            value: "corr",
            description: "Maintained on ui.corr.sh",
          },
          { label: "Version", value: "1.0.0" },
          { label: "License", value: "MIT" },
        ]}
      />
    </div>
  );
}
