# Provenance: serafimcloud__alert

- Source URL: https://21st.dev/@serafimcloud/components/alert
- Demo URL: https://21st.dev/@serafimcloud/components/alert/alert-notification
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/serafimcloud__alert/`; byte copy in `commit-a/source/`)
- Registry id / version: 21st component 335 (componentId 1165, demo Info alert)
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Commit A (S91 W0-S1): `commit-a/upstream/` holds the original component and demo code extracted verbatim (string payloads written byte-for-byte; plain source files copied byte-for-byte). No edits.
- Upstream files: `component.tsx`, `demo.tsx`
- Registry dependencies (not vendored here): {"filesWithRegistry":{"/components/ui/button.tsx":{"code":"import * as React from \"react\"\nimport { Slot } from \"@radix-ui/react-slot\"\nimport { cva, type VariantProps } from \"class-variance-authority\"\n\nimport { cn } from \"@/lib/utils\"\n\nconst buttonVariants = cva(\n \"inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50\",\n {\n variants: {\n variant: {\n default: \"bg-primary text-primary-foreground hover:bg-primary/90\",\n destructive:\n \"bg-destructive text-destructive-foreground hover:bg-destructive/90\",\n outline:\n \"border border-input bg-background hover:bg-accent hover:text-accent-foreground\",\n secondary:\n \"bg-secondary text-secondary-foreground hover:bg-secondary/80\",\n ghost: \"hover:bg-accent hover:text-accent-foreground\",\n link: \"text-primary underline-offset-4 hover:underline\",\n },\n size: {\n default: \"h-10 px-4 py-2\",\n sm: \"h-9 rounded-md px-3\",\n lg: \"h-11 rounded-md px-8\",\n icon: \"h-10 w-10\",\n },\n },\n defaultVariants: {\n variant: \"default\",\n size: \"default\",\n },\n },\n)\n\nexport interface ButtonProps\n extends React.ButtonHTMLAttributes<HTMLButtonElement>,\n VariantProps<typeof buttonVariants> {\n asChild?: boolean\n}\n\nconst Button = React.forwardRef<HTMLButtonElement, ButtonProps>(\n ({ className, variant, size, asChild = false, ...props }, ref) => {\n const Comp = asChild ? Slot : \"button\"\n return (\n <Comp\n className={cn(buttonVariants({ variant, size, className }))}\n ref={ref}\n {...props}\n />\n )\n },\n)\nButton.displayName = \"Button\"\n\nexport { Button, buttonVariants }\n","registry":"ui"}},"npmDependencies":{"@radix-ui/react-slot":"latest","class-variance-authority":"latest"}}
- Pinned npm dependencies (exact, from package.json/lockfile):
- `class-variance-authority@0.7.1`
- `lucide-react@1.87.0`
- Fidelity harness: `/dev/vendor/serafimcloud__alert` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: written by the page task that uses this component (governance 3.4).

S93-PO-8: retrieval URL api_key redacted; component code unchanged.
