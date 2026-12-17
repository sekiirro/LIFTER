import { StatsCard } from "./Component"; // Adjust the import path
import { Activity } from "lucide-react"; // FINAL CORRECTION: Use the 'Activity' icon

export default function StatsCardDemo() {
  return (
    <div className="flex h-full w-full items-center justify-center bg-background p-4">
      <StatsCard
        title="Morning Run"
        metric={4.91}
        metricUnit="K"
        subtext="302 Calories"
        icon={<Activity className="h-6 w-6" />} 
        iconContainerClassName="bg-indigo-500 text-white"
      />
    </div>
  );
}