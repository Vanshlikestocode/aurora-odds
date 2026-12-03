import { Home } from "@/components/Home";
import { loadScorecard, periodLabel, trustRows } from "@/lib/scorecard";

export default function Page() {
  const s = loadScorecard();
  return <Home trust={trustRows(s)} scorePeriod={periodLabel(s)} />;
}
