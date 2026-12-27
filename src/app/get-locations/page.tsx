import JourneyPage, { journeyMetadata } from "@/app/components/experience/JourneyPage";

export const metadata = journeyMetadata("get-locations");

export default function Page() {
  return <JourneyPage slug="get-locations" />;
}
