// @ts-nocheck
import { MarketingDashboard } from "./component"; // Adjust the import path

const MarketingDashboardDemo = () => {
  // Sample data to pass into the component
  const sampleTeamActivities = {
    totalHours: 16.5,
    stats: [
      { label: "Productive", value: 45, color: "bg-green-400" },
      { label: "Middle", value: 25, color: "bg-lime-300" },
      { label: "Break", value: 15, color: "bg-yellow-300" },
      { label: "Idle", value: 15, color: "bg-slate-800 dark:bg-slate-700" },
    ],
  };

  const sampleTeam = {
    memberCount: 235,
    members: [
      { id: "1", name: "Olivia Martin", avatarUrl: "/dev-fixtures/avatar-placeholder.svg" },
      { id: "2", name: "Jackson Lee", avatarUrl: "/dev-fixtures/avatar-placeholder.svg" },
      { id: "3", name: "Isabella Nguyen", avatarUrl: "/dev-fixtures/avatar-placeholder.svg" },
      { id: "4", name: "William Kim", avatarUrl: "/dev-fixtures/avatar-placeholder.svg" },
    ],
  };

  const sampleCta = {
    text: "Manage your activities and team members",
    buttonText: "See All",
    onButtonClick: () => alert("'See All' button clicked!"),
  };

  return (
    <div className="flex items-center justify-center min-h-screen p-4 bg-background">
      <MarketingDashboard
        teamActivities={sampleTeamActivities}
        team={sampleTeam}
        cta={sampleCta}
        onFilterClick={() => alert("Filter clicked!")}
      />
    </div>
  );
};

export default MarketingDashboardDemo;