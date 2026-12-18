import BarChart from "@/components/ui/bar-chart";

export default function BarChartDemo() {
  return (
    <div className="flex w-full items-center justify-center p-10">
      <div className="w-full max-w-xl rounded-lg border bg-background p-6 md:p-10">
        <BarChart
          name="Visitors"
          data={[120, 180, 150, 240, 220, 300]}
          labels={["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]}
        />
      </div>
    </div>
  );
}
