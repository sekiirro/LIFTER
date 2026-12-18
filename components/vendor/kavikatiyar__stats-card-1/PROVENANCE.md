# Provenance: kavikatiyar__stats-card-1

- Source URL: https://21st.dev/@kavikatiyar/components/stats-card-1
- Demo URL: https://21st.dev/@kavikatiyar/components/stats-card-1
- Retrieved: 2026-12-05 (architect retrieval into `~/.lifter/p9/s91/src/kavikatiyar__stats-card-1/`; byte copy in `commit-a/source/`)
- Registry id / version: 21st component 7841 (componentId 5188, demo default.tsx)
- Licence: UNSTATED-UPSTREAM (not stated in retrieved upstream payload; local product integration only — blocked for external redistribution until upstream licence evidence is confirmed).
- Commit A (S91 W0-S1): `commit-a/upstream/` holds the original component and demo code extracted verbatim (string payloads written byte-for-byte; plain source files copied byte-for-byte). No edits.
- Upstream files: `component.tsx`, `demo.tsx`
- Registry dependencies (not vendored here): {"filesWithRegistry":{"/components/ui/card.tsx":{"code":"import * as React from \"react\"\n\nimport { cn } from \"@/lib/utils\"\n\nconst Card = React.forwardRef<\n HTMLDivElement,\n React.HTMLAttributes<HTMLDivElement>\n>(({ className, ...props }, ref) => (\n <div\n ref={ref}\n className={cn(\n \"rounded-lg border bg-card text-card-foreground shadow-sm\",\n className,\n )}\n {...props}\n />\n))\nCard.displayName = \"Card\"\n\nconst CardHeader = React.forwardRef<\n HTMLDivElement,\n React.HTMLAttributes<HTMLDivElement>\n>(({ className, ...props }, ref) => (\n <div\n ref={ref}\n className={cn(\"flex flex-col space-y-1.5 p-6\", className)}\n {...props}\n />\n))\nCardHeader.displayName = \"CardHeader\"\n\nconst CardTitle = React.forwardRef<\n HTMLParagraphElement,\n React.HTMLAttributes<HTMLHeadingElement>\n>(({ className, ...props }, ref) => (\n <h3\n ref={ref}\n className={cn(\n \"text-2xl font-semibold leading-none tracking-tight\",\n className,\n )}\n {...props}\n />\n))\nCardTitle.displayName = \"CardTitle\"\n\nconst CardDescription = React.forwardRef<\n HTMLParagraphElement,\n React.HTMLAttributes<HTMLParagraphElement>\n>(({ className, ...props }, ref) => (\n <p\n ref={ref}\n className={cn(\"text-sm text-muted-foreground\", className)}\n {...props}\n />\n))\nCardDescription.displayName = \"CardDescription\"\n\nconst CardContent = React.forwardRef<\n HTMLDivElement,\n React.HTMLAttributes<HTMLDivElement>\n>(({ className, ...props }, ref) => (\n <div ref={ref} className={cn(\"p-6 pt-0\", className)} {...props} />\n))\nCardContent.displayName = \"CardContent\"\n\nconst CardFooter = React.forwardRef<\n HTMLDivElement,\n React.HTMLAttributes<HTMLDivElement>\n>(({ className, ...props }, ref) => (\n <div\n ref={ref}\n className={cn(\"flex items-center p-6 pt-0\", className)}\n {...props}\n />\n))\nCardFooter.displayName = \"CardFooter\"\n\nexport { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent }\n","registry":"ui"}},"npmDependencies":{}}
- Pinned npm dependencies (exact, from package.json/lockfile):
- `framer-motion@15.0.1`
- `lucide-react@1.87.0`
- Fidelity harness: `/dev/vendor/kavikatiyar__stats-card-1` (dev only; 404 in production) renders the upstream demo; import specifiers are rewritten ONLY in the generated harness copy under `app/dev/vendor/_gen/`, never in `commit-a/`.
- Adaptation (Commit B) and delta table: written by the page task that uses this component (governance 3.4).

S93-PO-8: retrieval URL api_key redacted; component code unchanged.
