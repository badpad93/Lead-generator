import JourneyPage, { journeyMetadata } from "@/app/components/experience/JourneyPage";

export const metadata = journeyMetadata("become-a-locator");

export default function Page() {
  return <JourneyPage slug="become-a-locator" />;
}
