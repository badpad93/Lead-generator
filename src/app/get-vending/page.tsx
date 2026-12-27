import JourneyPage, { journeyMetadata } from "@/app/components/experience/JourneyPage";

export const metadata = journeyMetadata("get-vending");

export default function Page() {
  return <JourneyPage slug="get-vending" />;
}
