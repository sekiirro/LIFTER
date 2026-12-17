// @ts-nocheck
import { Input, SmoothInput } from "./skiper106";

const Demo = () => (
  <div className="space-y-4 text-2xl">
    <SmoothInput placeholder="smooth input" aria-label="Smooth caret input" />
    <Input placeholder="normal input" className="caret-primary" aria-label="Normal input" />
  </div>
);

export default Demo;
